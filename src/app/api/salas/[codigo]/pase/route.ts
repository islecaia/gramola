import { abrirSalaConSesion, error } from "@/lib/api";
import { cambiarPase, obtenerPase } from "@/lib/entrada";
import { puede } from "@/lib/permisos";

/**
 * FR-039: el pase de la sala, para «Invitar» con la entrada bloqueada. Solo anfitrión y administradores.
 * Cuerpo: { token } devuelve { pase }; { token, cambiar: true } guarda uno nuevo y el anterior deja de valer.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/pase">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (!puede(yo.rol, "bloquearEntrada")) return error("Solo el anfitrión o un admin pueden ver el pase.", 403);

  const pase = cuerpo.cambiar === true ? await cambiarPase(db, sala.id) : await obtenerPase(db, sala.id);
  if (!pase) return error("No se pudo preparar el pase. Inténtalo de nuevo.", 500);
  return Response.json({ pase }, { headers: { "Cache-Control": "no-store" } });
}
