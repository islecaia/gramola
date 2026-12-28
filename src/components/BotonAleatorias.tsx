"use client";

import { useState } from "react";

/**
 * FR-047: «🎲 Aleatorias». Anfitrión y admins añaden hasta 5 canciones parecidas a las de la sala, puestas por «Gramola».
 * Quien lo muestra decide si se ve (puede(rol, "anadirAleatorias")); el servidor lo vuelve a comprobar.
 */
export default function BotonAleatorias({ codigo, token, onSesionCaducada }: { codigo: string; token: string; onSesionCaducada: () => void }) {
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function anadir() {
    setTrabajando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${codigo}/aleatorias`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) return onSesionCaducada();
      if (res.ok) setAviso(`Añadidas ${datos.anadidas} ${datos.anadidas === 1 ? "canción aleatoria" : "canciones aleatorias"}.`);
      else setAviso(datos.error ?? "No se pudieron añadir aleatorias.");
    } catch {
      setAviso("No hay conexión: no se ha añadido nada.");
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={anadir}
        disabled={trabajando}
        className="min-h-11 self-start rounded-xl border border-borde px-4 text-base font-semibold disabled:opacity-60"
      >
        {trabajando ? "Buscando…" : "🎲 Aleatorias"}
      </button>
      {aviso && (
        <p role="status" className="text-sm text-suave">
          {aviso}
        </p>
      )}
    </div>
  );
}
