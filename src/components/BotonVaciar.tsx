"use client";

import { useState } from "react";
import { textoConfirmarVaciado, type PeticionVaciar } from "@/lib/vaciar";

interface Props {
  codigo: string;
  token: string;
  peticion: PeticionVaciar;
  /** Cuántas canciones se van a quitar u ocultar (para la confirmación). */
  n: number;
  nombreEstilo?: string | null;
  /** Para lectores de pantalla: qué se vacía («Vaciar la cola», «Vaciar Rock»…). */
  etiqueta: string;
  onSesionCaducada: () => void;
}

/**
 * FR-048: «Vaciar», con confirmación. Quien lo muestra decide si se ve (puede(rol, "vaciarListas"));
 * el servidor lo vuelve a comprobar. Lo nuevo llega por Realtime.
 */
export default function BotonVaciar({ codigo, token, peticion, n, nombreEstilo, etiqueta, onSesionCaducada }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function vaciar() {
    setTrabajando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${codigo}/cola`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...peticion }),
      });
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) return onSesionCaducada();
      if (!res.ok) setAviso(datos.error ?? "No se pudo vaciar.");
      else setConfirmando(false);
    } catch {
      setAviso("No hay conexión: no se ha vaciado nada.");
    } finally {
      setTrabajando(false);
    }
  }

  // La confirmación se abre debajo del botón, por encima de la lista, para no descolocar la cabecera.
  return (
    <div className="relative shrink-0 normal-case tracking-normal">
      <button
        type="button"
        onClick={() => {
          setAviso("");
          setConfirmando(true);
        }}
        aria-label={etiqueta}
        aria-expanded={confirmando}
        className="min-h-11 rounded-lg px-3 text-[13px] font-medium text-suave hover:text-texto"
      >
        Vaciar
      </button>
      {confirmando && (
    <div
      role="alertdialog"
      aria-label={etiqueta}
      className="absolute right-0 top-full z-20 mt-1 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border border-acento/50 bg-superficie p-3 shadow-lg"
    >
      <p className="text-sm font-medium text-texto">{textoConfirmarVaciado(peticion, n, nombreEstilo)}</p>
      {aviso && <p className="text-sm text-acento">{aviso}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={vaciar}
          disabled={trabajando}
          className="min-h-11 rounded-xl bg-acento px-4 text-sm font-semibold text-acento-tinta disabled:opacity-60"
        >
          {trabajando ? "Vaciando…" : "Sí, vaciar"}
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
