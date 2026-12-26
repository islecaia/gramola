"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Miniatura from "./Miniatura";
import {
  anteriorIndividual,
  claveEscucha,
  inicioIndividual,
  leerEstadoEscucha,
  marcarEscuchada,
  siguienteIndividual,
  type EstadoEscucha,
} from "@/lib/escucha-individual";
import type { CancionCola } from "@/lib/tipos";
import { YT_ESTADO, cargarAPIYouTube, type ReproductorYT } from "@/lib/youtube-iframe";

/**
 * FR-040: por dónde va este dispositivo en la escucha individual. Se guarda solo aquí (localStorage):
 * la cola común no cambia. Lo usan el reproductor personal y «A continuación» (▶ personal y ✓).
 */
export function useEscuchaIndividual(codigo: string, lista: CancionCola[]) {
  const [estado, setEstado] = useState<EstadoEscucha>(() => {
    try {
      return leerEstadoEscucha(localStorage.getItem(claveEscucha(codigo)));
    } catch {
      return leerEstadoEscucha(null);
    }
  });
  const actual = inicioIndividual(lista, estado);

  useEffect(() => {
    try {
      localStorage.setItem(claveEscucha(codigo), JSON.stringify(estado));
    } catch {
      // Sin almacenamiento (modo privado lleno): se escucha igual, solo que al recargar empieza de cero.
    }
  }, [codigo, estado]);

  const escuchadas = useMemo(() => new Set(estado.escuchadas), [estado.escuchadas]);
  // No suena nada hasta el primer toque (▶ del reproductor o de una canción): así no empieza sola al abrir la sala.
  // `pedido` cuenta los toques, para volver a poner a sonar la misma canción si se pulsa otra vez.
  const [pedido, setPedido] = useState(0);
  // Se fija siempre la canción (también con el ▶ general), para que no cambie sola si entra otra antes en la lista.
  // La que ha llegado a sonar aquí: si se deja para ir a otra (⏭, ⏮ o el ▶ de la lista), cuenta como escuchada.
  const sonada = useRef<string | null>(null);
  const empezada = useCallback((id: string) => {
    sonada.current = id;
  }, []);
  const escuchar = useCallback(
    (id: string | null) => {
      const elegida = id ?? actual;
      if (elegida)
        setEstado((e) => {
          const dejada = e.actual && e.actual !== elegida && sonada.current === e.actual ? marcarEscuchada(e, e.actual) : e;
          return { ...dejada, actual: elegida };
        });
      setPedido((n) => n + 1);
    },
    [actual],
  );
  /** Al terminar una canción: queda escuchada y se pasa a la siguiente (si no hay, se queda en ella). */
  const terminar = useCallback(
    (id: string) =>
      setEstado((e) => {
        const marcado = marcarEscuchada(e, id);
        return { ...marcado, actual: siguienteIndividual(lista, id, marcado.escuchadas) ?? id };
      }),
    [lista],
  );
  /** Una canción que no se puede reproducir aquí: se pasa a la siguiente sin marcarla como escuchada. */
  const saltarRota = useCallback(
    (id: string) => setEstado((e) => ({ ...e, actual: siguienteIndividual(lista, id, e.escuchadas) ?? id })),
    [lista],
  );
  return { actual, escuchadas, pedido, escuchar, terminar, saltarRota, empezada };
}

/** FR-040: el reproductor de cada uno. Play, pausa, anterior y siguiente, sin tocar a nadie más. */
export default function EscuchaIndividual({
  lista,
  actual,
  escuchadas,
  pedido,
  onEscuchar,
  onTerminar,
  onRota,
  onEmpezada,
}: {
  lista: CancionCola[];
  actual: string | null;
  escuchadas: ReadonlySet<string>;
  /** Cuántas veces se ha pedido escuchar (0 = aún no se ha pulsado nada). */
  pedido: number;
  onEscuchar: (id: string | null) => void;
  onTerminar: (id: string) => void;
  onRota: (id: string) => void;
  /** Ha empezado a sonar aquí: al dejarla por otra, cuenta como escuchada. */
  onEmpezada: (id: string) => void;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const reproductor = useRef<ReproductorYT | null>(null);
  const [listo, setListo] = useState(false);
  const empezado = pedido > 0;
  const [sonandoAqui, setSonandoAqui] = useState(false);
  const [fallo, setFallo] = useState("");
  const cargada = useRef<string | null>(null);
  const actualRef = useRef(actual);
  const alTerminar = useRef(onTerminar);
  const alRomperse = useRef(onRota);
  const alEmpezar = useRef(onEmpezada);
  useEffect(() => {
    actualRef.current = actual;
    alTerminar.current = onTerminar;
    alRomperse.current = onRota;
    alEmpezar.current = onEmpezada;
  }, [actual, onTerminar, onRota, onEmpezada]);

  const cancion = lista.find((c) => c.id === actual) ?? null;
  const anterior = anteriorIndividual(lista, actual);
  const siguiente = siguienteIndividual(lista, actual, [...escuchadas]);
  const llevas = lista.filter((c) => escuchadas.has(c.id)).length;
  const faltan = lista.length - llevas;

  useEffect(() => {
    let cancelado = false;
    cargarAPIYouTube()
      .then((YT) => {
        if (cancelado || !contenedor.current) return;
        const div = document.createElement("div");
        contenedor.current.replaceChildren(div);
        reproductor.current = new YT.Player(div, {
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 },
          events: {
            onReady: () => setListo(true),
            onStateChange: (e) => {
              setSonandoAqui(e.data === YT_ESTADO.SONANDO);
              if (e.data === YT_ESTADO.SONANDO && actualRef.current) alEmpezar.current(actualRef.current);
              if (e.data === YT_ESTADO.TERMINADO && actualRef.current) alTerminar.current(actualRef.current);
            },
            // Si una no se puede reproducir aquí, se pasa a la siguiente.
            onError: () => {
              if (actualRef.current) alRomperse.current(actualRef.current);
            },
          },
        });
      })
      .catch(() => setFallo("No se pudo cargar el reproductor de YouTube. Recarga la página."));
    return () => {
      cancelado = true;
      reproductor.current?.destroy();
      reproductor.current = null;
    };
  }, []);

  // Cuando cambia la canción (y ya se ha pulsado play alguna vez), se carga y suena.
  useEffect(() => {
    const yt = reproductor.current;
    if (!listo || !yt || !empezado || !cancion) return;
    if (cargada.current === cancion.id) return;
    cargada.current = cancion.id;
    yt.loadVideoById({ videoId: cancion.youtubeId });
  }, [listo, empezado, cancion]);

  // Otro toque sobre la que ya está cargada (▶ del reproductor o de la lista): vuelve a sonar.
  // Solo depende del id: que la lista se actualice (alguien añade una) no la vuelve a poner a sonar si estaba en pausa.
  const cancionId = cancion?.id ?? null;
  useEffect(() => {
    if (pedido > 0 && cancionId && cargada.current === cancionId) reproductor.current?.playVideo();
  }, [pedido, cancionId]);

  function playPausa() {
    const yt = reproductor.current;
    if (!yt || !cancion) return;
    if (empezado && sonandoAqui) yt.pauseVideo();
    else onEscuchar(null);
  }

  function ir(id: string | null) {
    if (id) onEscuchar(id);
  }

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4" aria-label="Tu reproductor">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Escucha individual</h2>
        <span className="text-[13px] text-tenue">Solo suena en este dispositivo</span>
      </div>
      {lista.length > 0 && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <p className="text-sm text-suave">
            Llevas <span className="font-semibold text-texto">{llevas}</span> de {lista.length}
            {" · "}
            {faltan === 0 ? "¡las has escuchado todas!" : `te ${faltan === 1 ? "falta 1" : `faltan ${faltan}`}`}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-borde" aria-hidden="true">
            <div className="h-full rounded-full bg-acento transition-[width]" style={{ width: `${(llevas / lista.length) * 100}%` }} />
          </div>
        </div>
      )}
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <div ref={contenedor} className="size-full" />
        {(!empezado || !cancion) && (
          <div className="absolute inset-0 flex items-center gap-3 bg-superficie/95 p-4">
            {cancion ? (
              <>
                <Miniatura cancion={cancion} grande />
                <div className="min-w-0">
                  <p className="line-clamp-2 font-display text-base font-bold">{cancion.titulo}</p>
                  <p className="truncate text-[13px] text-tenue">{cancion.canal}</p>
                </div>
              </>
            ) : (
              <p className="w-full text-center text-sm text-suave">La lista está vacía. Añade una canción y pulsa ▶.</p>
            )}
          </div>
        )}
      </div>
      {cancion && empezado && <p className="line-clamp-2 text-[15px] font-medium">{cancion.titulo}</p>}
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => ir(anterior)}
          disabled={!anterior}
          aria-label="Canción anterior"
          className="flex size-12 items-center justify-center rounded-full border border-borde disabled:opacity-40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M19 5.5v13a1 1 0 0 1-1.5.86L8 13.7V18a1 1 0 0 1-2 0V6a1 1 0 0 1 2 0v4.3l9.5-5.66A1 1 0 0 1 19 5.5Z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={playPausa}
          disabled={!cancion || !listo}
          aria-label={empezado && sonandoAqui ? "Pausa" : "Escuchar"}
          className="flex size-14 items-center justify-center rounded-full bg-acento text-acento-tinta disabled:opacity-40"
        >
          {empezado && sonandoAqui ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
            </svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 4.5v15l12.5-7.5z" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={() => ir(siguiente)}
          disabled={!siguiente}
          aria-label="Canción siguiente"
          className="flex size-12 items-center justify-center rounded-full border border-borde disabled:opacity-40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M5 5.5v13a1 1 0 0 0 1.5.86L16 13.7V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.3L6.5 4.64A1 1 0 0 0 5 5.5Z" />
          </svg>
        </button>
      </div>
      {cancion && empezado && !siguiente && escuchadas.has(cancion.id) && (
        <p className="text-center text-sm text-suave">Has llegado al final. Cuando alguien añada otra, pulsa ⏭.</p>
      )}
      <p className="text-[13px] text-tenue">
        En el móvil, la música se para si bloqueas la pantalla o cambias de app: así funciona YouTube dentro de una web.
      </p>
      {fallo && (
        <p role="alert" className="text-sm text-acento">
          {fallo}
        </p>
      )}
    </section>
  );
}
