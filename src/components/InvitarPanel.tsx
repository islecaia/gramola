"use client";

import { useEffect, useState } from "react";
import { claseBotonPrincipal, claseBotonSecundario } from "./estilos";
import { enlaceDeSala } from "@/lib/entrada";

/** FR-039: pide el pase de la sala (o uno nuevo con `cambiar`). Solo lo da a anfitrión y admins. */
async function pedirPase(codigo: string, token: string, cambiar: boolean): Promise<{ pase: string } | { error: string }> {
  try {
    const res = await fetch(`/api/salas/${codigo}/pase`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambiar ? { token, cambiar: true } : { token }),
    });
    const datos = await res.json().catch(() => ({}));
    if (res.ok && typeof datos.pase === "string") return { pase: datos.pase };
    return { error: datos.error ?? "No se pudo preparar el pase." };
  } catch {
    return { error: "No hay conexión: no se pudo preparar el pase." };
  }
}

/**
 * HU2 escenario 4 y FR-014: QR, copiar enlace y compartir nativo.
 * FR-039: con la entrada bloqueada, anfitrión y admins comparten el enlace con pase; un invitado no ve ninguno.
 */
export default function InvitarPanel({
  codigo,
  nombre,
  token,
  entradaBloqueada,
  puedeVerPase,
  onCerrar,
}: {
  codigo: string;
  nombre: string;
  token: string;
  entradaBloqueada: boolean;
  puedeVerPase: boolean;
  onCerrar: () => void;
}) {
  const [pase, setPase] = useState<string | null>(null);
  const [avisoPase, setAvisoPase] = useState("");
  const [cambiando, setCambiando] = useState(false);
  // El QR guarda para qué enlace se hizo: al cambiar el pase no se enseña ni un momento el anterior.
  const [qrHecho, setQrHecho] = useState({ para: "", src: "" });
  const [copiado, setCopiado] = useState(false);
  const puedeCompartir = typeof navigator !== "undefined" && "share" in navigator;
  const conPase = entradaBloqueada && puedeVerPase;
  // Con la entrada bloqueada, el enlace normal no deja entrar: solo se enseña el que lleva el pase.
  const enlace = !entradaBloqueada ? enlaceDeSala(window.location.origin, codigo) : conPase && pase ? enlaceDeSala(window.location.origin, codigo, pase) : "";

  function aplicar(r: { pase: string } | { error: string }) {
    if ("pase" in r) {
      setPase(r.pase);
      setAvisoPase("");
    } else setAvisoPase(r.error);
  }

  useEffect(() => {
    if (!conPase) return;
    let vigente = true;
    pedirPase(codigo, token, false).then((r) => vigente && aplicar(r));
    return () => {
      vigente = false;
    };
  }, [conPase, codigo, token]);

  async function cambiarPase() {
    setCambiando(true);
    setAvisoPase("");
    aplicar(await pedirPase(codigo, token, true));
    setCambiando(false);
  }

  useEffect(() => {
    if (!enlace) return;
    // La librería del QR se descarga solo al abrir «Invitar» (no hace falta para entrar en la sala).
    import("qrcode").then(({ default: QRCode }) =>
      QRCode.toDataURL(enlace, { margin: 1, width: 480, color: { dark: "#0E0D12", light: "#FFFFFF" } }).then((src) =>
        setQrHecho({ para: enlace, src }),
      ),
    );
  }, [enlace]);
  const qr = enlace && qrHecho.para === enlace ? qrHecho.src : "";

  async function copiar() {
    await navigator.clipboard.writeText(enlace);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  async function compartir() {
    try {
      await navigator.share({ title: nombre, text: `Pon tu música en «${nombre}» con Gramola`, url: enlace });
    } catch {
      // El usuario canceló el menú de compartir: no hay nada que hacer.
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Invitar a la sala" className="fixed inset-0 z-10 flex items-end justify-center bg-black/60 sm:items-center" onClick={onCerrar}>
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-t-[24px] bg-superficie p-6 sm:rounded-[24px]" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-xl font-bold">Invita a la fiesta</h2>
        {entradaBloqueada && !puedeVerPase ? (
          <p className="rounded-xl bg-fondo px-4 py-3 text-center text-sm text-suave">La entrada está bloqueada. Pide un pase al anfitrión.</p>
        ) : (
          <>
            {conPase && (
              <p className="text-center text-sm text-suave">
                La entrada está bloqueada: este enlace lleva el pase y deja entrar. Compártelo solo con quien quieras.
              </p>
            )}
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`QR para entrar en la sala ${codigo}`} className="size-56 rounded-2xl" />
            ) : (
              <div className="size-56 rounded-2xl bg-borde" />
            )}
            {/* Con la entrada bloqueada, el código solo no deja entrar: no se enseña. */}
            {!entradaBloqueada && (
              <p className="text-sm text-suave">
                Código <span className="font-display font-bold tracking-[3px] text-texto">{codigo}</span>
              </p>
            )}
            <p className="w-full truncate rounded-xl bg-fondo px-3.5 py-3 text-center text-sm text-suave">{enlace || "Preparando el pase…"}</p>
            {avisoPase && <p role="alert" className="text-sm text-acento">{avisoPase}</p>}
          </>
        )}
        <div className="flex w-full flex-col gap-2.5">
          {enlace && puedeCompartir && (
            <button type="button" onClick={compartir} className={claseBotonPrincipal}>
              Compartir enlace
            </button>
          )}
          {enlace && (
            <button type="button" onClick={copiar} className={`h-12 ${claseBotonSecundario}`}>
              {copiado ? "¡Copiado!" : "Copiar enlace"}
            </button>
          )}
          {conPase && (
            <button type="button" onClick={cambiarPase} disabled={cambiando} className="min-h-11 text-base font-semibold text-acento disabled:opacity-60">
              {cambiando ? "Cambiando…" : "Cambiar pase"}
            </button>
          )}
          <button type="button" onClick={onCerrar} className="min-h-11 text-base text-suave">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
