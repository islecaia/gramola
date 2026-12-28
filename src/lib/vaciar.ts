/**
 * Vaciar y borrar (FR-048, gdd/encargos/vaciar.md): anfitrión y admins vacían la cola, un bloque de estilo
 * o «Ya han sonado». Lógica pura; la ruta es DELETE /api/salas/[codigo]/cola.
 */

export type PeticionVaciar = { lista: "cola"; estiloId: string | null } | { lista: "historial" };

/** Lee el cuerpo de la petición: la cola entera, la cola de un estilo o el historial. Si no encaja, null. */
export function validarVaciado(cuerpo: unknown): PeticionVaciar | null {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) return null;
  const { lista, estiloId } = cuerpo as { lista?: unknown; estiloId?: unknown };
  if (lista === "historial") return estiloId === undefined ? { lista } : null;
  if (lista !== "cola") return null;
  if (estiloId === undefined || estiloId === null) return { lista, estiloId: null };
  return typeof estiloId === "string" && estiloId.trim() !== "" ? { lista, estiloId } : null;
}

/** El texto de la confirmación, con el número de canciones (en singular si es una). */
export function textoConfirmarVaciado(peticion: PeticionVaciar, n: number, nombreEstilo?: string | null): string {
  if (peticion.lista === "historial")
    return `¿Vaciar «Ya han sonado» (${n} ${n === 1 ? "canción" : "canciones"})? Seguirán sin poder repetirse mientras dure el bloqueo.`;
  const donde = peticion.estiloId === null ? "la cola" : `«${nombreEstilo ?? "Otros"}»`;
  return n === 1 ? `¿Quitar la canción de ${donde}?` : `¿Quitar las ${n} canciones de ${donde}?`;
}

/** Lo que enseña «Ya han sonado»: lo que sonó después de vaciarla. Una fecha que no se puede leer se enseña. */
export function historialVisible<T extends { cuando: string }>(historial: readonly T[], vaciadoEl: string | null): T[] {
  const marca = vaciadoEl === null ? NaN : new Date(vaciadoEl).getTime();
  if (Number.isNaN(marca)) return [...historial];
  return historial.filter((c) => {
    const cuando = new Date(c.cuando).getTime();
    return Number.isNaN(cuando) || cuando > marca;
  });
}
