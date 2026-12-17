import { DUPLICADO, abrirSala, aParticipante, autenticar, error, leerCuerpo, marcarActividad } from "@/lib/api";
import { generarToken, hashToken, limpiarTexto } from "@/lib/sala";
import type { RespuestaEntrada } from "@/lib/tipos";

/**
 * HU2: entrar en una sala.
 * - Con `token` guardado en el dispositivo: recupera el mismo alias y rol (FR-003).
 * - Con `alias`: crea un invitado nuevo. Si el alias ya existe, se añade un sufijo («Ana 2»).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/unirse">) {
  const abierta = await abrirSala((await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala } = abierta;
  const cuerpo = await leerCuerpo(request);

  if (typeof cuerpo.token === "string" && cuerpo.token) {
    const yo = await autenticar(db, sala.id, cuerpo.token);
    if (yo) {
      await marcarActividad(db, sala.id, yo.id);
      const respuesta: RespuestaEntrada = { sala, token: cuerpo.token, participante: yo };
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
    await db.from("rooms").update({ last_activity_at: new Date().toISOString() }).eq("id", sala.id);
    const respuesta: RespuestaEntrada = { sala, token, participante: aParticipante(invitado) };
    return Response.json(respuesta, { status: 201 });
  }
  return error("No se pudo entrar en la sala. Inténtalo de nuevo.", 500);
}
