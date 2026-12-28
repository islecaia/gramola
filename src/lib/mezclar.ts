/**
 * Mezclar la cola (FR-049, gdd/encargos/mezclar.md): anfitrión y admins la desordenan al azar una vez.
 * Lo arrastrado a mano se queda en su puesto; con estilos, cada hueco recibe otra canción de su mismo estilo.
 * Lógica pura; la ruta es POST /api/salas/[codigo]/cola/mezclar.
 */

/** Baraja una copia con `azar` (Fisher-Yates). */
function barajar<T>(lista: readonly T[], azar: () => number): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(azar() * (i + 1)));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Una permutación de `cola` (que llega en orden de position): las movidas a mano conservan su índice y las demás
 * se reparten al azar entre los índices libres; con `porEstilo`, solo entre los huecos de su mismo estilo.
 */
export function mezclarCola<T extends { id: string; estiloId: string | null; movidaAMano: boolean }>(
  cola: readonly T[],
  porEstilo: boolean,
  azar: () => number,
): T[] {
  const resultado = [...cola];
  // Huecos libres, agrupados por estilo (o todos juntos si no se mezcla por estilo).
  const grupos = new Map<string, number[]>();
  cola.forEach((c, i) => {
    if (c.movidaAMano) return;
    // Sin estilo (null) cuenta como un estilo más.
    const clave = porEstilo ? JSON.stringify(c.estiloId) : "todas";
    grupos.set(clave, [...(grupos.get(clave) ?? []), i]);
  });
  for (const huecos of grupos.values()) {
    const barajadas = barajar(huecos.map((i) => cola[i]), azar);
    huecos.forEach((i, k) => (resultado[i] = barajadas[k]));
  }
  return resultado;
}

/** El texto de la confirmación; si «Repartir turnos» está activo, avisa de que se desactivará. */
export function textoConfirmarMezcla(n: number, repartirActivo: boolean): string {
  const base = `¿Mezclar las ${n} canciones pendientes?`;
  return repartirActivo ? `${base} Se desactivará «Repartir turnos».` : base;
}
