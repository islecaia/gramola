import { puede } from "./permisos";
import type { Rol } from "./tipos";

/**
 * Nombres ocultos (FR-037, gdd/encargos/nombres-ocultos.md). Con el ajuste activo, los invitados no ven
 * quién puso cada canción (salvo las suyas); anfitrión y administradores sí. Opción A: se oculta en pantalla.
 */
export function veNombres(rol: Rol, ocultos: boolean): boolean {
  return !ocultos || puede(rol, "verNombresOcultos");
}

/** Qué se enseña como «quién la puso»: «Tú» en las mías; null si no se ven los nombres; si no, el alias. */
export function textoQuienLaPuso(
  anadidaPor: string | null,
  alias: string | null,
  ctx: { yoId: string | null; veNombres: boolean },
): string | null {
  if (ctx.yoId !== null && anadidaPor === ctx.yoId) return "Tú";
  if (!ctx.veNombres) return null;
  return alias ?? "Alguien";
}

/**
 * FR-047: lo que se enseña como autor en la cola, «Ya sonaron» y la pantalla grande. Una canción sin autor la puso
 * la Gramola («Aleatorias»): «Gramola» siempre, también con nombres ocultos. Si no, como `textoQuienLaPuso`.
 */
export function textoAutor(
  anadidaPor: string | null,
  alias: string | null,
  ctx: { yoId: string | null; veNombres: boolean },
): string | null {
  return anadidaPor === null ? "Gramola" : textoQuienLaPuso(anadidaPor, alias, ctx);
}

/** Las canciones exportadas sin quién las puso (columna «Puesta por» vacía en el Excel, null en la copia). */
export function sinNombres<T extends { puestaPor: string | null }>(canciones: T[]): T[] {
  return canciones.map((c) => ({ ...c, puestaPor: null }));
}
