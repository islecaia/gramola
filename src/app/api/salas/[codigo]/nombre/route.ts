import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { cambiarNombre } from "@/lib/nombres";

/**
 * Mi nombre (gdd/encargos/mi-nombre.md): cada uno cambia solo el suyo. Cuerpo: { token, alias }.
 * El participante sale del token, nunca de un id que mande el navegador; a quien está expulsado
 * lo rechaza `abrirSalaConSesion`.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/nombre">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;

  const resultado = await cambiarNombre(db, sala.id, yo, cuerpo.alias);
  if (!resultado.ok) return error(resultado.error, resultado.status);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ alias: resultado.alias });
}
