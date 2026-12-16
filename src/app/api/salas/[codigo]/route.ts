import { SALA_NO_EXISTE, SIN_BASE_DE_DATOS, SIN_SESION, autenticar, buscarSalaActiva, error, marcarActividad } from "@/lib/api";
import { esCodigoValido, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { BLOQUEO_MIN_MAX } from "@/lib/tipos";

/** Datos públicos de una sala activa (para saber si existe antes de pedir alias). */
export async function GET(_request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();

  const sala = await buscarSalaActiva(db, codigo);
  return sala ? Response.json({ sala }) : SALA_NO_EXISTE();
}

/**
 * HU8: ajustes de la sala. Solo anfitrión y administradores (FR-017); un invitado los ve pero no los cambia.
 * Cuerpo: { token, modoBloqueo: "minutes" | "permanent", minutosBloqueo?: 0–240 } (FR-012).
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const yo = await autenticar(db, sala.id, cuerpo.token);
  if (!yo) return SIN_SESION();
  if (yo.rol === "guest") return error("Solo el anfitrión o un admin pueden cambiar los ajustes.", 403);

  const cambios: Record<string, unknown> = {};
  if (cuerpo.modoBloqueo !== "minutes" && cuerpo.modoBloqueo !== "permanent")
    return error("Elige el bloqueo «Por tiempo» o «Definitivo».", 400);
  cambios.cooldown_mode = cuerpo.modoBloqueo;
  if (cuerpo.modoBloqueo === "minutes") {
    const minutos = Number(cuerpo.minutosBloqueo);
    // HU8 escenario 4: fuera de rango, se indica el rango permitido.
    if (!Number.isInteger(minutos) || minutos < 0 || minutos > BLOQUEO_MIN_MAX)
      return error(`El bloqueo tras sonar tiene que estar entre 0 y ${BLOQUEO_MIN_MAX} minutos.`, 400);
    cambios.cooldown_minutes = minutos;
  }

  const { error: fallo } = await db.from("rooms").update(cambios).eq("id", sala.id).eq("status", "active");
  if (fallo) return error("No se pudieron guardar los ajustes.", 500);
  await marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}

/** FR-023: cerrar la sala. Solo el anfitrión. Quien abra después el enlace ve que ha terminado. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const yo = await autenticar(db, sala.id, cuerpo.token);
  if (!yo) return SIN_SESION();
  if (yo.rol !== "host") return error("Solo el anfitrión puede cerrar la sala.", 403);

  const { error: fallo } = await db
    .from("rooms")
    .update({ status: "closed", player_participant_id: null, player_device_id: null, player_seen_at: null })
    .eq("id", sala.id);
  if (fallo) return error("No se pudo cerrar la sala.", 500);
  return new Response(null, { status: 204 });
}
