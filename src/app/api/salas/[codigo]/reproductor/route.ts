import type { SupabaseClient } from "@supabase/supabase-js";
import { SALA_NO_EXISTE, SIN_BASE_DE_DATOS, SIN_SESION, autenticar, buscarSalaActiva, error } from "@/lib/api";
import { esCodigoValido, limpiarTexto, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { MOTIVO_MANUAL, REPRODUCTOR_CADUCA_MS, type Participante } from "@/lib/tipos";

/**
 * HU4: el dispositivo reproductor de la sala.
 *
 * Acciones (cuerpo: { token, dispositivo, accion, ... }):
 * - tomar { forzar? }: este dispositivo pasa a ser el reproductor (anfitrión o admin).
 *   Si ya hay otro activo se rechaza; el anfitrión puede forzarlo para «pasar el reproductor aquí» (FR-022).
 * - soltar: deja de ser el reproductor.
 * - latido: «sigo aquí», cada 30 s. Si otro tomó el relevo, responde 409.
 * - siguiente { terminada?, motivo? }: la canción `terminada` acaba (sonada) o se salta si llega `motivo`
 *   (no se pudo reproducir, FR-009), y empieza la primera de la cola en orden de llegada (FR-008).
 * - saltar { cancion }: anfitrión o admin, desde cualquier dispositivo (FR-017). La canción queda
 *   saltada con motivo «manual» (no cuenta para el bloqueo tras sonar) y empieza la siguiente.
 *   El reproductor se entera por Realtime.
 * - posicion { cancion, segundos, pausada }: el reproductor dice en qué segundo va el vídeo, una vez
 *   al quedarse parado y otra al volver a sonar. started_at = ahora − segundos; mientras está parada,
 *   played_at = ahora marca la pausa (la barra se queda fija en played_at − started_at). Al reanudar,
 *   played_at vuelve a null. Para una canción que suena, played_at no se usa para nada más.
 *
 * Todos los cambios de estado de la cola pasan por aquí, con la clave service_role.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/reproductor">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const yo = await autenticar(db, sala.id, cuerpo.token);
  if (!yo) return SIN_SESION();
  if (yo.rol === "guest") return error("Solo el anfitrión o un admin pueden usar el reproductor.", 403);

  // Saltar no depende de qué dispositivo reproduce: lo puede pedir cualquier anfitrión o admin.
  if (cuerpo.accion === "saltar") {
    if (typeof cuerpo.cancion !== "string" || !cuerpo.cancion) return error("Falta la canción que saltar.", 400);
    return siguiente(db, sala.id, yo, { terminada: cuerpo.cancion, motivo: MOTIVO_MANUAL }, new Date());
  }

  const dispositivo = limpiarTexto(cuerpo.dispositivo, 64);
  if (!dispositivo) return error("Falta el identificador del dispositivo.", 400);

  const { data: estado } = await db
    .from("rooms")
    .select("player_participant_id, player_device_id, player_seen_at")
    .eq("id", sala.id)
    .single();
  if (!estado) return SALA_NO_EXISTE();

  const ahora = new Date();
  const soyYo = estado.player_device_id === dispositivo;
  const activo =
    estado.player_device_id !== null &&
    estado.player_seen_at !== null &&
    ahora.getTime() - new Date(estado.player_seen_at).getTime() < REPRODUCTOR_CADUCA_MS;

  switch (cuerpo.accion) {
    case "tomar": {
      if (activo && !soyYo) {
        if (!(cuerpo.forzar === true && yo.rol === "host")) {
          const alias = await aliasDe(db, estado.player_participant_id);
          return error(
            `Ya hay un reproductor activo${alias ? ` en el dispositivo de ${alias}` : ""}.` +
              (yo.rol === "host" ? "" : " Solo el anfitrión puede pasarlo a este dispositivo."),
            409,
            { ocupado: true },
          );
        }
      }
      await db
        .from("rooms")
        .update({
          player_participant_id: yo.id,
          player_device_id: dispositivo,
          player_seen_at: ahora.toISOString(),
          last_activity_at: ahora.toISOString(),
        })
        .eq("id", sala.id);
      return Response.json({ ok: true });
    }

    case "soltar": {
      if (soyYo)
        await db
          .from("rooms")
          .update({ player_participant_id: null, player_device_id: null, player_seen_at: null })
          .eq("id", sala.id)
          .eq("player_device_id", dispositivo);
      return Response.json({ ok: true });
    }

    case "latido": {
      if (!soyYo) return error("Otro dispositivo es ahora el reproductor.", 409, { perdido: true });
      await db.from("rooms").update({ player_seen_at: ahora.toISOString() }).eq("id", sala.id).eq("player_device_id", dispositivo);
      return Response.json({ ok: true });
    }

    case "siguiente": {
      if (!soyYo) return error("Otro dispositivo es ahora el reproductor.", 409, { perdido: true });
      return siguiente(db, sala.id, yo, cuerpo, ahora);
    }

    case "posicion": {
      // El vídeo real manda sobre la barra de «Sonando ahora» de todos: fija en la pausa y, al reanudar,
      // sigue desde ese segundo, sin darse por terminada antes de tiempo.
      if (!soyYo) return error("Otro dispositivo es ahora el reproductor.", 409, { perdido: true });
      const segundos = Number(cuerpo.segundos);
      if (typeof cuerpo.cancion !== "string" || !cuerpo.cancion || !Number.isFinite(segundos) || segundos < 0)
        return error("Falta la canción o el segundo.", 400);
      await db
        .from("queue_items")
        .update({
          started_at: new Date(ahora.getTime() - Math.floor(segundos) * 1000).toISOString(),
          played_at: cuerpo.pausada === true ? ahora.toISOString() : null,
        })
        .eq("id", cuerpo.cancion)
        .eq("room_id", sala.id)
        .eq("status", "playing");
      return Response.json({ ok: true });
    }

    default:
      return error("Acción desconocida.", 400);
  }
}

async function aliasDe(db: SupabaseClient, participanteId: string | null) {
  if (!participanteId) return null;
  const { data } = await db.from("participants").select("alias").eq("id", participanteId).maybeSingle();
  return data?.alias ?? null;
}

async function siguiente(
  db: SupabaseClient,
  salaId: string,
  yo: Participante,
  cuerpo: { terminada?: unknown; motivo?: unknown },
  ahora: Date,
) {
  const marca = ahora.toISOString();

  // 1. Cerrar la que sonaba (solo si sigue sonando: dos avisos seguidos no hacen nada dos veces).
  if (typeof cuerpo.terminada === "string" && cuerpo.terminada) {
    const motivo = limpiarTexto(cuerpo.motivo, 120);
    await db
      .from("queue_items")
      .update(motivo ? { status: "skipped", played_at: marca, skip_reason: motivo } : { status: "played", played_at: marca })
      .eq("id", cuerpo.terminada)
      .eq("room_id", salaId)
      .eq("status", "playing");
  }

  // 2. Si ya hay otra sonando (p. ej. otra petición llegó antes), se devuelve esa.
  const { data: sonando } = await db
    .from("queue_items")
    .select("id")
    .eq("room_id", salaId)
    .eq("status", "playing")
    .maybeSingle();
  if (sonando) return Response.json({ sonando: sonando.id });

  // 3. La primera de la cola, en orden de llegada. Si otra petición la toma a la vez,
  //    el índice «una sonando por sala» hace fallar esta y se reintenta con la siguiente lectura.
  for (let intento = 0; intento < 3; intento++) {
    const { data: primera } = await db
      .from("queue_items")
      .select("id")
      .eq("room_id", salaId)
      .eq("status", "queued")
      .order("position")
      .limit(1)
      .maybeSingle();
    if (!primera) return Response.json({ sonando: null });

    const { data: empezada } = await db
      .from("queue_items")
      .update({ status: "playing", started_at: marca })
      .eq("id", primera.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    if (empezada) {
      await db
        .from("rooms")
        .update({ last_activity_at: marca, player_seen_at: marca })
        .eq("id", salaId);
      await db.from("participants").update({ last_seen_at: marca }).eq("id", yo.id);
      return Response.json({ sonando: empezada.id });
    }
  }
  return error("No se pudo pasar a la siguiente canción. Inténtalo de nuevo.", 500);
}
