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
}

/** Resultado de búsqueda devuelto por /api/salas/[codigo]/buscar. `duracionS` null = desconocida. */
export interface ResultadoBusqueda {
  youtubeId: string;
  titulo: string;
  canal: string;
  duracionS: number | null;
  miniatura: string;
}
