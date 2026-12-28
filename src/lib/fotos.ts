/**
 * Fotos de la fiesta (FR-041, gdd/encargos/fotos.md): reglas puras que usan a la vez el móvil (antes de subir)
 * y el servidor (antes de guardar). Así los dos lados no pueden dejar de coincidir.
 */

import { puede } from "./permisos";
import type { Rol } from "./tipos";

/** Lado mayor de la foto guardada, en píxeles. */
export const MAX_LADO_FOTO = 2000;
/** Lado mayor de la miniatura de la cuadrícula. */
export const MAX_LADO_MINIATURA = 400;
/** Lo más grande que se admite del archivo original, antes de reducirlo. */
export const MAX_BYTES_ORIGEN = 15 * 1024 * 1024;
/** Lo más grande que guarda el servidor por foto, ya reducida. */
export const MAX_BYTES_FOTO = 1024 * 1024;
/** Lo más grande que guarda el servidor por miniatura. */
export const MAX_BYTES_MINIATURA = 200 * 1024;
/** Fotos por sala, para no llenar el almacenamiento gratuito de Supabase (1 GB). */
export const MAX_FOTOS_SALA = 300;

/** Las medidas finales: mantiene la proporción, redondea a enteros y nunca agranda. */
export function medidasReducidas(ancho: number, alto: number, max: number): { ancho: number; alto: number } {
  const mayor = Math.max(ancho, alto);
  if (mayor <= max) return { ancho, alto };
  const escala = max / mayor;
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/** Si el archivo elegido no se puede subir, por qué; null si vale. */
export function motivoOrigenNoValido(tipo: string, bytes: number): string | null {
  if (!tipo.startsWith("image/")) return "Solo se pueden subir fotos.";
  if (bytes > MAX_BYTES_ORIGEN) return "La foto pasa de 15 MB. Elige una más pequeña.";
  return null;
}

/** Si los primeros bytes son los de un JPEG (FF D8 FF). */
export function esJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Lo que comprueba el servidor antes de guardar una foto; null si todo está bien. */
export function motivoSubidaNoValida(s: { foto: Uint8Array; miniatura: Uint8Array; fotosEnSala: number }): string | null {
  if (s.fotosEnSala >= MAX_FOTOS_SALA) return `Esta sala ya tiene ${MAX_FOTOS_SALA} fotos, el máximo.`;
  if (!esJpeg(s.foto) || !esJpeg(s.miniatura)) return "Solo se pueden subir fotos.";
  if (s.foto.length > MAX_BYTES_FOTO) return "La foto pesa demasiado.";
  if (s.miniatura.length > MAX_BYTES_MINIATURA) return "La miniatura pesa demasiado.";
  if (s.foto.length === 0 || s.miniatura.length === 0) return "La foto está vacía.";
  return null;
}

/** Dónde se guardan la foto y su miniatura: todo bajo la carpeta de la sala, para poder borrarla entera. */
export function rutasFoto(salaId: string, fotoId: string): { foto: string; miniatura: string } {
  return { foto: `${salaId}/${fotoId}.jpg`, miniatura: `${salaId}/${fotoId}-m.jpg` };
}

/** Nombre del archivo al descargar una foto: gramola-CODIGO-001.jpg. */
export function nombreDescarga(codigo: string, n: number): string {
  return `gramola-${codigo}-${String(n).padStart(3, "0")}.jpg`;
}

/** Nombre del .zip con todas las fotos de la sala. */
export function nombreZip(codigo: string): string {
  return `gramola-${codigo}-fotos.zip`;
}

/**
 * FR-043: si las fotos están bloqueadas para este rol. Solo los invitados esperan: anfitrión y admins suben siempre.
 * Sin fecha (null, vacía o no válida) no hay bloqueo.
 */
export function fotosBloqueadasPara(rol: Rol, desde: string | null, ahora: number): boolean {
  if (puede(rol, "subirFotosSiempre") || !desde) return false;
  const hora = Date.parse(desde);
  return Number.isFinite(hora) && ahora < hora;
}

/** FR-043: la fecha de «Fotos a partir de» que llega a la API: null para quitarla, ISO si vale, undefined si no. */
export function validarFotosDesde(valor: unknown): string | null | undefined {
  if (valor === null || valor === "") return null;
  if (typeof valor !== "string") return undefined;
  const hora = Date.parse(valor);
  return Number.isFinite(hora) ? new Date(hora).toISOString() : undefined;
}

/** FR-043: «Podréis subir fotos a partir del viernes 1 de enero a las 22:00», en la hora del dispositivo (o la zona indicada). */
export function mensajeFotosBloqueadas(desde: string, zonaHoraria?: string): string {
  const fecha = new Date(desde);
  const dia = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: zonaHoraria }).formatToParts(fecha);
  const parte = (t: string) => dia.find((p) => p.type === t)?.value ?? "";
  const hora = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zonaHoraria }).format(fecha);
  return `Podréis subir fotos a partir del ${parte("weekday")} ${parte("day")} de ${parte("month")} a las ${hora}`;
}

/** FR-045: la confirmación de «Borrar todas». */
export function textoBorrarTodas(n: number): string {
  return n === 1 ? "¿Borrar la foto de la sala? No se puede recuperar." : `¿Borrar las ${n} fotos de la sala? No se pueden recuperar.`;
}

/** Una foto tal y como la ve la sala (lo que devuelve POST /api/salas/[codigo]/fotos/lista). */
export interface Foto {
  id: string;
  subidaPor: string | null;
  aliasSubidaPor: string | null;
  cuando: string;
  url: string;
  urlMiniatura: string;
}
