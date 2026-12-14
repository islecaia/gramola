import { createHash, randomBytes, randomInt } from "node:crypto";

/** Letras sin las que se confunden al leerlas en voz alta o en una pantalla (I, O). */
const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export const ESTILOS_POR_DEFECTO = ["Pop", "Rock", "Latino", "Electrónica", "Otros"];
export const NOMBRE_SALA_POR_DEFECTO = "Fiesta sin nombre";

export function generarCodigo(): string {
  let codigo = "";
  for (let i = 0; i < 6; i++) codigo += LETRAS[randomInt(LETRAS.length)];
  return codigo;
}

export function generarToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Recorta espacios y colapsa los repetidos. Devuelve "" si no queda nada. */
export function limpiarTexto(valor: unknown, max: number): string {
  if (typeof valor !== "string") return "";
  return valor.replace(/\s+/g, " ").trim().slice(0, max);
}

export function normalizarCodigo(valor: string): string {
  return valor.trim().toUpperCase();
}

export function esCodigoValido(codigo: string): boolean {
  return /^[A-Z]{6}$/.test(codigo);
}
