export type Rol = "host" | "admin" | "guest";

export const NOMBRE_ROL: Record<Rol, string> = {
  host: "Anfitrión",
  admin: "Admin",
  guest: "Invitado",
};

export interface SalaPublica {
  id: string;
  codigo: string;
  nombre: string;
}

export interface Participante {
  id: string;
  alias: string;
  rol: Rol;
}

/** Lo que el dispositivo recuerda de cada sala (FR-003). */
export interface SesionSala {
  token: string;
  participante: Participante;
}

/** Respuesta de las rutas /api/salas y /api/salas/[codigo]/unirse. */
export interface RespuestaEntrada {
  sala: SalaPublica;
  token: string;
  participante: Participante;
}

/** Máximo de duración de una canción (FR-021). */
export const DURACION_MAXIMA_S = 600;

export type EstadoCancion = "queued" | "playing" | "played" | "skipped" | "removed";

/** Canción de la cola tal como la ve el navegador. */
export interface CancionCola {
  id: string;
  youtubeId: string;
  titulo: string;
  canal: string;
  duracionS: number;
  miniatura: string;
  anadidaPor: string | null;
  aliasAnadidaPor: string | null;
  estado: EstadoCancion;
  /** Cuándo empezó a sonar (ISO), solo si está sonando. */
  inicio: string | null;
  /** Si el vídeo del reproductor está parado: el segundo en el que se quedó. Si suena, null. */
  pausadaEnS: number | null;
}

/**
 * Segundo por el que va la canción que suena: fijo si el vídeo está parado y, si no,
 * calculado desde que empezó (started_at). null si no se sabe.
 */
export function segundoActual(cancion: CancionCola, ahora: number): number | null {
  if (cancion.duracionS <= 0) return null;
  if (cancion.pausadaEnS !== null) return Math.min(cancion.duracionS, Math.max(0, cancion.pausadaEnS));
  if (!cancion.inicio) return null;
  return Math.min(cancion.duracionS, Math.max(0, (ahora - new Date(cancion.inicio).getTime()) / 1000));
}

/** Última canción saltada por no poder reproducirse (HU4 escenario 3). */
export interface CancionSaltada {
  id: string;
  titulo: string;
  cuando: string;
}

/** Resultado de búsqueda devuelto por /api/salas/[codigo]/buscar. `duracionS` null = desconocida. */
export interface ResultadoBusqueda {
  youtubeId: string;
  titulo: string;
  canal: string;
  duracionS: number | null;
  miniatura: string;
  /** Si ya sonó y está bloqueada (HU5 escenario 4), el motivo corto; si no, ausente. */
  yaSono?: string;
}

/** Estado del reproductor de la sala (FR-022), tal como lo lee el navegador. */
export interface EstadoReproductor {
  participanteId: string | null;
  dispositivo: string | null;
  /** Último latido del reproductor (ISO), o null. */
  latido: string | null;
}

/** Sin latido durante este tiempo, el reproductor se da por perdido y otro puede tomarlo. */
export const REPRODUCTOR_CADUCA_MS = 90_000;
export const LATIDO_MS = 30_000;

/** skip_reason de una canción saltada a mano (FR-017): no se avisa como error ni bloquea. */
export const MOTIVO_MANUAL = "manual";

/** Canción que ya sonó o se saltó, para la lista «Ya sonaron» (FR-030). */
export interface CancionSonada {
  id: string;
  titulo: string;
  canal: string;
  miniatura: string;
  aliasAnadidaPor: string | null;
  anadidaPor: string | null;
  cuando: string;
  saltada: boolean;
}
