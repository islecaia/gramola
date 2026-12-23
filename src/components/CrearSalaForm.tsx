"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { guardarSesion, leerAliasRecordado } from "@/lib/sesion";
import type { RespuestaEntrada } from "@/lib/tipos";
import { claseBotonPrincipal, claseInput } from "./estilos";

export default function CrearSalaForm() {
  const router = useRouter();
  const campoAlias = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");

  // Rellena el alias recordado (FR-003) sin provocar un segundo renderizado.
  useEffect(() => {
    if (campoAlias.current && !campoAlias.current.value) campoAlias.current.value = leerAliasRecordado();
  }, []);

  async function crear(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setAviso("");
    const datos = new FormData(evento.currentTarget);
    try {
      const res = await fetch("/api/salas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: datos.get("nombreSala"), alias: datos.get("alias") }),
      });
      const cuerpo = await res.json();
      if (!res.ok) throw new Error(cuerpo.error);
      const { sala, token, participante } = cuerpo as RespuestaEntrada;
      guardarSesion(sala.codigo, { token, participante, sala });
      router.push(`/sala/${sala.codigo}`);
    } catch (e) {
      setAviso(e instanceof Error && e.message ? e.message : "No se pudo crear la sala.");
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={crear} className="flex flex-col gap-3.5 rounded-[20px] bg-superficie p-5">
      <span className="text-[13px] font-semibold uppercase tracking-wider text-suave">Soy el anfitrión</span>
      <label className="flex flex-col gap-1.5 text-sm text-texto/85">
        Nombre de la sala
        <input type="text" name="nombreSala" placeholder="Cumple de Laura" maxLength={60} className={claseInput} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm text-texto/85">
        Tu alias
        <input
          type="text"
          name="alias"
          placeholder="Ismael"
          required
          maxLength={30}
          ref={campoAlias}
          className={claseInput}
        />
      </label>
      {aviso && <p role="alert" className="text-sm text-acento">{aviso}</p>}
      <button type="submit" disabled={enviando} className={claseBotonPrincipal}>
        {enviando ? "Creando…" : "Crear sala"}
      </button>
    </form>
  );
}
