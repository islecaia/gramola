import type { SupabaseClient } from "@supabase/supabase-js";
import type { Participante, Rol, SalaPublica } from "./tipos";

export function error(mensaje: string, status: number, extra: Record<string, unknown> = {}) {
  return Response.json({ error: mensaje, ...extra }, { status });
}

export const SIN_BASE_DE_DATOS = () =>
  error("La base de datos aún no está configurada. Revisa las variables de entorno de Supabase.", 503);

export const SALA_NO_EXISTE = () => error("Esta sala no existe o ha terminado.", 404);

/** Código de Postgres para «valor duplicado en un índice único». */
export const DUPLICADO = "23505";

export async function buscarSalaActiva(db: SupabaseClient, codigo: string): Promise<SalaPublica | null> {
  const { data } = await db
    .from("rooms")
    .select("id, code, name")
    .eq("code", codigo)
    .eq("status", "active")
    .maybeSingle();
  return data ? { id: data.id, codigo: data.code, nombre: data.name } : null;
}

export function aParticipante(fila: { id: string; alias: string; role: Rol }): Participante {
  return { id: fila.id, alias: fila.alias, rol: fila.role };
}
