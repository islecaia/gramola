"use client";

import type { SesionSala } from "./tipos";
import { PREFIJO_SESION, salasRecordadas, type SalaRecordada } from "./tus-salas";

const CLAVE_ALIAS = "gramola:alias";
const claveSala = (codigo: string) => `${PREFIJO_SESION}${codigo}`;

/** FR-054: evento que avisa a «Tus salas» de que una sesión se ha guardado o borrado en esta pestaña. */
export const AVISO_SESIONES = "gramola:sesiones";

function avisar() {
  try {
    window.dispatchEvent(new Event(AVISO_SESIONES));
  } catch {
    // Fuera del navegador no hay a quién avisar.
  }
}

export function leerSesion(codigo: string): SesionSala | null {
  try {
    const crudo = localStorage.getItem(claveSala(codigo));
    return crudo ? (JSON.parse(crudo) as SesionSala) : null;
  } catch {
    return null;
  }
}

export function guardarSesion(codigo: string, sesion: SesionSala) {
  localStorage.setItem(claveSala(codigo), JSON.stringify({ ...sesion, guardadaEl: new Date().toISOString() }));
  localStorage.setItem(CLAVE_ALIAS, sesion.participante.alias);
  avisar();
}

export function borrarSesion(codigo: string) {
  localStorage.removeItem(claveSala(codigo));
  avisar();
}

/** FR-054: las salas con sesión guardada en este dispositivo, la más reciente primero. */
export function listarSalasRecordadas(): SalaRecordada[] {
  try {
    const entradas: [string, string | null][] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (clave) entradas.push([clave, localStorage.getItem(clave)]);
    }
    return salasRecordadas(entradas);
  } catch {
    return [];
  }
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
