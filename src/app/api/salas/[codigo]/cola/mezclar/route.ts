import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { mezclarCola } from "@/lib/mezclar";
import { leerModoEstilos } from "@/lib/modo-estilos";
import { puede } from "@/lib/permisos";
import { posicionesReordenadas } from "@/lib/reglas-cola";

/**
 * FR-049: «🔀 Mezclar». Anfitrión y admins desordenan al azar, una vez, las canciones que esperan (la que suena no).
 * Las arrastradas a mano (moved_by_hand) se quedan en su puesto; con el modo por estilos se mezcla dentro de cada
 * estilo, así los bloques no cambian. Es aleatorio de verdad: si «Repartir turnos» está activo, se desactiva.
 * Cuerpo: { token }.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola/mezclar">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo } = abierta;
  if (!puede(yo.rol, "mezclarCola")) return error("Solo el anfitrión o un admin pueden mezclar la cola.", 403);

  // select("*"): sin la migración 0016 no hay moved_by_hand y se mezcla todo.
  const [{ data: filas }, modo] = await Promise.all([
    db.from("queue_items").select("*").eq("room_id", sala.id).eq("status", "queued").order("position"),
    leerModoEstilos(db, sala.id),
  ]);
  const cola = (filas ?? []).map((f) => ({
    id: f.id as string,
    position: f.position as number,
    estiloId: (f.style_id as string | null) ?? null,
    movidaAMano: f.moved_by_hand === true,
  }));
  if (cola.length < 2) return error("Hacen falta al menos dos canciones en la cola para mezclar.", 400);

  const mezclada = mezclarCola(cola, modo.activo && modo.estilos.length > 0, Math.random);
  const nuevas = posicionesReordenadas(mezclada.map((c) => c.id), cola)!;
  const cambian = cola.filter((c) => nuevas.get(c.id) !== c.position);
  // Una a una, solo si sigue en la cola: si alguien la quitó o empezó a sonar mientras tanto, no se toca.
  const resultados = await Promise.all(
    cambian.map((c) => db.from("queue_items").update({ position: nuevas.get(c.id)! }).eq("id", c.id).eq("status", "queued")),
  );
  if (resultados.some((r) => r.error)) return error("La cola se ha mezclado solo a medias. Vuelve a pulsar «Mezclar».", 500);
  if (modo.repartir) {
    const { error: fallo } = await db.from("rooms").update({ share_turns: false }).eq("id", sala.id);
    if (fallo) return error("Se ha mezclado, pero no se pudo desactivar «Repartir turnos». Desactívalo en Gestionar sala.", 500);
  }
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ mezcladas: cola.length });
}
