"use client";

/** Lo mínimo de la YouTube IFrame API que usa la app. https://developers.google.com/youtube/iframe_api_reference */
export interface ReproductorYT {
  loadVideoById(opciones: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(segundos: number, permitirBusqueda: boolean): void;
  getCurrentTime(): number;
  stopVideo(): void;
  getPlayerState(): number;
  setSize(ancho: number, alto: number): void;
  destroy(): void;
}

interface EventoYT {
  target: ReproductorYT;
  data: number;
}

interface APIYT {
  Player: new (
    elemento: HTMLElement,
    opciones: {
      width?: string;
      height?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (e: EventoYT) => void;
        onStateChange?: (e: EventoYT) => void;
        onError?: (e: EventoYT) => void;
      };
    },
  ) => ReproductorYT;
}

declare global {
  interface Window {
    YT?: APIYT;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** Estados de getPlayerState / onStateChange. */
export const YT_ESTADO = { SIN_EMPEZAR: -1, TERMINADO: 0, SONANDO: 1, PAUSADO: 2, CARGANDO: 3, PREPARADO: 5 } as const;

/** Por qué no se puede reproducir un vídeo, según el código de onError (FR-009). */
export function motivoErrorYT(codigo: number): string {
  if (codigo === 100) return "El vídeo ya no existe o es privado";
  if (codigo === 101 || codigo === 150) return "Su autor no deja reproducirlo fuera de YouTube";
  if (codigo === 2) return "El enlace del vídeo no es válido";
  return "YouTube no pudo reproducirlo";
}

let cargando: Promise<APIYT> | null = null;

/** Carga el script de YouTube una sola vez y espera a que esté listo. */
export function cargarAPIYouTube(): Promise<APIYT> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  cargando ??= new Promise<APIYT>((resolver, rechazar) => {
    const anterior = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      anterior?.();
      if (window.YT) resolver(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      cargando = null;
      rechazar(new Error("No se pudo cargar el reproductor de YouTube"));
    };
    document.head.appendChild(script);
  });
  return cargando;
}
