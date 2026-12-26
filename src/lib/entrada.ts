import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Bloquear entrada (FR-039): con la entrada bloqueada, solo entra alguien nuevo con el pase de la sala.
 * Quien ya está dentro sigue entrando con su sesión. El pase vive en `room_passes`, que solo lee el servidor.
 */

export const MENSAJE_ENTRADA_BLOQUEADA = "Esta sala no admite a nadie más ahora mismo. Pide un pase al anfitrión.";

/** Un pase nuevo: 12 caracteres aleatorios que van tal cual en una URL. */
export function generarPase(): string {
  // Web Crypto: vale en el servidor y en el navegador (este fichero lo usa también «Invitar»).
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

/** El pase que trae alguien vale si es exactamente el guardado. */
export function paseValido(guardado: unknown, traido: unknown): boolean {
  return typeof guardado === "string" && typeof traido === "string" && guardado !== "" && guardado === traido;
}

/** Si alguien nuevo (sin sesión) puede entrar en la sala. */
export function puedeEntrarNuevo(bloqueada: boolean, guardado: string | null, traido: unknown): boolean {
  return !bloqueada || paseValido(guardado, traido);
}

/** Enlace para entrar en la sala; con pase, el que deja entrar aunque la entrada esté bloqueada. */
export function enlaceDeSala(origen: string, codigo: string, pase?: string | null): string {
  const base = `${origen}/sala/${codigo}`;
  return pase ? `${base}?pase=${encodeURIComponent(pase)}` : base;
}

// leerPase, obtenerPase y cambiarPase eran del pase único por sala (0008). Desde el pase de un solo uso
// (src/lib/pases.ts) la app no las usa; se quedan con sus tests sellados hasta que se decida borrarlas.

/** El pase guardado de la sala, o null si aún no tiene. */
export async function leerPase(db: SupabaseClient, salaId: string): Promise<string | null> {
  const { data } = await db.from("room_passes").select("pass").eq("room_id", salaId).maybeSingle();
  return typeof data?.pass === "string" && data.pass ? data.pass : null;
}

/** El pase de la sala; si no tiene, crea uno y lo guarda. */
export async function obtenerPase(db: SupabaseClient, salaId: string): Promise<string | null> {
  const guardado = await leerPase(db, salaId);
  if (guardado) return guardado;
  const nuevo = generarPase();
  const { data } = await db.from("room_passes").insert({ room_id: salaId, pass: nuevo }).select("pass").maybeSingle();
  if (data?.pass === nuevo) return nuevo;
  // Otra petición lo creó a la vez: vale el suyo.
  return leerPase(db, salaId);
}

/** Guarda un pase nuevo para la sala; el anterior deja de valer. */
export async function cambiarPase(db: SupabaseClient, salaId: string): Promise<string | null> {
  const nuevo = generarPase();
  const { error } = await db.from("room_passes").upsert({ room_id: salaId, pass: nuevo }, { onConflict: "room_id" });
  return error ? null : nuevo;
}

/** Si la sala tiene la entrada bloqueada. Si no se puede leer (p. ej. sin la migración 0008), está abierta. */
export async function entradaBloqueada(db: SupabaseClient, salaId: string): Promise<boolean> {
  try {
    const { data, error } = await db.from("rooms").select("entry_locked").eq("id", salaId).maybeSingle();
    if (error || !data) return false;
    return data.entry_locked === true;
  } catch {
    return false;
  }
}
