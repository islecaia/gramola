"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { claseBotonSecundario, claseInput } from "./estilos";

export default function UnirseForm() {
  const router = useRouter();
  const [codigo, setCodigo] = useState("");
  const [aviso, setAviso] = useState("");

  function entrar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const limpio = codigo.trim().toUpperCase();
    if (!/^[A-Z]{6}$/.test(limpio)) {
      setAviso("El código tiene 6 letras.");
      return;
    }
    router.push(`/sala/${limpio}`);
  }

  return (
    <form onSubmit={entrar} className="flex flex-col gap-3.5 rounded-[20px] bg-superficie p-5">
      <span className="text-[13px] font-semibold uppercase tracking-wider text-suave">Me han invitado</span>
      <div className="flex items-end gap-2.5">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm text-texto/85">
          Código de sala
          <input
            type="text"
            name="codigo"
            placeholder="FIESTA"
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase());
              setAviso("");
            }}
            className={`${claseInput} w-full min-w-0 font-display uppercase tracking-[3px]`}
          />
        </label>
        <button type="submit" className={`h-12 shrink-0 ${claseBotonSecundario}`}>
          Entrar
        </button>
      </div>
      {aviso ? (
        <p role="alert" className="text-sm text-acento">{aviso}</p>
      ) : (
        <span className="text-[13px] text-tenue">O escanea el QR de la pantalla de la fiesta.</span>
      )}
    </form>
  );
}
