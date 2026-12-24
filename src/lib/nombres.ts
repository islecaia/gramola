import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarNombre } from "./estilos";
import { limpiarTexto } from "./sala";

/** Mi nombre (encargo gdd/encargos/mi-nombre.md): en una sala no puede haber dos personas con el mismo nombre. */
export const MENSAJE_NOMBRE_OCUPADO = "Ese nombre ya lo usa alguien en esta sala. Elige otro.";
export const MAX_NOMBRE = 27;
const DUPLICADO = "23505";

/** Otra persona (no `miId`) ya tiene ese nombre, sin distinguir mayúsculas, tildes ni espacios de más. */
export function nombreOcupado(alias: string, otros: { id: string; alias: string }[], miId?: string): boolean {
  const clave = normalizarNombre(alias);
  return otros.some((o) => o.id !== miId && normalizarNombre(o.alias) === clave);
}

/** Lee los nombres de la sala y dice si `alias` está libre para quien tiene `miId` (o para alguien nuevo). */
export async function nombreLibre(db: SupabaseClient, salaId: string, alias: string, miId?: string): Promise<boolean> {
  const { data } = await db.from("participants").select("id, alias").eq("room_id", salaId);
  return !nombreOcupado(alias, (data as { id: string; alias: string }[] | null) ?? [], miId);
}

/** Cambia el nombre de `yo` (el participante del token, nunca otro). Solo toca la columna `alias`. */
export async function cambiarNombre(
  db: SupabaseClient,
  salaId: string,
  yo: { id: string; alias: string },
  crudo: unknown,
): Promise<{ ok: true; alias: string } | { ok: false; error: string; status: number }> {
  const nuevo = limpiarTexto(crudo, MAX_NOMBRE);
  if (!nuevo) return { ok: false, error: "Escribe tu nombre.", status: 400 };
  if (nuevo === yo.alias) return { ok: true, alias: nuevo };
  if (!(await nombreLibre(db, salaId, nuevo, yo.id))) return { ok: false, error: MENSAJE_NOMBRE_OCUPADO, status: 409 };

  const { error: fallo } = await db.from("participants").update({ alias: nuevo }).eq("id", yo.id).eq("room_id", salaId);
  if (fallo?.code === DUPLICADO) return { ok: false, error: MENSAJE_NOMBRE_OCUPADO, status: 409 };
  if (fallo) return { ok: false, error: "No se pudo cambiar el nombre. Inténtalo de nuevo.", status: 500 };
  return { ok: true, alias: nuevo };
}
