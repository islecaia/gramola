"use client";

import { useState } from "react";
import { claseInput } from "./estilos";

/**
 * Mi nombre (gdd/encargos/mi-nombre.md): «Eres Ana ✎». Al pulsar el lápiz se puede cambiar.
 * El servidor decide si el nombre está libre; aquí solo se enseña su aviso.
 */
export default function MiNombre({
  codigo,
  token,
  alias,
  onCambiado,
}: {
  codigo: string;
  token: string;
  alias: string;
  onCambiado: (alias: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(alias);
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState(false);

  if (!editando)
    return (
      <button
        type="button"
        onClick={() => {
          setValor(alias);
          setAviso("");
          setEditando(true);
        }}
        aria-label={`Cambiar mi nombre (${alias})`}
        className="-my-3 inline-flex min-h-11 items-center gap-1.5 text-texto"
      >
        <span className="max-w-[14rem] truncate">{alias}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-acento">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
    );

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${codigo}/nombre`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, alias: valor }),
      });
      const datos = await res.json();
      if (!res.ok) {
        setAviso(datos.error ?? "No se pudo cambiar el nombre.");
        return;
      }
      onCambiado(datos.alias);
      setEditando(false);
    } catch {
      setAviso("Sin conexión. Inténtalo de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="mt-2 flex flex-col gap-2">
      <label className="flex flex-col gap-1.5 text-[13px] text-suave">
        Tu nombre
        <input
          type="text"
          required
          autoFocus
          maxLength={27}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className={`${claseInput} ${aviso ? "border-acento" : ""}`}
        />
      </label>
      {aviso && (
        <p role="alert" className="text-[13px] text-acento">
          {aviso}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={guardando}
          className="min-h-11 flex-1 rounded-xl bg-acento px-4 text-base font-semibold text-acento-tinta disabled:opacity-60"
        >
          {guardando ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" onClick={() => setEditando(false)} className="min-h-11 flex-1 rounded-xl border border-borde px-4 text-base font-medium">
          Cancelar
        </button>
      </div>
    </form>
  );
}
