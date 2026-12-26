import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { BUCKET_FOTOS } from "@/lib/fotos-servidor";
import { puedeBorrarFoto } from "@/lib/permisos";

/** FR-041: borra una foto. Quien la subió, la suya; anfitrión y administradores, cualquiera. Cuerpo: { token }. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]/fotos/[id]">) {
  const { codigo, id } = await ctx.params;
  const abierta = await abrirSalaConSesion(request, codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo } = abierta;

  const { data: foto } = await db
    .from("room_photos")
    .select("id, participant_id, path, thumb_path")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle();
  if (!foto) return error("Esa foto ya no está.", 404);
  if (!puedeBorrarFoto(yo, foto.participant_id)) return error("Solo puedes borrar tus fotos.", 403);

  await db.storage.from(BUCKET_FOTOS).remove([foto.path, foto.thumb_path]);
  await db.from("room_photos").delete().eq("id", foto.id);
  marcarActividad(db, sala.id, yo.id);
  return new Response(null, { status: 204 });
}
