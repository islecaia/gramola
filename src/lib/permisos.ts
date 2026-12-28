import type { Participante, Rol } from "./tipos";

/**
 * Quién puede hacer qué en una sala (FR-015 a FR-018 y decisiones de la spec).
 * Lo usan las rutas API, que son las que deciden, y la interfaz, para enseñar solo los botones que valen:
 * así los dos lados no pueden dejar de coincidir.
 */
export type Accion =
  /** Ser el dispositivo reproductor y usar sus acciones (HU4, FR-022). */
  | "reproducir"
  /** Pasar a este dispositivo un reproductor que está activo en otro (FR-022). */
  | "pasarReproductor"
  /** Saltar la canción que suena desde cualquier dispositivo (FR-017). */
  | "saltar"
  /** Quitar de la cola canciones de otros (FR-017); las propias las quita cualquiera (FR-018). */
  | "quitarCualquiera"
  /** Reordenar la cola: mover canciones y grupos de estilo (FR-017, FR-026). */
  | "reordenar"
  /** Cambiar el estilo de cualquier canción de la cola (FR-029); el de las propias lo corrige quien la añadió (FR-025b). */
  | "cambiarEstilo"
  /** Hacer admin a un invitado (FR-016). */
  | "hacerAdmin"
  /** Devolver a invitado a un admin (FR-016, decisión 7). */
  | "quitarAdmin"
  /** Volver a poner una canción que aún está bloqueada tras sonar («Ponerla igualmente», FR-033). */
  | "saltarBloqueo"
  /** Importar en la cola la copia de otra sala (FR-035). */
  | "importar"
  /** Añadir canciones aleatorias parecidas a las de la sala (FR-047). */
  | "anadirAleatorias"
  /** Vaciar la cola, un bloque de estilo o «Ya han sonado» (FR-048). */
  | "vaciarListas"
  /** Mezclar la cola al azar una vez (FR-049). */
  | "mezclarCola"
  /** Ver quién puso cada canción con «Nombres ocultos» activo (FR-037). */
  | "verNombresOcultos"
  /** Bloquear o abrir la entrada y ver o cambiar el pase de la sala (FR-039). */
  | "bloquearEntrada"
  /** Cambiar los ajustes de la sala (HU8). */
  | "cambiarAjustes"
  /** Borrar fotos de otros (FR-041); las propias las borra cualquiera. */
  | "borrarCualquierFoto"
  /** Borrar todas las fotos de la sala de una vez (FR-045). */
  | "borrarTodasLasFotos"
  /** Subir fotos antes de «Fotos a partir de» (FR-043); los invitados esperan a la hora. */
  | "subirFotosSiempre"
  /** Cerrar la sala (FR-023). */
  | "cerrarSala"
  /** Pasar el anfitrión a otra persona; quien lo era pasa a administrador (FR-042). */
  | "traspasarAnfitrion";

const QUIEN_PUEDE: Record<Accion, readonly Rol[]> = {
  reproducir: ["host", "admin"],
  pasarReproductor: ["host"],
  saltar: ["host", "admin"],
  quitarCualquiera: ["host", "admin"],
  cambiarEstilo: ["host", "admin"],
  reordenar: ["host", "admin"],
  hacerAdmin: ["host", "admin"],
  quitarAdmin: ["host"],
  cambiarAjustes: ["host", "admin"],
  saltarBloqueo: ["host", "admin"],
  importar: ["host", "admin"],
  anadirAleatorias: ["host", "admin"],
  vaciarListas: ["host", "admin"],
  mezclarCola: ["host", "admin"],
  verNombresOcultos: ["host", "admin"],
  bloquearEntrada: ["host", "admin"],
  borrarCualquierFoto: ["host", "admin"],
  borrarTodasLasFotos: ["host"],
  subirFotosSiempre: ["host", "admin"],
  cerrarSala: ["host"],
  traspasarAnfitrion: ["host"],
};

export function puede(rol: Rol, accion: Accion): boolean {
  return QUIEN_PUEDE[accion].includes(rol);
}

/** FR-017 / FR-018: cada uno quita las suyas; anfitrión y admins, cualquiera. */
export function puedeQuitarCancion(yo: Participante, anadidaPor: string | null): boolean {
  return anadidaPor === yo.id || puede(yo.rol, "quitarCualquiera");
}

/** FR-041: cada uno borra sus fotos; anfitrión y admins, cualquiera. */
export function puedeBorrarFoto(yo: Participante, subidaPor: string | null): boolean {
  return (subidaPor !== null && subidaPor === yo.id) || puede(yo.rol, "borrarCualquierFoto");
}

/** FR-025b / FR-029: quien añadió la canción corrige su estilo; anfitrión y admins, el de cualquiera. */
export function puedeCambiarEstilo(yo: Participante, anadidaPor: string | null): boolean {
  return anadidaPor === yo.id || puede(yo.rol, "cambiarEstilo");
}

/**
 * HU7: si `yo` puede dejar a `otro` con el rol `nuevo`. Al anfitrión nadie le cambia el rol.
 * Devuelve el motivo si no se puede, o null si se puede.
 */
export function motivoNoCambiarRol(
  yo: Participante,
  otro: { rol: Rol },
  nuevo: "admin" | "guest",
): string | null {
  if (otro.rol === "host") return "Al anfitrión no se le puede cambiar el rol.";
  if (nuevo === "admin" && !puede(yo.rol, "hacerAdmin")) return "Solo el anfitrión o un admin pueden hacer admin a alguien.";
  if (nuevo === "guest" && !puede(yo.rol, "quitarAdmin")) return "Solo el anfitrión puede quitar permisos de admin.";
  return null;
}

/**
 * FR-042: si `yo` puede pasar el anfitrión a `otro` (`fuera`: expulsado ahora mismo).
 * Devuelve el motivo si no se puede, o null si se puede.
 */
export function motivoNoTraspasar(yo: Participante, otro: { id: string; rol: Rol; fuera: boolean }): string | null {
  if (!puede(yo.rol, "traspasarAnfitrion")) return "Solo el anfitrión puede pasar el anfitrión.";
  if (otro.id === yo.id) return "Ya eres el anfitrión.";
  if (otro.fuera) return "No puedes pasar el anfitrión a alguien que está fuera de la sala.";
  return null;
}

/**
 * HU12 / FR-032: si `yo` puede expulsar a `otro` (o readmitirlo). El anfitrión expulsa a invitados y admins;
 * un admin, solo a invitados. Al anfitrión no se le expulsa, ni nadie se expulsa a sí mismo.
 * Devuelve el motivo si no se puede, o null si se puede.
 */
export function motivoNoExpulsar(yo: Participante, otro: { id: string; rol: Rol }): string | null {
  if (otro.id === yo.id) return "No puedes sacarte a ti mismo de la sala.";
  if (otro.rol === "host") return "Al anfitrión no se le puede sacar de la sala.";
  if (yo.rol === "guest") return "Solo el anfitrión o un admin pueden sacar a alguien de la sala.";
  if (otro.rol === "admin" && yo.rol !== "host") return "Solo el anfitrión puede sacar a un admin.";
  return null;
}
