import { abrirSalaConSesion, error, leerDuracionMaxima, marcarActividad } from "@/lib/api";
import { bloqueosTrasSonar } from "@/lib/bloqueo";
import { estiloReserva } from "@/lib/estilos";
import { MAX_IMPORTAR, leerCopia, planImportacion } from "@/lib/exportar";
import { leerModoEstilos } from "@/lib/modo-estilos";
import { puede } from "@/lib/permisos";
import { duracionesVideos } from "@/lib/youtube";

/**
 * HU14 / FR-035: importar en esta sala la copia (.json) de otra.
 * Cuerpo: { token, copia, incluirSonadas?: boolean, probar?: boolean }.
 * - Solo anfitrión y admins. Entran al final de la cola, en el orden del archivo, a nombre de quien importa.
 * - Por defecto, la que sonaba y la cola; con `incluirSonadas`, también las que ya sonaron.
 * - Reglas de siempre (`planImportacion`): se saltan las repetidas, las bloqueadas tras sonar, las de un estilo no
 *   admitido y las que pasan de la duración máxima de la sala. Con `probar` solo se devuelve el resumen, sin añadir nada.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/importar">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (!puede(yo.rol, "importar")) return error("Solo el anfitrión o un admin pueden importar una lista.", 403);

  const copia = leerCopia(cuerpo.copia);
  if (!copia.ok) return error(copia.error, 400);
  const elegidas = copia.canciones.filter((c) => c.lista !== "sonada" || cuerpo.incluirSonadas === true);
  if (elegidas.length === 0) return error("En esa copia no hay canciones que importar.", 400);
  if (elegidas.length > MAX_IMPORTAR) return error(`Se pueden importar como mucho ${MAX_IMPORTAR} canciones a la vez.`, 400);

  const ids = [...new Set(elegidas.map((c) => c.youtubeId))];
  // Las copias que no traen duración (GramolaILC) la piden a YouTube; si no responde, entran con duración desconocida.
  const sinDuracion = [...new Set(elegidas.filter((c) => c.duracionS === 0).map((c) => c.youtubeId))];
  const [{ data: enSala }, bloqueos, modo, duraciones, maxMin] = await Promise.all([
    db.from("queue_items").select("youtube_id").eq("room_id", sala.id).in("status", ["queued", "playing"]),
    bloqueosTrasSonar(db, sala.id, ids),
    leerModoEstilos(db, sala.id),
    sinDuracion.length ? duracionesVideos(sinDuracion) : null,
    leerDuracionMaxima(db, sala.id),
  ]);
  const conDuracion = duraciones
    ? elegidas.map((c) => (c.duracionS === 0 && duraciones.has(c.youtubeId) ? { ...c, duracionS: duraciones.get(c.youtubeId)! } : c))
    : elegidas;
  const plan = planImportacion(conDuracion, {
    yaEnCola: new Set((enSala ?? []).map((f) => f.youtube_id as string)),
    maxMin,
    noDisponibles: duraciones ? new Set(sinDuracion.filter((id) => !duraciones.has(id))) : undefined,
    bloqueos,
    estilos: modo.estilos,
    reserva: estiloReserva(modo.estilos),
  });
  const resumen = { anadidas: plan.anadir.length, saltadas: plan.saltadas, noLeidas: copia.malas };
  if (cuerpo.probar === true || plan.anadir.length === 0) return Response.json(resumen);

  // Al final de la cola y en el orden del archivo: posiciones crecientes a partir de ahora.
  const base = Date.now() / 1000;
  const { error: fallo } = await db.from("queue_items").insert(
    plan.anadir.map((c, i) => ({
      room_id: sala.id,
      youtube_id: c.youtubeId,
      title: c.titulo,
      channel: c.canal,
      duration_s: c.duracionS,
      thumbnail: `https://i.ytimg.com/vi/${c.youtubeId}/mqdefault.jpg`,
      added_by: yo.id,
      style_id: c.estiloId,
      position: base + i * 0.001,
    })),
  );
  // Si alguien añadió a la vez una de ellas, el índice de repetidas rechaza todo el lote: se pide repetir.
  if (fallo) return error("No se pudo importar la lista. Vuelve a intentarlo.", fallo.code === "23505" ? 409 : 500);
  marcarActividad(db, sala.id, yo.id);
  return Response.json(resumen, { status: 201 });
}
