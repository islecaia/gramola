/**
 * Posición del vídeo (FR-022): started_at = ahora − segundos; mientras está parada, played_at = ahora
 * marca la pausa (la barra se queda fija en played_at − started_at). Al reanudar, played_at vuelve a null.
 * Va aparte de reproductor.ts para poder usarla también desde código que llega al navegador.
 */
export function cambiosPosicion(segundos: number, pausada: boolean, ahora: Date) {
  return {
    started_at: new Date(ahora.getTime() - Math.floor(segundos) * 1000).toISOString(),
    played_at: pausada ? ahora.toISOString() : null,
  };
}
