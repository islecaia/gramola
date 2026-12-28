import { bloqueosTrasSonar, mensajeBloqueo } from "@/lib/bloqueo";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DUPLICADO, abrirSalaConSesion, error, leerDuracionMaxima, marcarActividad } from "@/lib/api";
import { detectarEstilo } from "@/lib/deteccion-estilo";
import { avisoEstiloNoAdmitido, estiloReserva } from "@/lib/estilos";
import { leerModoEstilos, ordenEnCola, posicionRepartida } from "@/lib/modo-estilos";
import { textoNoAnadible, motivoNoAnadible, posicionesReordenadas } from "@/lib/reglas-cola";
import { puede } from "@/lib/permisos";
import { validarVaciado } from "@/lib/vaciar";
import { ErrorYoutube, extraerIdYoutube, obtenerVideo } from "@/lib/youtube";

/**
 * HU3 escenario 2 (FR-006): añade una canción al final de la cola con el alias de quien la pide.
 * Los datos del vídeo se piden a YouTube aquí, no se fían del navegador.
 * El índice único de la base de datos impide duplicados aunque dos personas añadan a la vez (FR-010).
 * Con el modo por estilos (HU9, FR-025) se detecta el estilo aquí y se devuelve para que quien la añade lo vea
 * y pueda corregirlo (FR-025b, PATCH /cola/[id]).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;

  const youtubeId = typeof cuerpo.youtubeId === "string" ? extraerIdYoutube(cuerpo.youtubeId) : null;
  if (!youtubeId) return error("Ese no es un vídeo de YouTube válido.", 400);

  // Lo que hace falta saber se pide todo a la vez: bloqueo tras sonar (FR-011 / FR-012), los datos del vídeo
  // en YouTube y si la sala tiene el modo por estilos. Comprobar el vídeo cuesta 1 unidad de cuota aunque
  // luego resulte bloqueado, a cambio de no esperar una cosa detrás de otra.
  const [bloqueos, resultadoVideo, modo, maxMin] = await Promise.all([
    bloqueosTrasSonar(db, sala.id, [youtubeId]),
    obtenerVideo(youtubeId).then(
      (v) => ({ v }),
      (e: unknown) => ({ e }),
    ),
    leerModoEstilos(db, sala.id),
    leerDuracionMaxima(db, sala.id),
  ]);
  // FR-033: anfitrión y admins pueden volver a poner igualmente una canción bloqueada («Ponerla igualmente»).
  const bloqueo = bloqueos.get(youtubeId);
  const saltaBloqueo = cuerpo.saltarBloqueo === true && puede(yo.rol, "saltarBloqueo");
  if (bloqueo && !saltaBloqueo)
    return error(mensajeBloqueo(bloqueo), 409, { yaSono: true, puedeSaltar: puede(yo.rol, "saltarBloqueo") });

  if ("e" in resultadoVideo) {
    if (!(resultadoVideo.e instanceof ErrorYoutube)) throw resultadoVideo.e;
    return error("YouTube no responde ahora mismo. Inténtalo en un momento.", 503);
  }
  const video = resultadoVideo.v;
  if (!video) return error("Ese vídeo no existe o no está disponible.", 404);
  // FR-021: ni más de lo que permite la sala ni directos.
  const noAnadible = motivoNoAnadible(video.duracionS, maxMin);
  if (noAnadible) return error(textoNoAnadible(noAnadible, maxMin).mensaje, 422);

  // FR-025: estilo automático. Si no se reconoce, «Otros»; si la detección falla, la canción entra igual.
  // FR-031: si la sala tiene estilos no admitidos, se detecta el estilo aunque el modo esté apagado, y si es uno de
  // esos la canción no entra. Como la detección a veces falla, anfitrión y admins pueden añadirla igualmente
  // (`admitir: true`): entra como «Otros» y luego se le pone el estilo que toque.
  const hayNoAdmitidos = modo.estilos.some((e) => e.excluido);
  let deteccion = modo.activo || hayNoAdmitidos ? await detectarEstilo(video, modo.estilos) : null;
  const noAdmitido = avisoEstiloNoAdmitido(deteccion?.estilo);
  if (noAdmitido) {
    if (!(cuerpo.admitir === true && puede(yo.rol, "cambiarAjustes")))
      return error(noAdmitido, 422, { estiloNoAdmitido: true, puedeAdmitir: puede(yo.rol, "cambiarAjustes") });
    deteccion = { estilo: estiloReserva(modo.estilos), fuente: "otros" };
  }

  // FR-044: con «Repartir turnos», la canción nueva entra al final de su ronda en vez de al final de la cola.
  const posicion = modo.repartir ? await posicionRepartida(db, sala.id, yo.id) : null;
  const { data: cancion, error: fallo } = await db
    .from("queue_items")
    .insert({
      ...(posicion !== null ? { position: posicion } : {}),
      room_id: sala.id,
      youtube_id: video.youtubeId,
      title: video.titulo.slice(0, 200),
      channel: video.canal.slice(0, 100),
      // Sin clave o sin cuota de YouTube no se sabe la duración: se guarda 0 («desconocida»).
      duration_s: video.duracionS ?? 0,
      thumbnail: video.miniatura,
      added_by: yo.id,
      style_id: deteccion?.estilo?.id ?? null,
    })
    .select("id")
    .single();

  if (fallo?.code === DUPLICADO) {
    const posicion = await posicionEnCola(db, sala.id, video.youtubeId);
    return error(posicion ? `Ya está en la cola (posición ${posicion}).` : "Ya está sonando.", 409);
  }
  if (!cancion) return error("No se pudo añadir la canción. Inténtalo de nuevo.", 500);

  marcarActividad(db, sala.id, yo.id);
  const estilo = deteccion?.estilo ? { id: deteccion.estilo.id, nombre: deteccion.estilo.nombre, fuente: deteccion.fuente } : null;
  return Response.json({ id: cancion.id, titulo: video.titulo, estilo }, { status: 201 });
}

/** Posición (1, 2, 3…) de una canción entre las que esperan, en el orden en que van a sonar; null si está sonando. */
async function posicionEnCola(db: SupabaseClient, salaId: string, youtubeId: string) {
  const [orden, { data }] = await Promise.all([
    ordenEnCola(db, salaId),
    db.from("queue_items").select("id").eq("room_id", salaId).eq("status", "queued").eq("youtube_id", youtubeId).maybeSingle(),
  ]);
  const i = data ? orden.indexOf(data.id as string) : -1;
  return i === -1 ? null : i + 1;
}

/**
 * PATCH /cola: reordenar toda la cola (`{ token, orden: [ids] }`). Lo usa arrastrar un grupo de estilo (FR-026):
 * con el modo por estilos, tras un bloque suena el estilo de la siguiente canción de la cola (FR-028), así que
 * mover un grupo es mover sus canciones. Solo anfitrión y admins (FR-017).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (!puede(yo.rol, "reordenar")) return error("Solo el anfitrión o un admin pueden reordenar la cola.", 403);

  const { data } = await db.from("queue_items").select("id, position").eq("room_id", sala.id).eq("status", "queued");
  const nuevas = posicionesReordenadas(cuerpo.orden, (data ?? []) as { id: string; position: number }[]);
  if (!nuevas) return error("La cola ha cambiado. Vuelve a intentarlo.", 409);

  await Promise.all(
    [...nuevas].map(([id, position]) => db.from("queue_items").update({ position }).eq("id", id).eq("status", "queued")),
  );
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}

/**
 * FR-048: vaciar la cola (o las de un estilo) o «Ya han sonado». Solo anfitrión y admins.
 * Cuerpo: { token, lista: "cola", estiloId? } o { token, lista: "historial" }.
 * La cola pasa a «removed», como al quitar una a una; la que suena se queda. El historial solo se oculta
 * (rooms.history_cleared_at): el bloqueo tras sonar sigue leyendo todo lo que sonó.
 */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo, cuerpo } = abierta;
  if (!puede(yo.rol, "vaciarListas")) return error("Solo el anfitrión o un admin pueden vaciar las listas.", 403);
  const peticion = validarVaciado(cuerpo);
  if (!peticion) return error("No se entiende qué lista vaciar.", 400);

  if (peticion.lista === "historial") {
    const vaciadoEl = new Date().toISOString();
    const { error: fallo } = await db.from("rooms").update({ history_cleared_at: vaciadoEl }).eq("id", sala.id);
    if (fallo) return error("No se pudo vaciar «Ya han sonado». ¿Falta la migración 0015?", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ vaciadoEl });
  }

  let consulta = db.from("queue_items").update({ status: "removed" }).eq("room_id", sala.id).eq("status", "queued");
  if (peticion.estiloId !== null) {
    const { estilos } = await leerModoEstilos(db, sala.id);
    if (!estilos.some((e) => e.id === peticion.estiloId)) return error("Ese estilo ya no existe en la sala.", 400);
    // El bloque de reserva («Otros») también enseña las que aún no tienen estilo: se quitan con él.
    consulta =
      estiloReserva(estilos)?.id === peticion.estiloId
        ? consulta.or(`style_id.eq.${peticion.estiloId},style_id.is.null`)
        : consulta.eq("style_id", peticion.estiloId);
  }
  const { data, error: fallo } = await consulta.select("id");
  if (fallo) return error("No se pudo vaciar la cola. Vuelve a intentarlo.", 500);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ quitadas: data?.length ?? 0 });
}
