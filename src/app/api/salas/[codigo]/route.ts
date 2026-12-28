import { abrirSala, abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { pausarParaEscucha } from "@/lib/escucha-individual";
import { repartirCola } from "@/lib/modo-estilos";
import { validarFotosDesde } from "@/lib/fotos";
import { borrarFotosDeSala } from "@/lib/fotos-servidor";
import { anularPases } from "@/lib/pases";
import { after } from "next/server";
import { puede } from "@/lib/permisos";
import { MENSAJE_RANGO_BLOQUEO, MENSAJE_RANGO_DURACION, validarDuracionMaxima, validarMinutosBloqueo } from "@/lib/reglas-cola";

/** Datos públicos de una sala activa (para saber si existe antes de pedir alias). */
export async function GET(_request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const abierta = await abrirSala((await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  return Response.json({ sala: abierta.sala });
}

/**
 * HU8: ajustes de la sala. Solo anfitrión y administradores (FR-017); un invitado los ve pero no los cambia.
 * Cuerpo: { token, modoBloqueo: "minutes" | "permanent", minutosBloqueo?: 0–240 } (FR-012),
 * o solo { token, mostrarFranja: boolean } para enseñar u ocultar la franja del QR en la pantalla grande (FR-034),
 * o solo { token, mostrarRanking: boolean } para enseñar u ocultar el top 3 del ranking en la franja (FR-051),
 * o solo { token, nombresOcultos: boolean } para que los invitados no vean quién puso cada canción (FR-037),
 * o solo { token, entradaBloqueada: boolean } para que solo entre alguien nuevo con el pase (FR-039),
 * o solo { token, escuchaIndividual: boolean } para que cada uno escuche la lista en su dispositivo (FR-040),
 * o solo { token, repartirTurnos: boolean } para repartir las canciones por rondas entre quienes las añaden (FR-044),
 * o solo { token, fotosDesde: string | null } para que los invitados no suban fotos hasta esa hora (null = sin bloqueo, FR-043),
 * o solo { token, duracionMaximaMin: 1–180 | null } para la duración máxima de una canción (null = sin límite, FR-021).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (!puede(yo.rol, "cambiarAjustes")) return error("Solo el anfitrión o un admin pueden cambiar los ajustes.", 403);

  if (typeof cuerpo.mostrarFranja === "boolean" && cuerpo.modoBloqueo === undefined) {
    const { error: fallo } = await db.from("rooms").update({ show_sidebar: cuerpo.mostrarFranja }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar la pantalla grande.", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  // FR-051: «Ranking en la pantalla grande».
  if (typeof cuerpo.mostrarRanking === "boolean" && cuerpo.modoBloqueo === undefined) {
    const { error: fallo } = await db.from("rooms").update({ show_ranking: cuerpo.mostrarRanking }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar el ranking de la pantalla grande. ¿Falta la migración 0017?", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if (typeof cuerpo.nombresOcultos === "boolean" && cuerpo.modoBloqueo === undefined) {
    const { error: fallo } = await db.from("rooms").update({ hide_names: cuerpo.nombresOcultos }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar «Nombres ocultos». Inténtalo de nuevo.", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if (typeof cuerpo.entradaBloqueada === "boolean" && cuerpo.modoBloqueo === undefined) {
    if (!puede(yo.rol, "bloquearEntrada")) return error("Solo el anfitrión o un admin pueden bloquear la entrada.", 403);
    // Al bloquear y al desbloquear, los pases sin usar dejan de valer: cada bloqueo empieza de cero.
    await anularPases(db, sala.id);
    const { error: fallo } = await db.from("rooms").update({ entry_locked: cuerpo.entradaBloqueada }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar «Bloquear entrada». Inténtalo de nuevo.", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if (typeof cuerpo.escuchaIndividual === "boolean" && cuerpo.modoBloqueo === undefined) {
    const { error: fallo } = await db.from("rooms").update({ solo_listening: cuerpo.escuchaIndividual }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar «Escucha individual». ¿Falta aplicar la migración 0010 en Supabase?", 500);
    // Al activarla, la canción que suena en la sala se queda en pausa en su segundo; al desactivarla, sigue desde ahí.
    // Va después: si no se pudo activar, la sala sigue sonando como estaba.
    if (cuerpo.escuchaIndividual) await pausarParaEscucha(db, sala.id, new Date());
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if (typeof cuerpo.repartirTurnos === "boolean" && cuerpo.modoBloqueo === undefined) {
    // Solo se reparte al pasar de apagado a encendido: si ya estaba activo, lo arrastrado no se pierde.
    const { data: antes } = await db.from("rooms").select("*").eq("id", sala.id).maybeSingle();
    const yaActivo = antes?.share_turns === true;
    const { error: fallo } = await db.from("rooms").update({ share_turns: cuerpo.repartirTurnos }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar «Repartir turnos». ¿Falta aplicar la migración 0014 en Supabase?", 500);
    // Al activarlo, la cola que espera se reparte una vez; al desactivarlo se queda como está (lo arrastrado no se pierde).
    if (cuerpo.repartirTurnos && !yaActivo && !(await repartirCola(db, sala.id))) return error("Se activó, pero no se pudo reordenar la cola. Vuelve a intentarlo.", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if ("fotosDesde" in cuerpo && cuerpo.modoBloqueo === undefined) {
    const desde = validarFotosDesde(cuerpo.fotosDesde);
    if (desde === undefined) return error("Elige un día y una hora válidos.", 400);
    const { error: fallo } = await db.from("rooms").update({ photos_from: desde }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar «Fotos a partir de». ¿Falta aplicar la migración 0013 en Supabase?", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if ("duracionMaximaMin" in cuerpo && cuerpo.modoBloqueo === undefined) {
    const minutos = validarDuracionMaxima(cuerpo.duracionMaximaMin);
    if (minutos === undefined) return error(MENSAJE_RANGO_DURACION, 400);
    const { error: fallo } = await db.from("rooms").update({ max_duration_min: minutos }).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudo cambiar la duración máxima.", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  if (cuerpo.modoBloqueo !== "minutes" && cuerpo.modoBloqueo !== "permanent")
    return error("Elige el bloqueo «Por tiempo» o «Definitivo».", 400);
  const cambios: Record<string, unknown> = { cooldown_mode: cuerpo.modoBloqueo };
  if (cuerpo.modoBloqueo === "minutes") {
    const minutos = validarMinutosBloqueo(cuerpo.minutosBloqueo);
    // HU8 escenario 4: fuera de rango, se indica el rango permitido.
    if (minutos === null) return error(MENSAJE_RANGO_BLOQUEO, 400);
    cambios.cooldown_minutes = minutos;
  }

  const { error: fallo } = await db.from("rooms").update(cambios).eq("id", sala.id).eq("status", "active");
  if (fallo) return error("No se pudieron guardar los ajustes.", 500);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}

/** FR-023: cerrar la sala. Solo el anfitrión. Quien abra después el enlace ve que ha terminado. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo } = abierta;
  if (!puede(yo.rol, "cerrarSala")) return error("Solo el anfitrión puede cerrar la sala.", 403);

  const { error: fallo } = await db
    .from("rooms")
    .update({ status: "closed", player_participant_id: null, player_device_id: null, player_seen_at: null })
    .eq("id", sala.id);
  if (fallo) return error("No se pudo cerrar la sala.", 500);
  // FR-041: al cerrar la sala se borran sus fotos (después de responder).
  after(() => borrarFotosDeSala(db, sala.id));
  return new Response(null, { status: 204 });
}
