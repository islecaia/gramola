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

// HU12: este dispositivo fue sacado de la sala. Se recuerda para que no vuelva a entrar con otro alias
// desde el mismo navegador mientras dure. «hasta» null = sin límite.
const claveExpulsion = (codigo: string) => `gramola:expulsion:${codigo}`;

export function guardarExpulsion(codigo: string, hasta: string | null) {
  try {
    localStorage.setItem(claveExpulsion(codigo), JSON.stringify({ hasta }));
  } catch {
    // Sin almacenamiento (modo privado estricto): solo cuenta la comprobación del servidor.
  }
}

export function leerExpulsion(codigo: string): { hasta: string | null } | null {
  try {
    const crudo = localStorage.getItem(claveExpulsion(codigo));
    if (!crudo) return null;
    const { hasta } = JSON.parse(crudo) as { hasta: string | null };
    if (hasta && new Date(hasta).getTime() <= Date.now()) {
      localStorage.removeItem(claveExpulsion(codigo));
      return null;
    }
    return { hasta };
  } catch {
    return null;
  }
}

export function borrarExpulsion(codigo: string) {
  try {
    localStorage.removeItem(claveExpulsion(codigo));
  } catch {
    // Nada que borrar.
  }
}
