import { DUPLICADO, SALA_NO_EXISTE, SIN_BASE_DE_DATOS, aParticipante, buscarSalaActiva, error } from "@/lib/api";
import { esCodigoValido, generarToken, hashToken, limpiarTexto, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";
import type { RespuestaEntrada } from "@/lib/tipos";

/**
 * HU2: entrar en una sala.
 * - Con `token` guardado en el dispositivo: recupera el mismo alias y rol (FR-003).
 * - Con `alias`: crea un invitado nuevo. Si el alias ya existe, se añade un sufijo («Ana 2»).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/unirse">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const ahora = new Date().toISOString();

  if (typeof cuerpo.token === "string" && cuerpo.token) {
    const { data } = await db
      .from("participant_tokens")
      .select("participants!inner(id, alias, role, room_id)")
      .eq("token_hash", hashToken(cuerpo.token))
      .eq("participants.room_id", sala.id)
      .maybeSingle();
    const fila = data?.participants as unknown as { id: string; alias: string; role: "host" | "admin" | "guest" } | undefined;
    if (fila) {
      await db.from("participants").update({ last_seen_at: ahora }).eq("id", fila.id);
      await db.from("rooms").update({ last_activity_at: ahora }).eq("id", sala.id);
      const respuesta: RespuestaEntrada = { sala, token: cuerpo.token, participante: aParticipante(fila) };
      return Response.json(respuesta);
    }
    if (!cuerpo.alias) return error("Tu sesión en esta sala ya no es válida. Vuelve a escribir tu alias.", 401, { tokenInvalido: true });
  }

  const alias = limpiarTexto(cuerpo.alias, 27);
  if (!alias) return error("Escribe tu alias.", 400);

  for (let n = 1; n <= 30; n++) {
    const candidato = n === 1 ? alias : `${alias} ${n}`;
    const { data: invitado, error: fallo } = await db
      .from("participants")
      .insert({ room_id: sala.id, alias: candidato, role: "guest" })
      .select("id, alias, role")
      .single();
    if (fallo?.code === DUPLICADO) continue;
    if (!invitado) break;

    const token = generarToken();
    const { error: falloToken } = await db
      .from("participant_tokens")
      .insert({ participant_id: invitado.id, token_hash: hashToken(token) });
    if (falloToken) {
      await db.from("participants").delete().eq("id", invitado.id);
      break;
    }
    await db.from("rooms").update({ last_activity_at: ahora }).eq("id", sala.id);
    const respuesta: RespuestaEntrada = { sala, token, participante: aParticipante(invitado) };
    return Response.json(respuesta, { status: 201 });
  }
  return error("No se pudo entrar en la sala. Inténtalo de nuevo.", 500);
}
