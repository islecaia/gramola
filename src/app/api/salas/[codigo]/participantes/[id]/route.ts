import { SALA_NO_EXISTE, SIN_BASE_DE_DATOS, SIN_SESION, autenticar, buscarSalaActiva, error, marcarActividad } from "@/lib/api";
import { esCodigoValido, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";
import type { Rol } from "@/lib/tipos";

/**
 * HU7: cambiar el rol de un participante. Cuerpo: { token, rol: "admin" | "guest" }.
 * - «Hacer admin» (FR-016): el anfitrión o un administrador, a un invitado.
 * - «Quitar admin» (FR-016, decisión 7): solo el anfitrión, a un administrador, que vuelve a invitado.
 * - Al anfitrión nadie le cambia el rol.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/participantes/[id]">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const { codigo: crudo, id } = await ctx.params;
  const codigo = normalizarCodigo(crudo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const yo = await autenticar(db, sala.id, cuerpo.token);
  if (!yo) return SIN_SESION();

  const nuevo = cuerpo.rol as Rol;
  if (nuevo !== "admin" && nuevo !== "guest") return error("Rol no válido.", 400);

  const { data: otro } = await db
    .from("participants")
    .select("id, role")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle();
  if (!otro) return error("Esa persona ya no está en la sala.", 404);
  if (otro.role === "host") return error("Al anfitrión no se le puede cambiar el rol.", 403);

  if (nuevo === "admin") {
    if (yo.rol === "guest") return error("Solo el anfitrión o un admin pueden hacer admin a alguien.", 403);
    if (otro.role === "admin") return Response.json({ ok: true });
  } else {
    if (yo.rol !== "host") return error("Solo el anfitrión puede quitar permisos de admin.", 403);
    if (otro.role === "guest") return Response.json({ ok: true });
  }

  // Solo cambia si sigue teniendo el rol que se ha comprobado (dos cambios a la vez no se pisan).
  const { error: fallo } = await db
    .from("participants")
    .update({ role: nuevo })
    .eq("id", otro.id)
    .eq("role", otro.role);
  if (fallo) return error("No se pudo cambiar el rol.", 500);
  await marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}
