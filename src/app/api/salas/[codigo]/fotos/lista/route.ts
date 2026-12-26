import { abrirSalaConSesion, error } from "@/lib/api";
import { fotosDeSala } from "@/lib/fotos-servidor";

/**
 * FR-041: las fotos de la sala, de la más nueva a la más antigua, con enlaces firmados que caducan en 1 hora.
 * Es POST con { token } en el cuerpo, como el resto de rutas, para que el token no quede en ninguna URL.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/fotos/lista">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala } = abierta;

  const fotos = await fotosDeSala(db, sala.id);
  if (fotos === null) return error("Las fotos aún no están disponibles en esta sala.", 503, { sinFotos: true });
  return Response.json({ fotos }, { headers: { "Cache-Control": "no-store" } });
}
