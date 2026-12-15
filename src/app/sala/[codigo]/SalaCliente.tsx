"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import BuscarSeccion from "@/components/BuscarSeccion";
import InvitarPanel from "@/components/InvitarPanel";
import PanelReproductor from "@/components/PanelReproductor";
import { claseBotonPrincipal, claseInput } from "@/components/estilos";
import { formatoDuracion, formatoMinutos } from "@/lib/formato";
import { borrarSesion, guardarSesion, leerAliasRecordado, leerSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { useAhora } from "@/lib/useAhora";
import { useCola } from "@/lib/useCola";
import { useEstadoReproductor } from "@/lib/useEstadoReproductor";
import { NOMBRE_ROL, type CancionCola, type Participante, type RespuestaEntrada, type SalaPublica } from "@/lib/tipos";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "no-existe" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "pedir-alias"; sala: SalaPublica; aviso?: string }
  | { tipo: "dentro"; sala: SalaPublica; yo: Participante; token: string };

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
        setEstado({ tipo: "dentro", sala: r.sala, yo: r.participante, token: r.token });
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
  return (
    <VistaSala
      sala={estado.sala}
      yo={estado.yo}
      token={estado.token}
      onSesionCaducada={() => {
        borrarSesion(codigo);
        window.location.reload();
      }}
    />
  );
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

function VistaSala({ sala, yo, token, onSesionCaducada }: { sala: SalaPublica; yo: Participante; token: string; onSesionCaducada: () => void }) {
  const [invitando, setInvitando] = useState(false);
  const [aviso, setAviso] = useState("");
  const participantes = useNumeroParticipantes(sala.id);
  const { cargando, sonando, enCola, saltada, desconectado, recargar } = useCola(sala.id);
  const { estado: estadoReproductor, alias: aliasReproductor, recargar: recargarReproductor } = useEstadoReproductor(sala.id);
  const puedeReproducir = yo.rol !== "guest" && supabase !== null;
  const alCambiarReproductor = useCallback(() => {
    recargar();
    recargarReproductor();
  }, [recargar, recargarReproductor]);
  const puedeQuitarTodas = yo.rol !== "guest";

  async function quitar(cancion: CancionCola) {
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/cola/${cancion.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo quitar la canción.");
    } catch {
      setAviso("No hay conexión: la canción sigue en la cola.");
    }
  }

  const totalS = enCola.reduce((suma, c) => suma + c.duracionS, 0);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pb-10 pt-10">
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

      {desconectado && (
        <p role="status" className="rounded-xl border border-borde px-4 py-2.5 text-sm text-suave">
          Reconectando…
        </p>
      )}

      {puedeReproducir && (
        <PanelReproductor
          codigo={sala.codigo}
          token={token}
          yo={yo}
          estado={estadoReproductor}
          aliasReproductor={aliasReproductor}
          sonando={sonando}
          hayCola={enCola.length > 0}
          onCambio={alCambiarReproductor}
          onSesionCaducada={onSesionCaducada}
        />
      )}

      <SonandoAhora sonando={sonando} yo={yo} hayCola={enCola.length > 0} />

      <BuscarSeccion codigo={sala.codigo} token={token} sonando={sonando} enCola={enCola} onSesionCaducada={onSesionCaducada} />

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-bold">A continuación</h2>
          {enCola.length > 0 && (
            <span className="text-[13px] text-tenue">
              {enCola.length} {enCola.length === 1 ? "canción" : "canciones"}
              {totalS > 0 && ` · ${formatoMinutos(totalS)}`}
            </span>
          )}
        </div>
        {aviso && <p role="alert" className="text-sm text-acento">{aviso}</p>}
        {saltada && (
          <p role="status" className="rounded-xl border border-borde px-3.5 py-2.5 text-sm text-suave">
            Se saltó «<span className="text-texto">{saltada.titulo}</span>» porque no se puede reproducir.
          </p>
        )}
        {!supabase ? (
          <p className="text-sm text-tenue">La cola en directo aún no está configurada.</p>
        ) : cargando ? (
          <p className="text-sm text-tenue">Cargando la cola…</p>
        ) : enCola.length === 0 ? (
          <p className="text-sm text-tenue">La cola está vacía. ¡Añade la primera canción!</p>
        ) : (
          <ol className="flex flex-col">
            {enCola.map((cancion, i) => {
              const esMia = cancion.anadidaPor === yo.id;
              return (
                <li key={cancion.id} className="flex items-center gap-3 border-b border-borde/60 py-2.5">
                  <span className="w-5 shrink-0 text-center text-sm text-tenue">{i + 1}</span>
                  <Miniatura cancion={cancion} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{cancion.titulo}</p>
                    <p className="truncate text-[13px] text-tenue">
                      {esMia ? "Tú" : (cancion.aliasAnadidaPor ?? "Alguien")}
                      {cancion.duracionS > 0 && ` · ${formatoDuracion(cancion.duracionS)}`}
                    </p>
                  </div>
                  {(esMia || puedeQuitarTodas) && (
                    <button
                      type="button"
                      onClick={() => quitar(cancion)}
                      aria-label={`Quitar ${cancion.titulo} de la cola`}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-suave"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {invitando && <InvitarPanel codigo={sala.codigo} nombre={sala.nombre} onCerrar={() => setInvitando(false)} />}
    </main>
  );
}

/** «Sonando ahora» para todos, con quién la puso y la barra de progreso (HU4). */
function SonandoAhora({ sonando, yo, hayCola }: { sonando: CancionCola | null; yo: Participante; hayCola: boolean }) {
  const ahora = useAhora(1000);
  const transcurrido =
    sonando?.inicio && sonando.duracionS > 0
      ? Math.min(sonando.duracionS, Math.max(0, Math.floor((ahora - new Date(sonando.inicio).getTime()) / 1000)))
      : null;

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-5">
      <span className="text-[13px] font-semibold uppercase tracking-wider text-acento">Sonando ahora</span>
      {sonando ? (
        <>
          <div className="flex items-center gap-3.5">
            <Miniatura cancion={sonando} grande />
            <div className="min-w-0">
              <p className="line-clamp-2 font-display text-lg font-bold leading-snug">{sonando.titulo}</p>
              <p className="truncate text-sm text-suave">
                {sonando.canal}
                {sonando.aliasAnadidaPor && ` · la puso ${sonando.anadidaPor === yo.id ? "tú" : sonando.aliasAnadidaPor}`}
              </p>
            </div>
          </div>
          {transcurrido !== null && (
            <div className="flex flex-col gap-1.5">
              <div
                role="progressbar"
                aria-label="Progreso de la canción"
                aria-valuemin={0}
                aria-valuemax={sonando.duracionS}
                aria-valuenow={transcurrido}
                className="h-1 overflow-hidden rounded-full bg-borde"
              >
                <div className="h-full rounded-full bg-acento" style={{ width: `${(transcurrido / sonando.duracionS) * 100}%` }} />
              </div>
              <div className="flex justify-between text-xs text-tenue">
                <span>{formatoDuracion(transcurrido)}</span>
                <span>{formatoDuracion(sonando.duracionS)}</span>
              </div>
            </div>
          )}
        </>
      ) : hayCola ? (
        <p className="text-suave">Esperando a que el reproductor empiece la siguiente…</p>
      ) : (
        <p className="text-suave">Añade una canción y empezará a sonar.</p>
      )}
    </section>
  );
}

function Miniatura({ cancion, grande = false }: { cancion: CancionCola; grande?: boolean }) {
  return (
    <div className={`shrink-0 overflow-hidden rounded-lg bg-borde ${grande ? "h-[54px] w-24" : "h-9 w-16"}`}>
      {cancion.miniatura && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cancion.miniatura} alt="" loading="lazy" className="size-full object-cover" />
      )}
    </div>
  );
}
