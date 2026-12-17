"use client";

import { useEffect, useRef, useState } from "react";
import { colorEstilo, type Estilo } from "@/lib/estilos";
import { formatoDuracion } from "@/lib/formato";
import { TEXTO_NO_ANADIBLE, motivoNoAnadible } from "@/lib/reglas-cola";
import { type CancionCola, type ResultadoBusqueda } from "@/lib/tipos";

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
  /** HU9: estilos de la sala si el modo por estilos está activo (si no, null). */
  estilos: Estilo[] | null;
  onSesionCaducada: () => void;
}

/**
 * Sección de la sala para buscar en YouTube o pegar un enlace, y añadir a la cola (HU3).
 * Antes era una pantalla aparte (pantalla 3 del diseño); ahora va dentro de la propia sala.
 */
/** La última canción añadida con su estilo detectado, para poder corregirlo (FR-025b). */
interface Anadida {
  id: string;
  titulo: string;
  estiloId: string;
  cambiando: boolean;
}

export default function BuscarSeccion({ codigo, token, sonando, enCola, estilos, onSesionCaducada }: Props) {
  const [anadida, setAnadida] = useState<Anadida | null>(null);
  const [consulta, setConsulta] = useState("");
  const [estado, setEstado] = useState<EstadoBusqueda>({ tipo: "inicio" });
  const [anadiendo, setAnadiendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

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

  /** Oculta los resultados y vacía el campo para volver a ver la cola. */
  function cerrarBusqueda() {
    setEstado({ tipo: "inicio" });
    setConsulta("");
    setAviso(null);
  }

  const hayBusqueda = estado.tipo === "resultados" || estado.tipo === "error";

  async function anadir(video: ResultadoBusqueda) {
    setAnadiendo(video.youtubeId);
    setAnadida(null);
    try {
      const res = await fetch(`/api/salas/${codigo}/cola`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, youtubeId: video.youtubeId }),
      });
      const datos = await res.json();
      if (res.ok && datos.estilo && estilos) {
        // Pantalla 3: «Estilo detectado: Latino · ¿No es? Cambiar». Se queda hasta que se cierra.
        setAviso(null);
        setAnadida({ id: datos.id, titulo: datos.titulo, estiloId: datos.estilo.id, cambiando: false });
      } else if (res.ok) setAviso({ ok: true, texto: `«${datos.titulo}» añadida` });
      else if (datos.tokenInvalido) onSesionCaducada();
      else setAviso({ ok: false, texto: datos.error ?? "No se pudo añadir." });
    } catch {
      setAviso({ ok: false, texto: "No hay conexión: la canción no se ha añadido." });
    } finally {
      setAnadiendo(null);
    }
  }

  /** FR-025b: quien la añadió corrige el estilo detectado; la canción pasa al bloque de ese estilo. */
  async function corregirEstilo(estiloId: string) {
    if (!anadida) return;
    const antes = anadida;
    setAnadida({ ...antes, estiloId, cambiando: false });
    try {
      const res = await fetch(`/api/salas/${codigo}/cola/${antes.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, estiloId }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else {
        setAnadida(antes);
        setAviso({ ok: false, texto: datos.error ?? "No se pudo cambiar el estilo." });
      }
    } catch {
      setAnadida(antes);
      setAviso({ ok: false, texto: "No hay conexión: el estilo no ha cambiado." });
    }
  }

  /** Por qué no se puede añadir un resultado, o null si se puede. */
  function bloqueo(video: ResultadoBusqueda): string | null {
    if (sonando?.youtubeId === video.youtubeId) return "Está sonando ahora";
    const i = enCola.findIndex((c) => c.youtubeId === video.youtubeId);
    if (i !== -1) return `Ya está en la cola (posición ${i + 1})`;
    if (video.yaSono) return video.yaSono;
    const motivo = motivoNoAnadible(video.duracionS);
    return motivo ? TEXTO_NO_ANADIBLE[motivo].corto : null;
  }

  const botonCerrar = (
      <button
        type="button"
        onClick={cerrarBusqueda}
        className="flex min-h-11 items-center justify-center gap-2 self-start rounded-xl border border-borde px-4 text-base font-medium text-suave"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
        Cerrar búsqueda
      </button>
  );

  return (
    <section aria-labelledby="titulo-buscar" className="flex flex-col gap-3 rounded-[20px] bg-superficie p-5">
        <h2 id="titulo-buscar" className="font-display text-lg font-bold leading-snug">
          Busca una canción o pega un enlace de YouTube
        </h2>

        <form
          onSubmit={buscar}
          role="search"
          className="flex gap-2"
          onKeyDown={(e) => {
            if (e.key === "Escape" && hayBusqueda) {
              e.preventDefault();
              cerrarBusqueda();
            }
          }}
        >
          <label className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-borde bg-fondo px-3.5 focus-within:border-acento">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-suave" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="sr-only">Artista, canción o enlace de YouTube</span>
            <input
              ref={entrada}
              type="search"
              enterKeyHint="search"
              value={consulta}
              onChange={(e) => setConsulta(e.target.value)}
              placeholder="Artista, canción o enlace"
              className="min-w-0 flex-1 bg-transparent text-base text-texto placeholder:text-tenue focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={estado.tipo === "buscando" || !consulta.trim()}
            className="h-12 shrink-0 rounded-xl bg-acento px-4 text-base font-semibold text-acento-tinta disabled:opacity-60"
          >
            {estado.tipo === "buscando" ? "Buscando…" : "Buscar"}
          </button>
        </form>

        {aviso && (
          <p role="status" className={`flex items-center gap-2 text-sm font-medium ${aviso.ok ? "text-[#5FD39A]" : "text-acento"}`}>
            <span aria-hidden="true">{aviso.ok ? "✓" : "!"}</span>
            {aviso.texto}
          </p>
        )}

        {anadida && estilos && <EstiloDetectado anadida={anadida} estilos={estilos} onCambiar={corregirEstilo} onAbrir={(cambiando) => setAnadida({ ...anadida, cambiando })} onCerrar={() => setAnadida(null)} />}

        {hayBusqueda && botonCerrar}

        {estado.tipo === "error" && (
          <div role="alert" className="flex flex-col gap-1 rounded-xl border border-borde p-4">
            <p className="text-texto">{estado.mensaje}</p>
            {estado.sinBusqueda && (
              <p className="text-sm text-suave">Abre la canción en YouTube, copia su enlace y pégalo en el buscador.</p>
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
                  <div className="relative h-[45px] w-20 shrink-0 overflow-hidden rounded-lg bg-borde">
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
                      aria-label={`Añadir ${video.titulo} a la cola`}
                      className="flex h-11 min-w-[84px] shrink-0 items-center justify-center rounded-xl bg-acento px-3 text-[15px] font-semibold text-acento-tinta disabled:opacity-60"
                    >
                      {anadiendo === video.youtubeId ? "Añadiendo…" : "Añadir"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {estado.tipo === "resultados" && estado.resultados.length > 4 && botonCerrar}
    </section>
  );
}

/** Aviso de canción añadida con el estilo detectado y el botón «¿No es? Cambiar» (pantalla 3 del diseño). */
function EstiloDetectado({
  anadida,
  estilos,
  onCambiar,
  onAbrir,
  onCerrar,
}: {
  anadida: Anadida;
  estilos: Estilo[];
  onCambiar: (estiloId: string) => void;
  onAbrir: (cambiando: boolean) => void;
  onCerrar: () => void;
}) {
  const estilo = estilos.find((e) => e.id === anadida.estiloId);
  const color = colorEstilo(estilo);
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-borde p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 font-medium">
          <span className="text-[#5FD39A]" aria-hidden="true">✓</span>
          «{anadida.titulo}» añadida
        </p>
        <button type="button" onClick={onCerrar} aria-label="Cerrar aviso" className="-m-2 flex size-11 shrink-0 items-center justify-center text-suave">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-suave">
          Estilo detectado:
          <span className="rounded-lg px-2.5 py-1 font-semibold" style={{ color, backgroundColor: `${color}26` }}>
            {estilo?.nombre ?? "Otros"}
          </span>
        </p>
        {!anadida.cambiando && (
          <button type="button" onClick={() => onAbrir(true)} className="min-h-11 rounded-xl border border-borde px-4 text-sm font-medium">
            ¿No es? Cambiar
          </button>
        )}
      </div>
      {anadida.cambiando && (
        <div role="radiogroup" aria-label="Elige el estilo" className="flex flex-wrap gap-2">
          {estilos.map((e) => {
            const c = colorEstilo(e);
            const elegido = e.id === anadida.estiloId;
            return (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={elegido}
                onClick={() => onCambiar(e.id)}
                className="min-h-11 rounded-xl border px-3.5 text-sm font-semibold"
                style={{ color: c, borderColor: elegido ? c : "var(--color-borde, #34303F)", backgroundColor: elegido ? `${c}26` : "transparent" }}
              >
                {e.nombre}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
