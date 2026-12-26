import { after } from "next/server";
import { DUPLICADO, EXPULSADO, abrirSala, aParticipante, error, leerCuerpo, marcarActividad, participanteDelToken } from "@/lib/api";
import { MENSAJE_ENTRADA_BLOQUEADA, entradaBloqueada, leerPase, puedeEntrarNuevo } from "@/lib/entrada";
import { expulsionVigente } from "@/lib/expulsion";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { MENSAJE_NOMBRE_OCUPADO, nombreLibre } from "@/lib/nombres";
import { generarToken, hashToken, limpiarTexto } from "@/lib/sala";
import type { RespuestaEntrada } from "@/lib/tipos";

/**
 * HU2: entrar en una sala.
 * - Con `token` guardado en el dispositivo: recupera el mismo alias y rol (FR-003).
 * - Con `alias`: crea un invitado nuevo. Si alguien de la sala ya tiene ese nombre, no entra y elige otro.
 *   Con la entrada bloqueada (FR-039), además hace falta el `pase` de la sala.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/unirse">) {
  const cuerpo = await leerCuerpo(request);
  // La sala y el token se consultan a la vez; luego se comprueba que el token es de esta sala.
  const dbToken = supabaseServidor();
  const [abierta, delToken] = await Promise.all([
    abrirSala((await ctx.params).codigo),
    dbToken ? participanteDelToken(dbToken, cuerpo.token) : null,
  ]);
  if (abierta instanceof Response) return abierta;
  const { db, sala } = abierta;

  if (typeof cuerpo.token === "string" && cuerpo.token) {
    const yo = delToken && delToken.room_id === sala.id ? aParticipante(delToken) : null;
    // HU12: quien está expulsado ve el aviso, también al recargar o volver con su sesión.
    const expulsion = delToken && yo ? expulsionVigente(delToken, Date.now()) : null;
    if (expulsion) return EXPULSADO(expulsion.hasta);
    // Una expulsión que ya acabó se borra al volver, para que deje de salir en «Sacados de la sala».
    if (yo && delToken?.expelled_at)
      after(() => db.from("participants").update({ expelled_at: null, expelled_until: null }).eq("id", yo.id));
    if (yo) {
      marcarActividad(db, sala.id, yo.id);
      const respuesta: RespuestaEntrada = { sala, token: cuerpo.token, participante: yo };
      return Response.json(respuesta);
    }
    if (!cuerpo.alias) return error("Tu sesión en esta sala ya no es válida. Vuelve a escribir tu alias.", 401, { tokenInvalido: true });
  }

  const alias = limpiarTexto(cuerpo.alias, 27);
  if (!alias) return error("Escribe tu alias.", 400);

  // Bloquear entrada (FR-039): alguien nuevo solo entra con el pase. Quien ya está dentro entra arriba, con su sesión.
  if (await entradaBloqueada(db, sala.id)) {
    const guardado = await leerPase(db, sala.id);
    if (!puedeEntrarNuevo(true, guardado, cuerpo.pase))
      return error(MENSAJE_ENTRADA_BLOQUEADA, 403, { entradaBloqueada: true });
  }

  // Mi nombre: en una sala no hay dos personas con el mismo nombre (sin distinguir mayúsculas ni tildes).
  if (!(await nombreLibre(db, sala.id, alias))) return error(MENSAJE_NOMBRE_OCUPADO, 409, { nombreOcupado: true });

  const { data: invitado, error: fallo } = await db
    .from("participants")
    .insert({ room_id: sala.id, alias, role: "guest" })
    .select("id, alias, role")
    .single();
  if (fallo?.code === DUPLICADO) return error(MENSAJE_NOMBRE_OCUPADO, 409, { nombreOcupado: true });
  if (invitado) {
    const token = generarToken();
    const { error: falloToken } = await db
      .from("participant_tokens")
      .insert({ participant_id: invitado.id, token_hash: hashToken(token) });
    if (!falloToken) {
      after(() => db.from("rooms").update({ last_activity_at: new Date().toISOString() }).eq("id", sala.id));
      const respuesta: RespuestaEntrada = { sala, token, participante: aParticipante(invitado) };
      return Response.json(respuesta, { status: 201 });
    }
    await db.from("participants").delete().eq("id", invitado.id);
  }
  return error("No se pudo entrar en la sala. Inténtalo de nuevo.", 500);
}
