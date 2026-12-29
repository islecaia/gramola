import type { SupabaseClient } from "@supabase/supabase-js";
import { primeraEnCola } from "./modo-estilos";
import { cambiosPosicion as cambiosPosicionDesde } from "./posicion";
import { limpiarTexto } from "./sala";
import { MARCA_REPETIR, MOTIVO_MANUAL, REPRODUCTOR_CADUCA_MS } from "./tipos";

/**
 * HU4: lógica del dispositivo reproductor y del paso de una canción a otra, separada de la ruta
 * `/api/salas/[codigo]/reproductor` para poder probarla y reutilizarla.
 */

/** Columnas de `rooms` que dicen quién es el reproductor. */
export interface EstadoReproductor {
  player_participant_id: string | null;
  player_device_id: string | null;
  player_seen_at: string | null;
}

/**
 * Si este dispositivo es el reproductor (`soyYo`) y si hay alguno activo (`activo`):
 * uno que dio señales hace menos de REPRODUCTOR_CADUCA_MS (FR-022).
 */
export function situacionReproductor(estado: EstadoReproductor, dispositivo: string, ahora: Date) {
  const soyYo = estado.player_device_id === dispositivo;
  const activo =
    estado.player_device_id !== null &&
    estado.player_seen_at !== null &&
    ahora.getTime() - new Date(estado.player_seen_at).getTime() < REPRODUCTOR_CADUCA_MS;
  return { soyYo, activo };
}

/** El texto de «ya hay un reproductor activo», con el alias de quien lo tiene si se sabe. */
export function mensajeOcupado(alias: string | null, soyAnfitrion: boolean) {
  return (
    `Ya hay un reproductor activo${alias ? ` en el dispositivo de ${alias}` : ""}.` +
    (soyAnfitrion ? "" : " Solo el anfitrión puede pasarlo a este dispositivo.")
  );
}

export async function aliasDe(db: SupabaseClient, participanteId: string | null) {
  if (!participanteId) return null;
  const { data } = await db.from("participants").select("alias").eq("id", participanteId).maybeSingle();
  return data?.alias ?? null;
}

/** Posición del vídeo (FR-022): ver `posicion.ts`. */
export { cambiosPosicion } from "./posicion";

/**
 * FR-058 🔁: marca en `skip_reason` de la que suena para que, al acabar, vuelva a empezar una vez (elección de Ismael, 29/12:
 * sin SQL; el índice `queue_items_no_dup_idx` no deja meter una copia en la cola). Ese dato solo se usaba en las saltadas.
 */
export { MARCA_REPETIR };

/**
 * FR-058 ↺: la que suena vuelve al segundo 0 y sigue sonando (también si estaba en pausa). true si era la que suena,
 * false si no (otra petición ya pasó de canción, u otra sala), undefined si falla la base de datos.
 */
export async function reiniciarCancion(db: SupabaseClient, salaId: string, cancionId: string, ahora: Date): Promise<boolean | undefined> {
  const { data, error } = await db
    .from("queue_items")
    .update(cambiosPosicionDesde(0, false, ahora))
    .eq("id", cancionId)
    .eq("room_id", salaId)
    .eq("status", "playing")
    .select("id")
    .maybeSingle();
  if (error) return undefined;
  return data !== null;
}

/** FR-058 🔁: pone (o quita) la marca «se repetirá una vez» en la que suena. Mismo resultado que `reiniciarCancion`. */
export async function marcarRepetir(db: SupabaseClient, salaId: string, cancionId: string, repetir: boolean): Promise<boolean | undefined> {
  const { data, error } = await db
    .from("queue_items")
    .update({ skip_reason: repetir ? MARCA_REPETIR : null })
    .eq("id", cancionId)
    .eq("room_id", salaId)
    .eq("status", "playing")
    .select("id")
    .maybeSingle();
  if (error) return undefined;
  return data !== null;
}

/**
 * FR-038 «Poner ya»: anfitrión o admin hacen sonar al momento una canción de la cola. La que sonaba queda saltada
 * con motivo «manual» (no cuenta para el bloqueo, como «Saltar») y empieza la elegida. Devuelve el id de la que suena,
 * null si la elegida ya no está en la cola de esta sala (no se toca nada) o `undefined` si no se pudo.
 * Si otra petición se adelanta y la elegida no puede empezar, suena la siguiente como siempre: la música no se para.
 */
export async function ponerYa(
  db: SupabaseClient,
  salaId: string,
  participanteId: string,
  cancionId: string,
  ahora: Date,
): Promise<string | null | undefined> {
  const marca = ahora.toISOString();
  const { data: elegida, error: falloLectura } = await db
    .from("queue_items")
    .select("id")
    .eq("id", cancionId)
    .eq("room_id", salaId)
    .eq("status", "queued")
    .maybeSingle();
  if (falloLectura) return undefined;
  if (!elegida) return null;

  await db
    .from("queue_items")
    .update({ status: "skipped", played_at: marca, skip_reason: MOTIVO_MANUAL })
    .eq("room_id", salaId)
    .eq("status", "playing");

  const { data: empezada } = await db
    .from("queue_items")
    .update({ status: "playing", started_at: marca })
    .eq("id", cancionId)
    .eq("room_id", salaId)
    .eq("status", "queued")
    .select("id")
    .maybeSingle();
  if (!empezada) return pasarALaSiguiente(db, salaId, participanteId, {}, ahora);

  await db.from("rooms").update({ last_activity_at: marca, player_seen_at: marca }).eq("id", salaId);
  await db.from("participants").update({ last_seen_at: marca }).eq("id", participanteId);
  return empezada.id;
}

/**
 * Cierra la canción `terminada` (sonada, o saltada si llega `motivo`, FR-009) y empieza la primera
 * de la cola (FR-008; con el modo por estilos, la del bloque que toca, FR-028). Devuelve el id de la que suena (o null si la cola está vacía),
 * o `undefined` si no se pudo tras varios intentos.
 */
export async function pasarALaSiguiente(
  db: SupabaseClient,
  salaId: string,
  participanteId: string,
  cuerpo: { terminada?: unknown; motivo?: unknown },
  ahora: Date,
): Promise<string | null | undefined> {
  const marca = ahora.toISOString();

  // 1. Cerrar la que sonaba (solo si sigue sonando: dos avisos seguidos no hacen nada dos veces).
  if (typeof cuerpo.terminada === "string" && cuerpo.terminada) {
    const motivo = limpiarTexto(cuerpo.motivo, 120);
    if (motivo) {
      // Saltada: se salta siempre, también con la marca de 🔁 (FR-058).
      await db
        .from("queue_items")
        .update({ status: "skipped", played_at: marca, skip_reason: motivo })
        .eq("id", cuerpo.terminada)
        .eq("room_id", salaId)
        .eq("status", "playing");
    } else {
      const { data: cerrada } = await db
        .from("queue_items")
        .update({ status: "played", played_at: marca })
        .eq("id", cuerpo.terminada)
        .eq("room_id", salaId)
        .eq("status", "playing")
        .is("skip_reason", null)
        .select("id")
        .maybeSingle();
      // FR-058 🔁: con la marca, no se cierra: vuelve a empezar una vez, ya sin la marca.
      if (!cerrada) {
        const { data: repetida } = await db
          .from("queue_items")
          .update({ ...cambiosPosicionDesde(0, false, ahora), skip_reason: null })
          .eq("id", cuerpo.terminada)
          .eq("room_id", salaId)
          .eq("status", "playing")
          .eq("skip_reason", MARCA_REPETIR)
          .select("id")
          .maybeSingle();
        if (repetida) return cuerpo.terminada;
      }
    }
  }

  // 2. Si ya hay otra sonando (p. ej. otra petición llegó antes), se devuelve esa.
  const { data: sonando } = await db
    .from("queue_items")
    .select("id")
    .eq("room_id", salaId)
    .eq("status", "playing")
    .maybeSingle();
  if (sonando) return sonando.id;

  // 3. La primera de la cola: en orden de llegada o, con el modo por estilos, la del bloque que toca (FR-028). Si otra petición la toma a la vez,
  //    el índice «una sonando por sala» hace fallar esta y se reintenta con la siguiente lectura.
  for (let intento = 0; intento < 3; intento++) {
    const primera = await primeraEnCola(db, salaId);
    if (!primera) return null;

    const { data: empezada } = await db
      .from("queue_items")
      .update({ status: "playing", started_at: marca })
      .eq("id", primera)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    if (empezada) {
      await db.from("rooms").update({ last_activity_at: marca, player_seen_at: marca }).eq("id", salaId);
      await db.from("participants").update({ last_seen_at: marca }).eq("id", participanteId);
      return empezada.id;
    }
  }
  return undefined;
}
