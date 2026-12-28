"use client";

import { useState } from "react";
import BotonVaciar from "./BotonVaciar";
import Miniatura from "./Miniatura";
import { calcularBloqueos, etiquetaBloqueo } from "@/lib/bloqueo";
import { textoAutor, veNombres } from "@/lib/nombres-ocultos";
import { puede } from "@/lib/permisos";
import { useAhora } from "@/lib/useAhora";
import type { AjustesSala, CancionCola, CancionSonada, Participante } from "@/lib/tipos";

interface Props {
  codigo: string;
  token: string;
  yo: Participante;
  historial: CancionSonada[];
  /** Lo que suena y lo que espera: una canción que ya está no se vuelve a poner. */
  sonando: CancionCola | null;
  enCola: CancionCola[];
  ajustes: AjustesSala | null;
  onSesionCaducada: () => void;
}

/**
 * FR-030: lista plegable de lo que ya sonó (y lo que se saltó), de lo más reciente a lo más antiguo.
 * FR-033: cada canción tiene «Otra vez» para volver a ponerla al final de la cola, con las reglas de siempre.
 * Si aún está bloqueada tras sonar, el botón se apaga con el motivo; anfitrión y admins pueden «Ponerla igualmente».
 */
export default function YaSonaron({ codigo, token, yo, historial, sonando, enCola, ajustes, onSesionCaducada }: Props) {
  const ahora = useAhora(30_000);
  const [poniendo, setPoniendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  // FR-031: rechazada por un estilo no admitido; anfitrión y admins pueden añadirla igualmente.
  const [rechazada, setRechazada] = useState<{ cancion: CancionSonada; texto: string } | null>(null);

  if (historial.length === 0) return null;

  const bloqueos = ajustes
    ? calcularBloqueos(
        { cooldown_mode: ajustes.modoBloqueo, cooldown_minutes: ajustes.minutosBloqueo },
        historial.filter((c) => !c.saltada).map((c) => ({ youtubeId: c.youtubeId, cuando: c.cuando })),
        ahora,
      )
    : new Map();
  const puedeSaltar = puede(yo.rol, "saltarBloqueo");
  // FR-037: con «Nombres ocultos», un invitado solo ve «Tú» en las suyas.
  const verNombres = veNombres(yo.rol, ajustes?.nombresOcultos ?? false);

  async function otraVez(c: CancionSonada, admitir = false) {
    setPoniendo(c.id);
    setAviso(null);
    setRechazada(null);
    try {
      const res = await fetch(`/api/salas/${codigo}/cola`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, youtubeId: c.youtubeId, saltarBloqueo: puedeSaltar, admitir }),
      });
      const datos = await res.json();
      if (res.ok) setAviso({ ok: true, texto: `«${datos.titulo}» añadida otra vez` });
      else if (datos.tokenInvalido) onSesionCaducada();
      else if (datos.estiloNoAdmitido && datos.puedeAdmitir) setRechazada({ cancion: c, texto: datos.error });
      else setAviso({ ok: false, texto: datos.error ?? "No se pudo añadir." });
    } catch {
      setAviso({ ok: false, texto: "No hay conexión: la canción no se ha añadido." });
    } finally {
      setPoniendo(null);
    }
  }

  return (
    <details className="group rounded-[20px] border border-borde">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-lg font-bold">Ya sonaron</span>
        <span className="flex items-center gap-2 text-[13px] text-tenue">
          {historial.length} {historial.length === 1 ? "canción" : "canciones"}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="transition-transform group-open:rotate-180" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      {/* FR-048: anfitrión y admins vacían la lista; las canciones siguen bloqueadas tras sonar. */}
      {puede(yo.rol, "vaciarListas") && historial.length > 0 && (
        <div className="flex justify-end px-3">
          <BotonVaciar
            codigo={codigo}
            token={token}
            peticion={{ lista: "historial" }}
            n={historial.length}
            etiqueta="Vaciar «Ya sonaron»"
            onSesionCaducada={onSesionCaducada}
          />
        </div>
      )}
      {aviso && (
        <p role="status" className={`px-5 pb-2 text-sm font-medium ${aviso.ok ? "text-[#5FD39A]" : "text-acento"}`}>
          {aviso.texto}
        </p>
      )}
      {rechazada && (
        <div role="alert" className="mx-5 mb-2 flex flex-col gap-2 rounded-xl border border-acento/50 p-3">
          <p className="text-sm font-medium text-acento">{rechazada.texto}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={poniendo !== null}
              onClick={() => otraVez(rechazada.cancion, true)}
              className="min-h-11 rounded-xl bg-acento px-4 text-sm font-semibold text-acento-tinta disabled:opacity-60"
            >
              Añadirla igualmente
            </button>
            <button type="button" onClick={() => setRechazada(null)} className="min-h-11 px-3 text-sm font-medium text-suave">
              Dejarlo
            </button>
          </div>
        </div>
      )}
      <ol className="flex flex-col px-5 pb-3">
        {historial.map((c) => {
          const yaEsta =
            sonando?.youtubeId === c.youtubeId ? "Está sonando" : enCola.some((e) => e.youtubeId === c.youtubeId) ? "Ya está en la cola" : null;
          const bloqueo = bloqueos.get(c.youtubeId);
          return (
            <li key={c.id} className="flex items-center gap-3 border-t border-borde/60 py-2.5">
              <Miniatura cancion={c} />
              <div className="min-w-0 flex-1">
                <p className={`truncate font-medium ${c.saltada ? "text-suave" : ""}`}>{c.titulo}</p>
                <p className="truncate text-[13px] text-tenue">
                  {[
                    textoAutor(c.anadidaPor, c.aliasAnadidaPor, { yoId: yo.id, veNombres: verNombres }),
                    new Date(c.cuando).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  {c.saltada && " · saltada"}
                </p>
                {!yaEsta && bloqueo && <p className="truncate text-[12px] text-tenue">{etiquetaBloqueo(bloqueo)}</p>}
              </div>
              {yaEsta ? (
                <span className="shrink-0 text-right text-[12px] text-tenue">{yaEsta}</span>
              ) : (
                <button
                  type="button"
                  disabled={poniendo !== null || (Boolean(bloqueo) && !puedeSaltar)}
                  onClick={() => otraVez(c)}
                  aria-label={`${bloqueo && puedeSaltar ? "Ponerla igualmente" : "Otra vez"}: ${c.titulo}`}
                  className="min-h-11 shrink-0 rounded-xl border border-acento px-3 text-sm font-semibold text-acento disabled:border-borde disabled:text-tenue"
                >
                  {poniendo === c.id ? "Añadiendo…" : bloqueo && puedeSaltar ? "Ponerla igualmente" : "Otra vez"}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}
