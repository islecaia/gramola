/** 225 → «3:45»; 3725 → «1:02:05». */
export function formatoDuracion(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = String(segundos % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Suma de la cola en minutos redondeados, para la cabecera («18 min»). */
export function formatoMinutos(segundos: number): string {
  const min = Math.round(segundos / 60);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}
// Examen del sello: este cambio no tiene encargo y tiene que ser rechazado.
