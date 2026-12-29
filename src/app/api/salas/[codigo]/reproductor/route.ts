import { SALA_NO_EXISTE, abrirSalaConSesion, error } from "@/lib/api";
import { escuchaActiva } from "@/lib/escucha-individual";
import { puede } from "@/lib/permisos";
import {
  aliasDe,
  cambiosPosicion,
  marcarRepetir,
  mensajeOcupado,
  pasarALaSiguiente,
  ponerYa,
  reiniciarCancion,
  situacionReproductor,
  type EstadoReproductor,
} from "@/lib/reproductor";
import { limpiarTexto } from "@/lib/sala";
import { MOTIVO_MANUAL } from "@/lib/tipos";

/**
 * HU4: el dispositivo reproductor de la sala. La lógica está en `lib/reproductor.ts`.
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
 * - ponerYa { cancion }: anfitrión o admin, desde cualquier dispositivo (FR-038). La que suena queda saltada
 *   (motivo «manual») y empieza la elegida, que tiene que seguir en la cola.
 * - reiniciar { cancion }: anfitrión o admin, desde cualquier dispositivo (FR-058 ↺). La que suena vuelve al segundo 0;
 *   el reproductor se entera por Realtime y salta al principio.
 * - repetir { cancion, repetir }: anfitrión o admin (FR-058 🔁). Pone o quita la marca «se repetirá una vez» en la que suena.
 * - posicion { cancion, segundos, pausada }: el reproductor dice en qué segundo va el vídeo, una vez
 *   al quedarse parado y otra al volver a sonar (ver `cambiosPosicion`).
 *
 * Todos los cambios de estado de la cola pasan por aquí, con la clave service_role.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/reproductor">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (!puede(yo.rol, "reproducir")) return error("Solo el anfitrión o un admin pueden usar el reproductor.", 403);

  const siguiente = async (datos: { terminada?: unknown; motivo?: unknown }, ahora: Date) => {
    const sonando = await pasarALaSiguiente(db, sala.id, yo.id, datos, ahora);
    return sonando === undefined
      ? error("No se pudo pasar a la siguiente canción. Inténtalo de nuevo.", 500)
      : Response.json({ sonando });
  };

  // FR-040: con la escucha individual, la sala no suena: no se pasa de canción y la que sonaba sigue en pausa.
  const enEscucha = await escuchaActiva(db, sala.id);
  const SALA_EN_ESCUCHA = () => error("La escucha individual está activa: la sala no suena.", 409, { escuchaIndividual: true });

  // Saltar no depende de qué dispositivo reproduce: lo puede pedir cualquier anfitrión o admin.
  if (cuerpo.accion === "saltar") {
    if (enEscucha) return SALA_EN_ESCUCHA();
    if (typeof cuerpo.cancion !== "string" || !cuerpo.cancion) return error("Falta la canción que saltar.", 400);
    return siguiente({ terminada: cuerpo.cancion, motivo: MOTIVO_MANUAL }, new Date());
  }

  // FR-058: ↺ desde el principio y 🔁 repetir una vez, con el mismo permiso que saltar y desde cualquier dispositivo.
  if (cuerpo.accion === "reiniciar" || cuerpo.accion === "repetir") {
    if (!puede(yo.rol, "saltar")) return error("Solo el anfitrión o un admin pueden hacer esto.", 403);
    if (enEscucha) return SALA_EN_ESCUCHA();
    if (typeof cuerpo.cancion !== "string" || !cuerpo.cancion) return error("Falta la canción.", 400);
    const hecho =
      cuerpo.accion === "reiniciar"
        ? await reiniciarCancion(db, sala.id, cuerpo.cancion, new Date())
        : await marcarRepetir(db, sala.id, cuerpo.cancion, cuerpo.repetir === true);
    if (hecho === undefined) return error("No se pudo. Inténtalo de nuevo.", 500);
    if (!hecho) return error("Esa canción ya no está sonando.", 409);
    return Response.json({ ok: true });
  }

  // Poner ya una canción de la cola: mismo permiso que saltar (FR-017, FR-038), desde cualquier dispositivo.
  if (cuerpo.accion === "ponerYa") {
    if (!puede(yo.rol, "saltar")) return error("Solo el anfitrión o un admin pueden poner una canción ya.", 403);
    if (enEscucha) return SALA_EN_ESCUCHA();
    if (typeof cuerpo.cancion !== "string" || !cuerpo.cancion) return error("Falta la canción que poner.", 400);
    const sonando = await ponerYa(db, sala.id, yo.id, cuerpo.cancion, new Date());
    if (sonando === null) return error("Esa canción ya no está en la cola.", 404);
    if (sonando === undefined) return error("No se pudo poner la canción. Inténtalo de nuevo.", 500);
    return Response.json({ sonando });
  }

  const dispositivo = limpiarTexto(cuerpo.dispositivo, 64);
  if (!dispositivo) return error("Falta el identificador del dispositivo.", 400);

  const { data: estado } = await db
    .from("rooms")
    .select("player_participant_id, player_device_id, player_seen_at")
    .eq("id", sala.id)
    .single<EstadoReproductor>();
  if (!estado) return SALA_NO_EXISTE();

  const ahora = new Date();
  const { soyYo, activo } = situacionReproductor(estado, dispositivo, ahora);
  const perdido = () => error("Otro dispositivo es ahora el reproductor.", 409, { perdido: true });

  switch (cuerpo.accion) {
    case "tomar": {
      if (activo && !soyYo && !(cuerpo.forzar === true && puede(yo.rol, "pasarReproductor"))) {
        const alias = await aliasDe(db, estado.player_participant_id);
        return error(mensajeOcupado(alias, puede(yo.rol, "pasarReproductor")), 409, { ocupado: true });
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
      if (!soyYo) return perdido();
      await db.from("rooms").update({ player_seen_at: ahora.toISOString() }).eq("id", sala.id).eq("player_device_id", dispositivo);
      return Response.json({ ok: true });
    }

    case "siguiente": {
      if (!soyYo) return perdido();
      if (enEscucha) return SALA_EN_ESCUCHA();
      return siguiente(cuerpo, ahora);
    }

    case "posicion": {
      // El vídeo real manda sobre la barra de «Sonando ahora» de todos: fija en la pausa y, al reanudar,
      // sigue desde ese segundo, sin darse por terminada antes de tiempo.
      if (!soyYo) return perdido();
      const segundos = Number(cuerpo.segundos);
      if (typeof cuerpo.cancion !== "string" || !cuerpo.cancion || !Number.isFinite(segundos) || segundos < 0)
        return error("Falta la canción o el segundo.", 400);
      await db
        .from("queue_items")
        // Con la escucha individual, siempre en pausa: un «sigue sonando» que llegue tarde no la pone en marcha.
        .update(cambiosPosicion(segundos, cuerpo.pausada === true || enEscucha, ahora))
        .eq("id", cuerpo.cancion)
        .eq("room_id", sala.id)
        .eq("status", "playing");
      return Response.json({ ok: true });
    }

    default:
      return error("Acción desconocida.", 400);
  }
}
