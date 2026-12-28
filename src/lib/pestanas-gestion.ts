/**
 * Pestañas de «Gestionar sala» (gdd/encargos/ordenar-gestion.md): quién está (Personas), cómo funciona la sala (Sala)
 * y cómo suena la música (Lista). Lógica pura; el componente guarda la última en localStorage.
 */

export type PestanaGestion = "personas" | "sala" | "lista";

export const NOMBRE_PESTANA: Record<PestanaGestion, string> = { personas: "Personas", sala: "Sala", lista: "Lista" };

/** Las pestañas que ve cada uno: en «Sala» no hay nada que un invitado pueda ver, así que a él no se le muestra. */
export function pestanasVisibles(puedeGestionar: boolean): PestanaGestion[] {
  return puedeGestionar ? ["personas", "sala", "lista"] : ["personas", "lista"];
}

/** Dónde se guarda en el dispositivo la última pestaña abierta. */
export const CLAVE_PESTANA = "gramola-pestana-gestion";

/** La pestaña con la que se abre: la guardada si sigue siendo visible para quien la abre; si no, Personas. */
export function pestanaInicial(guardada: string | null, puedeGestionar: boolean): PestanaGestion {
  const visibles: string[] = pestanasVisibles(puedeGestionar);
  return guardada !== null && visibles.includes(guardada) ? (guardada as PestanaGestion) : "personas";
}
