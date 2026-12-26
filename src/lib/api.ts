import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { expulsionVigente, textoExpulsion } from "./expulsion";
import { borrarFotosDeSala } from "./fotos-servidor";
import { esCodigoValido, hashToken, normalizarCodigo } from "./sala";
import { supabaseServidor } from "./supabase-servidor";
import { CADUCIDAD_SALA_MS, DURACION_MAX_POR_DEFECTO_MIN, type Participante, type Rol, type SalaPublica } from "./tipos";

export function error(mensaje: string, status: number, extra: Record<string, unknown> = {}) {
  return Response.json({ error: mensaje, ...extra }, { status });
}

export const SIN_BASE_DE_DATOS = () =>
  error("La base de datos aún no está configurada. Revisa las variables de entorno de Supabase.", 503);

export const SALA_NO_EXISTE = () => error("Esta sala no existe o ha terminado.", 404);

/** Código de Postgres para «valor duplicado en un índice único». */
export const DUPLICADO = "23505";

/**
 * La sala activa con ese código, o null si no existe o ha terminado.
 * FR-023: si lleva 5 días sin actividad se cierra aquí mismo, la primera vez que alguien la pide.
 */
export async function buscarSalaActiva(db: SupabaseClient, codigo: string): Promise<SalaPublica | null> {
  const { data } = await db
    .from("rooms")
    .select("id, code, name, last_activity_at")
    .eq("code", codigo)
    .eq("status", "active")
    .maybeSingle();
  if (!data) return null;
  if (Date.now() - new Date(data.last_activity_at).getTime() > CADUCIDAD_SALA_MS) {
    await db.from("rooms").update({ status: "closed" }).eq("id", data.id).eq("status", "active");
    // FR-041: con la sala se van sus fotos. Pasa una sola vez por sala y nunca falla.
    await borrarFotosDeSala(db, data.id);
    return null;
  }
  return { id: data.id, codigo: data.code, nombre: data.name };
}

export function aParticipante(fila: { id: string; alias: string; role: Rol }): Participante {
  return { id: fila.id, alias: fila.alias, rol: fila.role };
}

/** Comprueba el token anónimo y devuelve el participante de esa sala, o null. */
export async function autenticar(db: SupabaseClient, salaId: string, token: unknown): Promise<Participante | null> {
  if (typeof token !== "string" || !token) return null;
  const { data } = await db
    .from("participant_tokens")
    .select("participants!inner(id, alias, role, room_id)")
    .eq("token_hash", hashToken(token))
    .eq("participants.room_id", salaId)
    .maybeSingle();
  const fila = data?.participants as unknown as { id: string; alias: string; role: Rol } | undefined;
  return fila ? aParticipante(fila) : null;
}

/** HU12 / FR-032: quien está expulsado no puede hacer nada en la sala hasta que acabe la expulsión. */
export const EXPULSADO = (hasta: string | null) =>
  error(textoExpulsion(hasta, Date.now()), 403, { expulsado: true, hasta });

export const SIN_SESION = () =>
  error("Tu sesión en esta sala ya no es válida. Recarga la página.", 401, { tokenInvalido: true });

/**
 * Marca actividad en la sala y en el participante (para la caducidad de 5 días, FR-023).
 * Se hace después de responder (`after`): quien pide algo no espera a que se apunte la hora.
 */
export function marcarActividad(db: SupabaseClient, salaId: string, participanteId: string) {
  const ahora = new Date().toISOString();
  after(() => Promise.all([
    db.from("rooms").update({ last_activity_at: ahora }).eq("id", salaId),
    db.from("participants").update({ last_seen_at: ahora }).eq("id", participanteId),
  ]));
}

/** Lo que tienen todas las rutas de una sala: la base de datos y la sala activa del código de la URL. */
export interface SalaAbierta {
  db: SupabaseClient;
  sala: SalaPublica;
}

/** Además, el cuerpo de la petición y quién la hace (ya autenticado). */
export interface SalaConSesion extends SalaAbierta {
  cuerpo: Record<string, unknown>;
  yo: Participante;
}

/**
 * Primer paso de toda ruta `/api/salas/[codigo]/…`: base de datos configurada, código válido y sala activa.
 * Devuelve la respuesta de error lista para devolver si algo falla.
 */
export async function abrirSala(codigoCrudo: string): Promise<SalaAbierta | Response> {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();
  const codigo = normalizarCodigo(codigoCrudo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  return sala ? { db, sala } : SALA_NO_EXISTE();
}

/** El cuerpo JSON de la petición; si no hay o no es un objeto, uno vacío. */
export async function leerCuerpo(request: Request): Promise<Record<string, unknown>> {
  const cuerpo: unknown = await request.json().catch(() => ({}));
  return cuerpo && typeof cuerpo === "object" && !Array.isArray(cuerpo) ? (cuerpo as Record<string, unknown>) : {};
}

/** El participante dueño de ese token (de cualquier sala) y su sala, o null. */
export async function participanteDelToken(db: SupabaseClient, token: unknown) {
  if (typeof token !== "string" || !token) return null;
  const { data } = await db
    .from("participant_tokens")
    .select("participants!inner(id, alias, role, room_id, expelled_at, expelled_until)")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  return (
    (data?.participants as unknown as
      | { id: string; alias: string; role: Rol; room_id: string; expelled_at: string | null; expelled_until: string | null }
      | undefined) ?? null
  );
}

/**
 * `abrirSala` + leer el cuerpo + autenticar el `token` que trae. Para las rutas que solo usan participantes.
 * La sala y el token se consultan a la vez (una ida y vuelta a la base de datos en vez de dos) y después
 * se comprueba que el participante es de esta sala.
 */
export async function abrirSalaConSesion(request: Request, codigoCrudo: string): Promise<SalaConSesion | Response> {
  const cuerpo = await leerCuerpo(request);
  const db = supabaseServidor();
  const [abierta, fila] = await Promise.all([abrirSala(codigoCrudo), db ? participanteDelToken(db, cuerpo.token) : null]);
  if (abierta instanceof Response) return abierta;
  if (!fila || fila.room_id !== abierta.sala.id) return SIN_SESION();
  const expulsion = expulsionVigente(fila, Date.now());
  return expulsion ? EXPULSADO(expulsion.hasta) : { ...abierta, cuerpo, yo: aParticipante(fila) };
}

/**
 * FR-021: duración máxima de las canciones de la sala, en minutos, o null si no hay límite.
 * Si la columna aún no existe (migración 0006 sin aplicar) o falla la lectura, los 10 minutos de siempre.
 */
export async function leerDuracionMaxima(db: SupabaseClient, salaId: string): Promise<number | null> {
  const { data, error: fallo } = await db.from("rooms").select("max_duration_min").eq("id", salaId).maybeSingle();
  if (fallo || !data || data.max_duration_min === undefined) return DURACION_MAX_POR_DEFECTO_MIN;
  return data.max_duration_min;
}
