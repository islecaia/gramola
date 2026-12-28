"use client";

import { useState } from "react";
import { textoConfirmarMezcla } from "@/lib/mezclar";

interface Props {
  codigo: string;
  token: string;
  /** Canciones que esperan (para la confirmación). */
  n: number;
  repartirActivo: boolean;
  onSesionCaducada: () => void;
}

/**
 * FR-049: «🔀 Mezclar», con confirmación. Quien lo muestra decide si se ve (puede(rol, "mezclarCola") y 2 o más
 * canciones); el servidor lo vuelve a comprobar. El orden nuevo llega por Realtime.
 */
export default function BotonMezclar({ codigo, token, n, repartirActivo, onSesionCaducada }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function mezclar() {
    setTrabajando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${codigo}/cola/mezclar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) return onSesionCaducada();
      if (!res.ok) setAviso(datos.error ?? "No se pudo mezclar.");
      else setConfirmando(false);
    } catch {
      setAviso("No hay conexión: la cola no se ha mezclado.");
    } finally {
      setTrabajando(false);
    }
  }

  // La confirmación se abre debajo del botón, por encima de la lista, para no descolocar la cabecera.
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setAviso("");
          setConfirmando(true);
        }}
        aria-expanded={confirmando}
        aria-label="Mezclar la cola"
        className="min-h-11 rounded-lg px-3 text-[13px] font-medium text-suave hover:text-texto"
      >
        🔀 Mezclar
      </button>
      {confirmando && (
        <div
          role="alertdialog"
          aria-label="Mezclar la cola"
          className="absolute right-0 top-full z-20 mt-1 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border border-acento/50 bg-superficie p-3 shadow-lg"
        >
          <p className="text-sm font-medium text-texto">{textoConfirmarMezcla(n, repartirActivo)}</p>
          <p className="text-[13px] text-tenue">Las que colocaste arrastrando se quedan en su sitio.</p>
          {aviso && <p className="text-sm text-acento">{aviso}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={mezclar}
              disabled={trabajando}
              className="min-h-11 rounded-xl bg-acento px-4 text-sm font-semibold text-acento-tinta disabled:opacity-60"
            >
              {trabajando ? "Mezclando…" : "Sí, mezclar"}
            </button>
            <button type="button" onClick={() => setConfirmando(false)} disabled={trabajando} className="min-h-11 px-3 text-sm font-medium text-suave">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
