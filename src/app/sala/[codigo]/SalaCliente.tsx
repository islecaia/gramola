"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import InvitarPanel from "@/components/InvitarPanel";
import { claseBotonPrincipal, claseInput } from "@/components/estilos";
import { borrarSesion, guardarSesion, leerAliasRecordado, leerSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { NOMBRE_ROL, type Participante, type RespuestaEntrada, type SalaPublica } from "@/lib/tipos";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "no-existe" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "pedir-alias"; sala: SalaPublica; aviso?: string }
  | { tipo: "dentro"; sala: SalaPublica; yo: Participante };

async function pedirEntrada(codigo: string, cuerpo: { token?: string; alias?: string }) {
  const res = await fetch(`/api/salas/${codigo}/unirse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return { res, datos: await res.json() };
}

export default function SalaCliente({ codigo }: { codigo: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });

  const entrar = useCallback(
    async (cuerpo: { token?: string; alias?: string }, sala?: SalaPublica) => {
      const { res, datos } = await pedirEntrada(codigo, cuerpo);
      if (res.ok) {
        const r = datos as RespuestaEntrada;
        guardarSesion(codigo, { token: r.token, participante: r.participante });
        setEstado({ tipo: "dentro", sala: r.sala, yo: r.participante });
      } else if (res.status === 404) {
        borrarSesion(codigo);
        setEstado({ tipo: "no-existe" });
      } else if (datos.tokenInvalido) {
        borrarSesion(codigo);
        const info = await fetch(`/api/salas/${codigo}`).then((r) => r.json());
        setEstado({ tipo: "pedir-alias", sala: info.sala, aviso: datos.error });
      } else if (sala) {
        setEstado({ tipo: "pedir-alias", sala, aviso: datos.error });
      } else {
        setEstado({ tipo: "error", mensaje: datos.error ?? "Algo ha fallado." });
      }
    },
    [codigo],
  );

  useEffect(() => {
    (async () => {
      try {
        const sesion = leerSesion(codigo);
        if (sesion) return await entrar({ token: sesion.token });
        const res = await fetch(`/api/salas/${codigo}`);
        const datos = await res.json();
        if (res.status === 404) setEstado({ tipo: "no-existe" });
        else if (!res.ok) setEstado({ tipo: "error", mensaje: datos.error });
        else setEstado({ tipo: "pedir-alias", sala: datos.sala });
      } catch {
        setEstado({ tipo: "error", mensaje: "No hay conexión. Comprueba tu internet y recarga." });
      }
    })();
  }, [codigo, entrar]);

  if (estado.tipo === "cargando") return <Centrado><p className="text-suave">Entrando en la sala…</p></Centrado>;
  if (estado.tipo === "no-existe") return <SalaNoExiste />;
  if (estado.tipo === "error") return <Centrado><p className="text-acento">{estado.mensaje}</p></Centrado>;
  if (estado.tipo === "pedir-alias")
    return <PedirAlias sala={estado.sala} aviso={estado.aviso} onEnviar={(alias) => entrar({ alias }, estado.sala)} />;
  return <VistaSala sala={estado.sala} yo={estado.yo} />;
}

function Centrado({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 text-center">{children}</main>;
}

function SalaNoExiste() {
  return (
    <Centrado>
      <h1 className="font-display text-2xl font-bold">Esta sala no existe o ha terminado</h1>
      <p className="text-suave">Revisa el código o crea tu propia sala.</p>
      <Link href="/" className={`${claseBotonPrincipal} flex w-full items-center justify-center`}>
        Crear una sala
      </Link>
    </Centrado>
  );
}

function PedirAlias({ sala, aviso, onEnviar }: { sala: SalaPublica; aviso?: string; onEnviar: (alias: string) => Promise<void> }) {
  // Este componente solo se pinta en el navegador, así que puede leer localStorage al iniciar.
  const [alias, setAlias] = useState(leerAliasRecordado);
  const [enviando, setEnviando] = useState(false);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6">
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-semibold uppercase tracking-wider text-acento">Te han invitado a</span>
        <h1 className="font-display text-[30px] font-bold leading-tight tracking-tight">{sala.nombre}</h1>
      </div>
      <form
        className="flex flex-col gap-3.5 rounded-[20px] bg-superficie p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setEnviando(true);
          await onEnviar(alias);
          setEnviando(false);
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm text-texto/85">
          Tu alias
          <input type="text" required maxLength={27} value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Cómo te verán los demás" className={claseInput} />
        </label>
        {aviso && <p role="alert" className="text-sm text-acento">{aviso}</p>}
        <button type="submit" disabled={enviando} className={claseBotonPrincipal}>
          {enviando ? "Entrando…" : "Entrar en la sala"}
        </button>
      </form>
      <p className="text-center text-[13px] text-tenue">Sin registro: solo un alias.</p>
    </main>
  );
}

/** Número de participantes en directo (Supabase Realtime). Null si aún no hay claves públicas. */
function useNumeroParticipantes(salaId: string) {
  const [numero, setNumero] = useState<number | null>(null);
  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const contar = async () => {
      const { count } = await db.from("participants").select("id", { count: "exact", head: true }).eq("room_id", salaId);
      setNumero(count ?? null);
    };
    contar();
    const canal = db
      .channel(`participantes-${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "participants", filter: `room_id=eq.${salaId}` }, contar)
      .subscribe();
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId]);
  return numero;
}

function VistaSala({ sala, yo }: { sala: SalaPublica; yo: Participante }) {
  const [invitando, setInvitando] = useState(false);
  const participantes = useNumeroParticipantes(sala.id);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pb-6 pt-10">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-[26px] font-bold tracking-tight">{sala.nombre}</h1>
          <p className="text-sm text-suave">
            Código <span className="font-display font-bold tracking-[2px] text-texto">{sala.codigo}</span>
            {participantes !== null && ` · ${participantes} en la sala`}
          </p>
          <p className="mt-1 text-[13px] text-tenue">
            Eres <span className="text-texto">{yo.alias}</span> · {NOMBRE_ROL[yo.rol]}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setInvitando(true)}
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-borde px-4 text-base font-medium"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
          </svg>
          Invitar
        </button>
      </header>

      <section className="flex flex-col gap-2 rounded-[20px] bg-superficie p-5">
        <span className="text-[13px] font-semibold uppercase tracking-wider text-acento">Sonando ahora</span>
        <p className="text-suave">Todavía no suena nada.</p>
      </section>

      <section className="flex flex-1 flex-col gap-3">
        <h2 className="font-display text-lg font-bold">A continuación</h2>
        {/* La cola y el buscador llegan en la tarea 3 del plan. */}
        <p className="text-sm text-tenue">La cola está vacía. Muy pronto podrás buscar y añadir canciones.</p>
      </section>

      {invitando && <InvitarPanel codigo={sala.codigo} nombre={sala.nombre} onCerrar={() => setInvitando(false)} />}
    </main>
  );
}
