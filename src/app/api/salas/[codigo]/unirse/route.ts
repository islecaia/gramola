import { after } from "next/server";
import { DUPLICADO, EXPULSADO, abrirSala, aParticipante, error, leerCuerpo, marcarActividad, participanteDelToken } from "@/lib/api";
import { MENSAJE_ENTRADA_BLOQUEADA, entradaBloqueada } from "@/lib/entrada";
import { MENSAJE_PASE_USADO, apuntarQuienEntro, devolverPase, estadoPase, gastarPase } from "@/lib/pases";
import { expulsionVigente } from "@/lib/expulsion";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { MENSAJE_NOMBRE_OCUPADO, nombreLibre } from "@/lib/nombres";
import { generarToken, hashToken, limpiarTexto } from "@/lib/sala";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RespuestaEntrada, SalaPublica } from "@/lib/tipos";

/**
 * HU2: entrar en una sala.
 * - Con `token` guardado en el dispositivo: recupera el mismo alias y rol (FR-003).
 * - Con `alias`: crea un invitado nuevo. Si alguien de la sala ya tiene ese nombre, no entra y elige otro.
 *   Con la entrada bloqueada (FR-039), además hace falta un `pase` sin usar, que se gasta al entrar.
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

  // Bloquear entrada (FR-039): alguien nuevo solo entra con un pase sin usar, y lo gasta.
  // Quien ya está dentro entra arriba, con su sesión, sin pase.
  let pase: string | null = null;
  if (await entradaBloqueada(db, sala.id)) {
    const estado = await estadoPase(db, sala.id, cuerpo.pase);
    if (estado === "usado") return error(MENSAJE_PASE_USADO, 403, { entradaBloqueada: true });
    if (estado !== "libre") return error(MENSAJE_ENTRADA_BLOQUEADA, 403, { entradaBloqueada: true });
    pase = cuerpo.pase as string;
  }

  // Mi nombre: en una sala no hay dos personas con el mismo nombre (sin distinguir mayúsculas ni tildes).
  // Va antes de gastar el pase: con un nombre cogido, el pase sigue sin usar.
  if (!(await nombreLibre(db, sala.id, alias))) return error(MENSAJE_NOMBRE_OCUPADO, 409, { nombreOcupado: true });

  // Se gasta en una sola actualización: si otro se adelantó con el mismo pase, este no entra.
  if (pase && !(await gastarPase(db, sala.id, pase, Date.now())))
    return error(MENSAJE_PASE_USADO, 403, { entradaBloqueada: true });
  const { respuesta, id } = await crearInvitado(db, sala, alias);
  if (pase) {
    const usado = pase;
    // Si no llegó a entrar (nombre cogido a la vez o fallo), el pase vuelve a valer.
    if (id) after(() => apuntarQuienEntro(db, usado, id));
    else await devolverPase(db, sala.id, usado);
  }
  return respuesta;
}

/** Crea el invitado y su sesión. Devuelve la respuesta y, si ha entrado, su id. */
async function crearInvitado(db: SupabaseClient, sala: SalaPublica, alias: string): Promise<{ respuesta: Response; id?: string }> {

  const { data: invitado, error: fallo } = await db
    .from("participants")
    .insert({ room_id: sala.id, alias, role: "guest" })
    .select("id, alias, role")
    .single();
  if (fallo?.code === DUPLICADO) return { respuesta: error(MENSAJE_NOMBRE_OCUPADO, 409, { nombreOcupado: true }) };
  if (invitado) {
    const token = generarToken();
    const { error: falloToken } = await db
      .from("participant_tokens")
      .insert({ participant_id: invitado.id, token_hash: hashToken(token) });
    if (!falloToken) {
      after(() => db.from("rooms").update({ last_activity_at: new Date().toISOString() }).eq("id", sala.id));
      const respuesta: RespuestaEntrada = { sala, token, participante: aParticipante(invitado) };
      return { respuesta: Response.json(respuesta, { status: 201 }), id: invitado.id };
    }
    await db.from("participants").delete().eq("id", invitado.id);
  }
  return { respuesta: error("No se pudo entrar en la sala. Inténtalo de nuevo.", 500) };
}
