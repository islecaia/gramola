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
