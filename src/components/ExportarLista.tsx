"use client";

import { useEffect, useRef, useState } from "react";
import { CAPA_VENTANA } from "@/lib/capas";
import type { Estilo } from "@/lib/estilos";
import { sinNombres } from "@/lib/nombres-ocultos";
import { aCsv, aJson, cancionesDeParte, nombreArchivo, type CancionExportada, type ParteLista } from "@/lib/exportar";
import { supabase } from "@/lib/supabase";
import type { CancionCola } from "@/lib/tipos";

interface Props {
  sala: { id: string; codigo: string; nombre: string };
  sonando: CancionCola | null;
  /** La cola en el orden en que va a sonar. */
  cola: CancionCola[];
  estilos: Estilo[] | null;
  /** FR-037: con «Nombres ocultos», un invitado exporta sin la columna «Puesta por». */
  verNombres: boolean;
  /** FR-048: si se vació «Ya han sonado», solo se exporta lo que sonó después. */
  historialVaciadoEl?: string | null;
}

const PARTES: { valor: ParteLista; texto: string }[] = [
  { valor: "todo", texto: "Todo" },
  { valor: "cola", texto: "Solo la cola" },
  { valor: "sonadas", texto: "Solo «Ya han sonado»" },
];

function descargar(contenido: string, nombre: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * HU14 / FR-035: «Exportar» la lista de la sala, para cualquiera de la sala. En Excel (.csv) o como copia (.json)
 * para importarla en otra sala. Las que ya sonaron se leen todas (la lista «Ya sonaron» solo enseña las últimas), salvo las de antes de vaciar
 * «Ya sonaron» (FR-048).
 */
export default function ExportarLista({ sala, sonando, cola, estilos, verNombres, historialVaciadoEl = null }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [parte, setParte] = useState<ParteLista>("todo");
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");

  const boton = useRef<HTMLButtonElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const yaAbierta = useRef(false);

  // Al abrir, el foco pasa a la ventana; al cerrar, vuelve a «Exportar».
  useEffect(() => {
    if (abierto) titulo.current?.focus();
    else if (yaAbierta.current) boton.current?.focus();
    yaAbierta.current = abierto;
  }, [abierto]);

  // Escape cierra la ventana (si no está exportando).
  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !trabajando) setAbierto(false);
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [abierto, trabajando]);

  const nombreEstilo = (id: string | null) => estilos?.find((e) => e.id === id)?.nombre ?? null;
  const deCola = (c: CancionCola, lista: "sonando" | "cola"): CancionExportada => ({
    lista,
    youtubeId: c.youtubeId,
    titulo: c.titulo,
    canal: c.canal,
    duracionS: c.duracionS,
    estilo: nombreEstilo(c.estiloId),
    puestaPor: c.aliasAnadidaPor,
    fecha: c.anadidaEl,
  });

  async function leerSonadas(): Promise<CancionExportada[]> {
    if (!supabase) return [];
    let consulta = supabase
      .from("queue_items")
      .select("youtube_id, title, channel, duration_s, style_id, played_at, participants(alias)")
      .eq("room_id", sala.id)
      .eq("status", "played");
    if (historialVaciadoEl) consulta = consulta.gt("played_at", historialVaciadoEl);
    const { data, error } = await consulta.order("played_at", { ascending: false }).limit(1000);
    if (error) throw error;
    return (data ?? []).map((f) => ({
      lista: "sonada",
      youtubeId: f.youtube_id,
      titulo: f.title,
      canal: f.channel,
      duracionS: f.duration_s,
      estilo: nombreEstilo(f.style_id),
      puestaPor: (f.participants as unknown as { alias: string } | null)?.alias ?? null,
      fecha: f.played_at,
    }));
  }

  async function exportar(formato: "csv" | "json") {
    setTrabajando(true);
    setAviso("");
    try {
      const todas = cancionesDeParte(parte, {
        sonando: sonando ? deCola(sonando, "sonando") : null,
        cola: cola.map((c) => deCola(c, "cola")),
        sonadas: parte === "cola" ? [] : await leerSonadas(),
      });
      const canciones = verNombres ? todas : sinNombres(todas);
      if (canciones.length === 0) {
        setAviso("No hay canciones que exportar.");
        return;
      }
      const ahora = new Date();
      if (formato === "csv") descargar(aCsv(canciones), nombreArchivo(sala.codigo, ahora, "csv"), "text/csv;charset=utf-8");
      else
        descargar(
          aJson({ codigo: sala.codigo, nombre: sala.nombre }, canciones, ahora),
          nombreArchivo(sala.codigo, ahora, "json"),
          "application/json",
        );
      // Hecho: se cierra la ventana y el aviso queda un momento junto a «Exportar».
      setAbierto(false);
      setAviso(`Exportadas ${canciones.length} ${canciones.length === 1 ? "canción" : "canciones"}.`);
      setTimeout(() => setAviso(""), 4000);
    } catch {
      setAviso("No hay conexión: no se ha podido exportar.");
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={() => {
          setAbierto(!abierto);
          setAviso("");
        }}
        ref={boton}
        aria-expanded={abierto}
        aria-haspopup="dialog"
        className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold text-suave hover:text-texto focus-visible:text-texto"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" />
        </svg>
        Exportar
      </button>
      {!abierto && aviso && (
        <p role="status" className="text-[13px] text-suave">
          {aviso}
        </p>
      )}
      {abierto && (
        // Ventana centrada por encima de todo, como «Invitar»: la fila de «Vaciar» y «Exportar» no se mueve.
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-exportar"
          className={`fixed inset-0 ${CAPA_VENTANA} flex items-center justify-center overflow-y-auto bg-black/60 p-4`}
          onClick={() => !trabajando && setAbierto(false)}
        >
        <div className="flex w-full max-w-sm flex-col gap-3 rounded-[24px] bg-superficie p-5" onClick={(e) => e.stopPropagation()}>
          <h2 id="titulo-exportar" ref={titulo} tabIndex={-1} className="font-display text-xl font-bold outline-none">
            Exportar la lista
          </h2>
          <div role="radiogroup" aria-label="Qué exportar" className="flex flex-col gap-1">
            {PARTES.map((p) => (
              <label key={p.valor} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                <input type="radio" name="parte-exportar" checked={parte === p.valor} onChange={() => setParte(p.valor)} className="size-4 accent-acento" />
                {p.texto}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={trabajando}
              onClick={() => exportar("csv")}
              className="min-h-11 flex-1 rounded-xl bg-acento px-3 text-sm font-semibold text-acento-tinta disabled:opacity-60"
            >
              Excel (.csv)
            </button>
            <button
              type="button"
              disabled={trabajando}
              onClick={() => exportar("json")}
              className="min-h-11 flex-1 rounded-xl border border-acento px-3 text-sm font-semibold text-acento disabled:opacity-60"
            >
              Copia para otra sala
            </button>
          </div>
          {aviso && (
            <p role="status" className="text-[13px] text-suave">
              {aviso}
            </p>
          )}
          <button
            type="button"
            disabled={trabajando}
            onClick={() => setAbierto(false)}
            className="min-h-11 rounded-xl border border-borde px-3 text-sm font-semibold text-suave hover:text-texto disabled:opacity-60"
          >
            Cancelar
          </button>
        </div>
        </div>
      )}
    </div>
  );
}
