import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cliente: SupabaseClient | null = null;

/**
 * Cliente de Supabase con la clave service_role. Solo para rutas API del servidor:
 * nunca lo importes desde un componente de cliente.
 */
export function supabaseServidor(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  cliente ??= createClient(url, clave, { auth: { persistSession: false } });
  return cliente;
}
