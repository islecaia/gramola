import { after } from "next/server";
import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { MENSAJE_RANGO_BLOQUE, estiloReserva, normalizarNombre, validarListaEstilos, validarTamanoBloque } from "@/lib/estilos";
import { clasificarColaSinEstilo, leerEstilos } from "@/lib/modo-estilos";
import { puede } from "@/lib/permisos";

/**
 * HU9: ajustes del modo por estilos. Solo anfitrión y administradores (FR-024, FR-026, FR-027).
 * Cuerpo: { token, activo?: boolean, tamanoBloque?: 1–20, estilos?: [{ id?, nombre, excluido? }] en el orden de la lista }.
 * FR-031: al marcar un estilo como no admitido, sus canciones que esperan salen de la cola.
 * Lo que no venga no se toca.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/estilos">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (!puede(yo.rol, "cambiarAjustes")) return error("Solo el anfitrión o un admin pueden cambiar el modo por estilos.", 403);

  // 1. Validar todo antes de cambiar nada.
  const cambiosSala: Record<string, unknown> = {};
  if (cuerpo.activo !== undefined) {
    if (typeof cuerpo.activo !== "boolean") return error("Indica si el modo por estilos va activado o no.", 400);
    cambiosSala.style_mode = cuerpo.activo;
  }
  if (cuerpo.tamanoBloque !== undefined) {
    const tamano = validarTamanoBloque(cuerpo.tamanoBloque);
    if (tamano === null) return error(MENSAJE_RANGO_BLOQUE, 400);
    cambiosSala.block_size = tamano;
  }
  const lista = cuerpo.estilos === undefined ? null : validarListaEstilos(cuerpo.estilos);
  if (lista && !lista.ok) return error(lista.mensaje, 400);

  // 2. Lista y orden de estilos (FR-026).
  if (lista?.ok) {
    const actuales = await leerEstilos(db, sala.id);
    const porId = new Map(actuales.map((e) => [e.id, e]));
    const quedan = new Set(lista.estilos.flatMap((e) => (e.id && porId.has(e.id) ? [e.id] : [])));
    const quitados = actuales.filter((e) => !quedan.has(e.id));

    // Las canciones que esperan con un estilo que se quita pasan a «Otros» (que siempre se queda).
    const otros = actuales.find((e) => quedan.has(e.id) && normalizarNombre(e.nombre) === normalizarNombre("Otros"));
    if (quitados.length && otros) {
      await db
        .from("queue_items")
        .update({ style_id: otros.id })
        .eq("room_id", sala.id)
        .eq("status", "queued")
        .in("style_id", quitados.map((e) => e.id));
    }
    if (quitados.length) await db.from("styles").delete().in("id", quitados.map((e) => e.id));

    // Renombrar y reordenar. Primero con nombres provisionales para que un intercambio de nombres no choque.
    const existentes = lista.estilos.map((e, posicion) => ({ ...e, posicion })).filter((e) => e.id && quedan.has(e.id));
    for (const e of existentes) {
      const antes = porId.get(e.id!)!;
      if (antes.nombre !== e.nombre) await db.from("styles").update({ name: `~${e.posicion}` }).eq("id", e.id!);
    }
    for (const e of existentes) {
      const fallo = (await db.from("styles").update({ name: e.nombre, position: e.posicion, excluded: e.excluido }).eq("id", e.id!)).error;
      if (fallo) return error("No se pudo guardar la lista de estilos.", 500);
    }
    const nuevos = lista.estilos
      .map((e, posicion) => ({ ...e, posicion }))
      .filter((e) => !e.id || !quedan.has(e.id))
      .map((e) => ({ room_id: sala.id, name: e.nombre, position: e.posicion, excluded: e.excluido }));
    if (nuevos.length) {
      const { error: fallo } = await db.from("styles").insert(nuevos);
      if (fallo) return error("No se pudo añadir el estilo.", 500);
    }
  }

  // FR-031: las canciones que esperan con un estilo no admitido salen de la cola.
  if (lista?.ok) {
    const noAdmitidos = (await leerEstilos(db, sala.id)).filter((e) => e.excluido).map((e) => e.id);
    if (noAdmitidos.length)
      await db.from("queue_items").update({ status: "removed" }).eq("room_id", sala.id).eq("status", "queued").in("style_id", noAdmitidos);
  }

  if (Object.keys(cambiosSala).length) {
    const { error: fallo } = await db.from("rooms").update(cambiosSala).eq("id", sala.id).eq("status", "active");
    if (fallo) return error("No se pudieron guardar los ajustes.", 500);
  }

  // Al activar el modo, las canciones que ya esperaban reciben estilo (sin hacer esperar la respuesta).
  if (cuerpo.activo === true) {
    const estilos = await leerEstilos(db, sala.id);
    if (estiloReserva(estilos)) after(() => clasificarColaSinEstilo(db, sala.id, estilos));
  }

  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}
