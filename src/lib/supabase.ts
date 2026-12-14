import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Supabase llama a esta clave «publishable» (nueva) o «anon» (antigua): vale cualquiera de los dos nombres.
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Cliente de Supabase para el navegador. Devuelve null si aún no hay claves configuradas. */
export const supabase = url && anonKey ? createClient(url, anonKey) : null;
