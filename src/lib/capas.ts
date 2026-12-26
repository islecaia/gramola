/**
 * Capas (z-index) de la pantalla, en un solo sitio para que las ventanas queden siempre encima.
 * Son clases de Tailwind escritas enteras, para que Tailwind las encuentre al generar el CSS.
 */

/** Las ventanas modales (p. ej. «Invitar»): por encima de todo, también del vídeo y de la pantalla grande. */
export const CAPA_VENTANA = "z-60";

/** Las capas que usa el reproductor de la sala (avisos sobre el vídeo y pantalla grande). Todas por debajo de la ventana. */
export const CAPAS_REPRODUCTOR = ["z-10", "z-20", "z-50"] as const;
