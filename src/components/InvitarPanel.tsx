"use client";

import { useEffect, useState } from "react";
import { claseBotonPrincipal, claseBotonSecundario } from "./estilos";

/** HU2 escenario 4 y FR-014: QR, copiar enlace y compartir nativo. */
export default function InvitarPanel({ codigo, nombre, onCerrar }: { codigo: string; nombre: string; onCerrar: () => void }) {
  const [enlace] = useState(() => `${window.location.origin}/sala/${codigo}`);
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const puedeCompartir = typeof navigator !== "undefined" && "share" in navigator;

  useEffect(() => {
    // La librería del QR se descarga solo al abrir «Invitar» (no hace falta para entrar en la sala).
    import("qrcode").then(({ default: QRCode }) =>
      QRCode.toDataURL(enlace, { margin: 1, width: 480, color: { dark: "#0E0D12", light: "#FFFFFF" } }).then(setQr),
    );
  }, [enlace]);

  async function copiar() {
    await navigator.clipboard.writeText(enlace);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  async function compartir() {
    try {
      await navigator.share({ title: nombre, text: `Pon tu música en «${nombre}» con GramolaIsleca`, url: enlace });
    } catch {
      // El usuario canceló el menú de compartir: no hay nada que hacer.
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Invitar a la sala" className="fixed inset-0 z-10 flex items-end justify-center bg-black/60 sm:items-center" onClick={onCerrar}>
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-t-[24px] bg-superficie p-6 sm:rounded-[24px]" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-xl font-bold">Invita a la fiesta</h2>
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`QR para entrar en la sala ${codigo}`} className="size-56 rounded-2xl" />
        ) : (
          <div className="size-56 rounded-2xl bg-borde" />
        )}
        <p className="text-sm text-suave">
          Código <span className="font-display font-bold tracking-[3px] text-texto">{codigo}</span>
        </p>
        <p className="w-full truncate rounded-xl bg-fondo px-3.5 py-3 text-center text-sm text-suave">{enlace}</p>
        <div className="flex w-full flex-col gap-2.5">
          {puedeCompartir && (
            <button type="button" onClick={compartir} className={claseBotonPrincipal}>
              Compartir enlace
            </button>
          )}
          <button type="button" onClick={copiar} className={`h-12 ${claseBotonSecundario}`}>
            {copiado ? "¡Copiado!" : "Copiar enlace"}
          </button>
          <button type="button" onClick={onCerrar} className="min-h-11 text-base text-suave">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
