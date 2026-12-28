import { EXPULSADO, SIN_SESION, abrirSala, abrirSalaConSesion, aParticipante, error, marcarActividad, participanteDelToken } from "@/lib/api";
import { expulsionVigente } from "@/lib/expulsion";
import { MAX_BYTES_FOTO, MAX_FOTOS_SALA, fotosBloqueadasPara, motivoSubidaNoValida, rutasFoto } from "@/lib/fotos";
import { BUCKET_FOTOS, borrarFotosDeSala, contarFotos, fotosDesdeDeSala } from "@/lib/fotos-servidor";
import { puede } from "@/lib/permisos";

const NO_DISPONIBLE = () => error("Las fotos aún no están disponibles en esta sala. ¿Falta aplicar la migración 0011 en Supabase?", 503);

/**
 * FR-041: sube una foto de la fiesta. Multipart con `token`, `foto` y `miniatura`, ya reducidas en el móvil
 * (JPEG, la foto de 1 MB como máximo y la miniatura de 200 KB). Solo quien está en la sala y no está expulsado.
 * El servidor vuelve a comprobarlo todo (motivoSubidaNoValida): no se fía del navegador.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/fotos">) {
  // Algo más que la foto y la miniatura juntas ya no es una foto de las nuestras: ni se lee.
  const largo = Number(request.headers.get("content-length") ?? 0);
  if (largo > MAX_BYTES_FOTO + 512 * 1024) return error("La foto pesa demasiado.", 413);

  const formulario = await request.formData().catch(() => null);
  if (!formulario) return error("No llegó ninguna foto.", 400);

  const abierta = await abrirSala((await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala } = abierta;
  const fila = await participanteDelToken(db, formulario.get("token"));
  if (!fila || fila.room_id !== sala.id) return SIN_SESION();
  const expulsion = expulsionVigente(fila, Date.now());
  if (expulsion) return EXPULSADO(expulsion.hasta);
  const yo = aParticipante(fila);

  // FR-043: antes de «Fotos a partir de», los invitados aún no suben fotos (anfitrión y admins, siempre).
  const fotosDesde = await fotosDesdeDeSala(db, sala.id);
  if (fotosBloqueadasPara(yo.rol, fotosDesde, Date.now()))
    return error("Todavía no se pueden subir fotos en esta sala.", 409, { fotosDesde });

  const archivoFoto = formulario.get("foto");
  const archivoMiniatura = formulario.get("miniatura");
  if (!(archivoFoto instanceof Blob) || !(archivoMiniatura instanceof Blob)) return error("No llegó ninguna foto.", 400);

  const fotosEnSala = await contarFotos(db, sala.id);
  if (fotosEnSala === null) return NO_DISPONIBLE();
  const foto = new Uint8Array(await archivoFoto.arrayBuffer());
  const miniatura = new Uint8Array(await archivoMiniatura.arrayBuffer());
  const motivo = motivoSubidaNoValida({ foto, miniatura, fotosEnSala });
  if (motivo) return error(motivo, fotosEnSala >= MAX_FOTOS_SALA ? 409 : 400);

  const id = crypto.randomUUID();
  const rutas = rutasFoto(sala.id, id);
  const bucket = db.storage.from(BUCKET_FOTOS);
  const opciones = { contentType: "image/jpeg", upsert: false };
  const [subidaFoto, subidaMiniatura] = await Promise.all([
    bucket.upload(rutas.foto, foto, opciones),
    bucket.upload(rutas.miniatura, miniatura, opciones),
  ]);
  if (subidaFoto.error || subidaMiniatura.error) {
    await bucket.remove([rutas.foto, rutas.miniatura]);
    return NO_DISPONIBLE();
  }

  const { error: fallo } = await db
    .from("room_photos")
    .insert({ id, room_id: sala.id, participant_id: yo.id, path: rutas.foto, thumb_path: rutas.miniatura });
  if (fallo) {
    await bucket.remove([rutas.foto, rutas.miniatura]);
    return error("No se pudo guardar la foto. Inténtalo de nuevo.", 500);
  }

  marcarActividad(db, sala.id, yo.id);
  return Response.json({ id }, { status: 201 });
}

/** FR-045: borra todas las fotos de la sala (filas y archivos). Solo el anfitrión. Cuerpo: { token }. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]/fotos">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo } = abierta;
  if (!puede(yo.rol, "borrarTodasLasFotos")) return error("Solo el anfitrión puede borrar todas las fotos.", 403);

  await borrarFotosDeSala(db, sala.id);
  const quedan = await contarFotos(db, sala.id);
  if (quedan === null) return NO_DISPONIBLE();
  if (quedan > 0) return error("No se pudieron borrar todas. Inténtalo de nuevo.", 500);
  marcarActividad(db, sala.id, yo.id);
  return new Response(null, { status: 204 });
}
