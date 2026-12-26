import type { SupabaseClient } from "@supabase/supabase-js";
import { generarPase } from "./entrada";

/**
 * Pase de un solo uso (FR-039, gdd/encargos/pase-un-uso.md): con la entrada bloqueada, cada pase deja entrar
 * a una sola persona. Viven en `room_invites`, que solo lee el servidor. Los usados se quedan como registro.
 */

export const MENSAJE_PASE_USADO = "Este pase ya se ha usado. Pide otro al anfitrión.";

export type EstadoPase = "libre" | "usado" | "no-vale" | "error";

const esPase = (pase: unknown): pase is string => typeof pase === "string" && pase !== "";

/** Guarda un pase nuevo, sin usar, para la sala. null si no se pudo (p. ej. sin la migración 0009). */
export async function crearPase(db: SupabaseClient, salaId: string): Promise<string | null> {
  try {
    const pase = generarPase();
    const { data, error } = await db.from("room_invites").insert({ pass: pase, room_id: salaId }).select("pass");
    if (error) return null;
    const filas = Array.isArray(data) ? data : data ? [data] : [];
    return filas.some((f) => f?.pass === pase) ? pase : null;
  } catch {
    return null;
  }
}

/** Si el pase sirve para entrar en esta sala. Un pase vacío, inexistente o de otra sala no vale. */
export async function estadoPase(db: SupabaseClient, salaId: string, pase: unknown): Promise<EstadoPase> {
  if (!esPase(pase)) return "no-vale";
  try {
    const { data, error } = await db.from("room_invites").select("used_at").eq("pass", pase).eq("room_id", salaId).maybeSingle();
    if (error) return "error";
    if (!data) return "no-vale";
    return data.used_at ? "usado" : "libre";
  } catch {
    return "error";
  }
}

/**
 * Marca el pase como usado solo si sigue sin usar, en una sola actualización: de dos peticiones a la vez,
 * solo una lo gasta. true si lo ha gastado esta llamada.
 */
export async function gastarPase(db: SupabaseClient, salaId: string, pase: unknown, ahora: number): Promise<boolean> {
  if (!esPase(pase)) return false;
  try {
    const { data, error } = await db
      .from("room_invites")
      .update({ used_at: new Date(ahora).toISOString() })
      .eq("pass", pase)
      .eq("room_id", salaId)
      .is("used_at", null)
      .select("pass");
    if (error) return false;
    const filas = Array.isArray(data) ? data : data ? [data] : [];
    return filas.length > 0;
  } catch {
    return false;
  }
}

/** Deja el pase sin usar otra vez si nadie llegó a entrar con él (falló la creación del invitado). */
export async function devolverPase(db: SupabaseClient, salaId: string, pase: string): Promise<void> {
  await db.from("room_invites").update({ used_at: null }).eq("pass", pase).eq("room_id", salaId).is("used_by", null);
}

/** Apunta quién entró con el pase. */
export async function apuntarQuienEntro(db: SupabaseClient, pase: string, participanteId: string): Promise<void> {
  await db.from("room_invites").update({ used_by: participanteId }).eq("pass", pase);
}

/** Al bloquear o desbloquear la entrada, los pases sin usar de la sala dejan de valer. Los usados se quedan. */
export async function anularPases(db: SupabaseClient, salaId: string): Promise<void> {
  await db.from("room_invites").delete().eq("room_id", salaId).is("used_at", null);
}
