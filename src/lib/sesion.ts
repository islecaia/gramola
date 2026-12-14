"use client";

import type { SesionSala } from "./tipos";

const CLAVE_ALIAS = "gramola:alias";
const claveSala = (codigo: string) => `gramola:sala:${codigo}`;

export function leerSesion(codigo: string): SesionSala | null {
  try {
    const crudo = localStorage.getItem(claveSala(codigo));
    return crudo ? (JSON.parse(crudo) as SesionSala) : null;
  } catch {
    return null;
  }
}

export function guardarSesion(codigo: string, sesion: SesionSala) {
  localStorage.setItem(claveSala(codigo), JSON.stringify(sesion));
  localStorage.setItem(CLAVE_ALIAS, sesion.participante.alias);
}

export function borrarSesion(codigo: string) {
  localStorage.removeItem(claveSala(codigo));
}

export function leerAliasRecordado(): string {
  try {
    return localStorage.getItem(CLAVE_ALIAS) ?? "";
  } catch {
    return "";
  }
}
