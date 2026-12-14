"use client";

import { useEffect, useRef, useState } from "react";
import { formatoDuracion } from "@/lib/formato";
import { DURACION_MAXIMA_S, type CancionCola, type ResultadoBusqueda } from "@/lib/tipos";

type EstadoBusqueda =
  | { tipo: "inicio" }
  | { tipo: "buscando" }
  | { tipo: "resultados"; resultados: ResultadoBusqueda[] }
  | { tipo: "error"; mensaje: string; sinBusqueda: boolean };

interface Props {
  codigo: string;
  token: string;
  /** Lo que suena y lo que espera, para marcar los resultados que ya están (HU5 escenario 4). */
  sonando: CancionCola | null;
  enCola: CancionCola[];
  onCerrar: () => void;
  onSesionCaducada: () => void;
}

/** Pantalla 3 del diseño: buscar en YouTube o pegar un enlace, y añadir a la cola (HU3). */
export default function BuscarPanel({ codigo, token, sonando, enCola, onCerrar, onSesionCaducada }: Props) {
  const [consulta, setConsulta] = useState("");
  const [estado, setEstado] = useState<EstadoBusqueda>({ tipo: "inicio" });
  const [anadiendo, setAnadiendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    entrada.current?.focus();
    const alPulsar = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [onCerrar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    const q = consulta.trim();
    if (!q) return;
    entrada.current?.blur(); // cierra el teclado del móvil para ver los resultados
    setEstado({ tipo: "buscando" });
    try {
      const res = await fetch(`/api/salas/${codigo}/buscar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, q }),
      });
      const datos = await res.json();
      if (res.ok) setEstado({ tipo: "resultados", resultados: datos.resultados });
      else if (datos.tokenInvalido) onSesionCaducada();
      else setEstado({ tipo: "error", mensaje: datos.error ?? "No se pudo buscar.", sinBusqueda: Boolean(datos.sinBusqueda) });
    } catch {
      setEstado({ tipo: "error", mensaje: "No hay conexión. Comprueba tu internet e inténtalo de nuevo.", sinBusqueda: false });
    }
  }

  async function anadir(video: ResultadoBusqueda) {
    setAnadiendo(video.youtubeId);
    try {
      const res = await fetch(`/api/salas/${codigo}/cola`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, youtubeId: video.youtubeId }),
      });
      const datos = await res.json();
      if (res.ok) setAviso({ ok: true, texto: `«${datos.titulo}» añadida` });
      else if (datos.tokenInvalido) onSesionCaducada();
      else setAviso({ ok: false, texto: datos.error ?? "No se pudo añadir." });
    } catch {
      setAviso({ ok: false, texto: "No hay conexión: la canción no se ha añadido." });
    } finally {
      setAnadiendo(null);
    }
  }

  /** Por qué no se puede añadir un resultado, o null si se puede. */
  function bloqueo(video: ResultadoBusqueda): string | null {
    if (sonando?.youtubeId === video.youtubeId) return "Está sonando ahora";
    const i = enCola.findIndex((c) => c.youtubeId === video.youtubeId);
    if (i !== -1) return `Ya está en la cola (posición ${i + 1})`;
    if (video.duracionS !== null && video.duracionS > DURACION_MAXIMA_S) return "Dura más de 10 min";
    if (video.duracionS === 0) return "Es un directo";
    return null;
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Añadir canción" className="fixed inset-0 z-20 flex justify-center bg-fondo">
      <div className="flex w-full max-w-md flex-col gap-4 overflow-y-auto px-5 pb-32 pt-8">
        <header className="flex items-center gap-2">
          <button type="button" onClick={onCerrar} aria-label="Volver a la sala" className="-ml-2 flex size-11 items-center justify-center rounded-xl">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <h1 className="font-display text-2xl font-bold tracking-tight">Añadir canción</h1>
        </header>

        <form onSubmit={buscar} role="search">
          <label className="flex h-14 items-center gap-3 rounded-2xl border border-borde bg-superficie px-4 focus-within:border-acento">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-suave" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="sr-only">Buscar en YouTube o pegar un enlace</span>
            <input
              ref={entrada}
              type="search"
              enterKeyHint="search"
              value={consulta}
              onChange={(e) => setConsulta(e.target.value)}
              placeholder="Canción, artista o enlace"
              className="min-w-0 flex-1 bg-transparent text-[17px] text-texto placeholder:text-tenue focus:outline-none"
            />
          </label>
        </form>
        <p className="-mt-1 text-[13px] text-tenue">Resultados de YouTube · o pega un enlace de YouTube</p>

        {estado.tipo === "buscando" && <p className="py-6 text-center text-suave">Buscando…</p>}

        {estado.tipo === "error" && (
          <div role="alert" className="flex flex-col gap-1 rounded-2xl border border-borde p-4">
            <p className="text-texto">{estado.mensaje}</p>
            {estado.sinBusqueda && (
              <p className="text-sm text-suave">Abre la canción en YouTube, copia su enlace y pégalo arriba.</p>
            )}
          </div>
        )}

        {estado.tipo === "resultados" && estado.resultados.length === 0 && (
          <div className="py-6 text-center">
            <p className="font-medium">No hay resultados</p>
            <p className="text-sm text-suave">Prueba con otras palabras, por ejemplo el artista y el título.</p>
          </div>
        )}

        {estado.tipo === "resultados" && estado.resultados.length > 0 && (
          <ul className="flex flex-col gap-3">
            {estado.resultados.map((video) => {
              const motivo = bloqueo(video);
              return (
                <li key={video.youtubeId} className="flex items-center gap-3">
                  <div className="relative h-[54px] w-24 shrink-0 overflow-hidden rounded-lg bg-borde">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={video.miniatura} alt="" loading="lazy" className="size-full object-cover" />
                    {video.duracionS !== null && video.duracionS > 0 && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[11px] font-semibold">
                        {formatoDuracion(video.duracionS)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`line-clamp-2 text-[15px] font-medium leading-snug ${motivo ? "text-suave" : ""}`}>{video.titulo}</p>
                    <p className="truncate text-[13px] text-tenue">{video.canal}</p>
                    {motivo && <p className="text-[13px] font-medium text-[#E8A05C]">{motivo}</p>}
                  </div>
                  {motivo ? (
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-borde text-tenue" aria-label={motivo}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <rect x="5" y="11" width="14" height="10" rx="2" />
                        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                      </svg>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => anadir(video)}
                      disabled={anadiendo !== null}
                      aria-label={`Añadir ${video.titulo}`}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-acento text-acento-tinta disabled:opacity-60"
                    >
                      {anadiendo === video.youtubeId ? (
                        <span className="size-4 animate-spin rounded-full border-2 border-acento-tinta border-t-transparent" />
                      ) : (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      )}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {aviso && (
        <div role="status" className="fixed inset-x-0 bottom-0 flex justify-center">
          <div className="flex w-full max-w-md items-center gap-3 rounded-t-[20px] bg-superficie px-5 py-5">
            <span className={aviso.ok ? "text-[#5FD39A]" : "text-acento"} aria-hidden="true">
              {aviso.ok ? "✓" : "!"}
            </span>
            <p className="flex-1 font-medium">{aviso.texto}</p>
          </div>
        </div>
      )}
    </div>
  );
}
