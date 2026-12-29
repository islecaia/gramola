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
  /** La sala tal como se vio al entrar: permite pintarla al momento al volver, mientras se comprueba el token. */
  sala?: SalaPublica;
  /** FR-054: cuándo se guardó (ISO), para ordenar «Tus salas». Las sesiones antiguas no la tienen. */
  guardadaEl?: string;
}

/** Respuesta de las rutas /api/salas y /api/salas/[codigo]/unirse. */
export interface RespuestaEntrada {
  sala: SalaPublica;
  token: string;
  participante: Participante;
}

/** FR-021: duración máxima de una canción, por sala: de 1 a 180 minutos (10 por defecto) o sin límite (null). */
export const DURACION_MAX_POR_DEFECTO_MIN = 10;
export const DURACION_MAX_TOPE_MIN = 180;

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
  /** Estilo (HU9), o null si se añadió sin el modo por estilos. */
  estiloId: string | null;
  /** Cuándo se añadió (ISO); para exportar (FR-035). */
  anadidaEl: string;
  /** FR-058 🔁: la que suena volverá a empezar una vez al acabar. */
  repetir?: boolean;
}

/** FR-058 🔁: valor de `skip_reason` en la que suena para que se repita una vez (sin SQL, elección de Ismael 29/12). */
export const MARCA_REPETIR = "repetir";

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

/** FR-023: una sala sin actividad durante este tiempo se cierra sola. */
export const CADUCIDAD_SALA_MS = 5 * 24 * 60 * 60 * 1000;

/** FR-012: bloqueo tras sonar, de 0 a 240 min (60 por defecto) o definitivo. */
export const BLOQUEO_MIN_MAX = 240;
export type ModoBloqueo = "minutes" | "permanent";

/** Ajustes de la sala (HU8) y su estado, tal como los lee el navegador en directo. */
export interface AjustesSala {
  nombre: string;
  modoBloqueo: ModoBloqueo;
  minutosBloqueo: number;
  cerrada: boolean;
  /** HU9: modo por estilos activado y canciones por bloque (FR-024, FR-027). */
  modoEstilos: boolean;
  tamanoBloque: number;
  /** FR-034: si la pantalla grande enseña la franja con el QR y «A continuación». */
  mostrarFranja: boolean;
  /** FR-021: minutos que puede durar una canción, o null si no hay límite. */
  duracionMaximaMin: number | null;
  /** FR-037: «Nombres ocultos» activo (los invitados no ven quién puso cada canción). */
  nombresOcultos: boolean;
  /** FR-039: «Bloquear entrada» activo (solo entra alguien nuevo con el pase). */
  entradaBloqueada: boolean;
  /** FR-040: «Escucha individual» activa (cada uno escucha la lista en su dispositivo; la sala se para). */
  escuchaIndividual: boolean;
  /** FR-043: desde cuándo pueden subir fotos los invitados (ISO), o null si no hay bloqueo. */
  fotosDesde: string | null;
  /** FR-044: «Repartir turnos» activo (las canciones nuevas entran en su ronda; con estilos, bloques variados). */
  repartirTurnos: boolean;
  /** FR-048: cuándo se vació «Ya han sonado» (ISO), o null. La lista solo enseña lo que sonó después. */
  historialVaciadoEl: string | null;
  /** FR-051: si el top 3 del ranking sale en la franja de la pantalla grande. */
  mostrarRanking: boolean;
}

/** Participante de la lista de «Gestionar sala» (FR-019). */
export interface ParticipanteSala extends Participante {
  creado: string;
  /** HU12: cuándo se le sacó de la sala y hasta cuándo (null = sin límite). Sin expulsar, los dos null. */
  expulsadoEl: string | null;
  expulsadoHasta: string | null;
}

/** skip_reason de una canción saltada a mano (FR-017): no se avisa como error ni bloquea. */
export const MOTIVO_MANUAL = "manual";

/** Canción que ya sonó o se saltó, para la lista «Ya sonaron» (FR-030). */
export interface CancionSonada {
  id: string;
  /** FR-033: para volver a ponerla («Otra vez»). */
  youtubeId: string;
  titulo: string;
  canal: string;
  miniatura: string;
  aliasAnadidaPor: string | null;
  anadidaPor: string | null;
  cuando: string;
  saltada: boolean;
  estiloId: string | null;
}
