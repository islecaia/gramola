import { SALA_NO_EXISTE, SIN_BASE_DE_DATOS, buscarSalaActiva } from "@/lib/api";
import { esCodigoValido, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";

/** Datos públicos de una sala activa (para saber si existe antes de pedir alias). */
export async function GET(_request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();

  const sala = await buscarSalaActiva(db, codigo);
  return sala ? Response.json({ sala }) : SALA_NO_EXISTE();
}
