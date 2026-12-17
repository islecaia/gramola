"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import BuscarSeccion from "@/components/BuscarSeccion";
import GestionarSala from "@/components/GestionarSala";
import InvitarPanel from "@/components/InvitarPanel";
import PanelReproductor from "@/components/PanelReproductor";
import { claseBotonPrincipal, claseInput } from "@/components/estilos";
import { formatoDuracion, formatoMinutos } from "@/lib/formato";
import { BLOQUE_POR_DEFECTO, colorEstilo, moverEstiloEnRotacion, ordenarPorBloques, turnoActual, type Bloque, type Estilo } from "@/lib/estilos";
import { vecinoAlMover, type Direccion } from "@/lib/reglas-cola";
import { puede, puedeCambiarEstilo } from "@/lib/permisos";
import { borrarSesion, guardarSesion, leerAliasRecordado, leerSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { useAhora } from "@/lib/useAhora";
import { useCola } from "@/lib/useCola";
import { useEstadoReproductor } from "@/lib/useEstadoReproductor";
import { useAjustesSala, useEstilos, useParticipantes } from "@/lib/useSala";
import { NOMBRE_ROL, segundoActual, type CancionCola, type CancionSonada, type Participante, type RespuestaEntrada, type SalaPublica } from "@/lib/tipos";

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

function VistaSala({ sala, yo: yoAlEntrar, token, onSesionCaducada }: { sala: SalaPublica; yo: Participante; token: string; onSesionCaducada: () => void }) {
  const [invitando, setInvitando] = useState(false);
  const [aviso, setAviso] = useState("");
  const { participantes } = useParticipantes(sala.id);
  const { ajustes } = useAjustesSala(sala.id);
  // HU7: el rol se sigue en directo; si me hacen admin o me lo quitan, cambia al momento.
  const rolVivo = participantes?.find((p) => p.id === yoAlEntrar.id)?.rol ?? yoAlEntrar.rol;
  const yo: Participante = { ...yoAlEntrar, rol: rolVivo };
  const { cargando, sonando, enCola, saltada, historial, desconectado, recargar } = useCola(sala.id);
  const [saltando, setSaltando] = useState(false);
  const { estilos } = useEstilos(sala.id);

  // HU9 (FR-028): con el modo por estilos, la cola se ve en el orden en que va a sonar, agrupada por bloques.
  // Es el mismo cálculo que hace el servidor al pasar de canción (lib/estilos.ts).
  const tamanoBloque = ajustes?.tamanoBloque ?? BLOQUE_POR_DEFECTO;
  const bloques =
    ajustes?.modoEstilos && estilos?.length
      ? ordenarPorBloques(enCola, estilos, tamanoBloque, turnoActual([...(sonando ? [sonando] : []), ...historial], estilos, tamanoBloque))
      : null;
  const colaOrdenada = bloques ? bloques.flatMap((b) => b.canciones) : enCola;

  /** FR-017: anfitrión o admin saltan la canción actual desde cualquier dispositivo. */
  async function saltar() {
    if (!sonando) return;
    setSaltando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/reproductor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, accion: "saltar", cancion: sonando.id }),
      });
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else if (!res.ok) setAviso(datos.error ?? "No se pudo saltar la canción.");
      recargar();
    } catch {
      setAviso("No hay conexión: la canción no se ha saltado.");
    } finally {
      setSaltando(false);
    }
  }
  const { estado: estadoReproductor, alias: aliasReproductor, recargar: recargarReproductor } = useEstadoReproductor(sala.id);
  const puedeReproducir = puede(yo.rol, "reproducir") && supabase !== null;
  const alCambiarReproductor = useCallback(() => {
    recargar();
    recargarReproductor();
  }, [recargar, recargarReproductor]);
  const puedeQuitarTodas = puede(yo.rol, "quitarCualquiera");
  // FR-017: anfitrión y admins entran en «Reordenar» para mover canciones y, con el modo por estilos, grupos.
  const puedeReordenar = puede(yo.rol, "reordenar");
  const [reordenandoPedido, setReordenando] = useState(false);
  const reordenando = reordenandoPedido && puedeReordenar && enCola.length > 1;
  const conCanciones = new Set(enCola.flatMap((c) => (c.estiloId ? [c.estiloId] : [])));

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

  /** FR-017: subir o bajar una canción (con el modo por estilos, dentro de su estilo). */
  async function moverCancion(cancion: CancionCola, mover: Direccion) {
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/cola/${cancion.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, mover }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo mover la canción.");
    } catch {
      setAviso("No hay conexión: la canción no se ha movido.");
    }
  }

  /** Mover un grupo de estilo: cambia el orden de rotación (FR-026), como en «Gestionar sala → Estilos». */
  async function moverEstilo(estiloId: string, direccion: Direccion) {
    const nueva = estilos && moverEstiloEnRotacion(estilos, conCanciones, estiloId, direccion);
    if (!nueva) return;
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/estilos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, estilos: nueva.map((e) => ({ id: e.id, nombre: e.nombre })) }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo mover el estilo.");
    } catch {
      setAviso("No hay conexión: el orden de los estilos no ha cambiado.");
    }
  }

  /** FR-025b / FR-029: corregir el estilo de una canción que espera. */
  async function cambiarEstilo(cancion: CancionCola, estiloId: string) {
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/cola/${cancion.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, estiloId }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo cambiar el estilo.");
    } catch {
      setAviso("No hay conexión: el estilo no ha cambiado.");
    }
  }

  const totalS = enCola.reduce((suma, c) => suma + c.duracionS, 0);

  // FR-023: si el anfitrión la cierra (o caduca), todos ven que ha terminado.
  if (ajustes?.cerrada) return <SalaNoExiste />;

  const gestion = (
    <GestionarSala
      codigo={sala.codigo}
      token={token}
      yo={yo}
      participantes={participantes}
      ajustes={ajustes}
      estilos={estilos}
      enCola={enCola}
      bloques={bloques}
      onSesionCaducada={onSesionCaducada}
    />
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pb-10 pt-10 lg:max-w-6xl lg:px-8">
      {/*
        Móvil: una columna, en el orden de siempre y con «Gestionar sala» al final. Ordenador (lg): dos
        columnas. A la izquierda, más ancha, la sala y el reproductor (cabecera, vídeo y «Gestionar
        sala»); a la derecha, todo lo de las canciones («Sonando ahora» arriba, buscador, cola y «Ya sonaron»).
      */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-5">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate font-display text-[26px] font-bold tracking-tight">{ajustes?.nombre ?? sala.nombre}</h1>
              <p className="text-sm text-suave">
                Código <span className="font-display font-bold tracking-[2px] text-texto">{sala.codigo}</span>
                {participantes && ` · ${participantes.length} en la sala`}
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
              proximas={colaOrdenada.slice(0, 3)}
              onCambio={alCambiarReproductor}
              onSesionCaducada={onSesionCaducada}
            />
          )}

          {/* En el ordenador, debajo del reproductor; en el móvil, al final (ver abajo). */}
          <div className="hidden lg:block">{gestion}</div>
        </div>

        <div className="flex flex-col gap-5">
          <SonandoAhora
            sonando={sonando}
            yo={yo}
            hayCola={enCola.length > 0}
            onSaltar={puede(yo.rol, "saltar") ? saltar : undefined}
            saltando={saltando}
          />

          <BuscarSeccion
            codigo={sala.codigo}
            token={token}
            sonando={sonando}
            enCola={colaOrdenada}
            onSesionCaducada={onSesionCaducada}
          />

          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-lg font-bold">A continuación</h2>
              <div className="flex items-center gap-3">
                {enCola.length > 0 && (
                  <span className="text-[13px] text-tenue">
                    {enCola.length} {enCola.length === 1 ? "canción" : "canciones"}
                    {totalS > 0 && ` · ${formatoMinutos(totalS)}`}
                  </span>
                )}
                {puedeReordenar && enCola.length > 1 && (
                  <button
                    type="button"
                    aria-pressed={reordenando}
                    onClick={() => setReordenando(!reordenando)}
                    className={`min-h-11 rounded-xl px-3.5 text-sm font-semibold ${reordenando ? "bg-acento text-acento-tinta" : "border border-borde text-suave"}`}
                  >
                    {reordenando ? "Listo" : "Reordenar"}
                  </button>
                )}
              </div>
            </div>
            {reordenando && (
              <p className="text-[13px] text-tenue">
                {bloques
                  ? "Mueve las canciones dentro de su estilo, o los grupos con las flechas de cada estilo (cambia el orden de rotación)."
                  : "Sube o baja las canciones con las flechas."}
              </p>
            )}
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
              <ListaCola
                bloques={bloques ?? [{ estiloId: "", canciones: enCola }]}
                agrupada={bloques !== null}
                estilos={estilos ?? []}
                yo={yo}
                puedeQuitarTodas={puedeQuitarTodas}
                onQuitar={quitar}
                onCambiarEstilo={cambiarEstilo}
                reordenando={reordenando}
                puedeMoverCancion={(c, d) => vecinoAlMover(enCola, c.id, d, bloques !== null) !== null}
                puedeMoverEstilo={(id, d) => estilos !== null && moverEstiloEnRotacion(estilos, conCanciones, id, d) !== null}
                onMoverCancion={moverCancion}
                onMoverEstilo={moverEstilo}
              />
            )}
          </section>

          <YaSonaron historial={historial} yo={yo} />

          <div className="lg:hidden">{gestion}</div>
        </div>
      </div>

      {invitando && <InvitarPanel codigo={sala.codigo} nombre={sala.nombre} onCerrar={() => setInvitando(false)} />}
    </main>
  );
}

/** «Sonando ahora» para todos, con quién la puso y la barra de progreso (HU4). */
function SonandoAhora({
  sonando,
  yo,
  hayCola,
  onSaltar,
  saltando,
}: {
  sonando: CancionCola | null;
  yo: Participante;
  hayCola: boolean;
  /** Solo para anfitrión y admins (FR-017). */
  onSaltar?: () => void;
  saltando: boolean;
}) {
  const ahora = useAhora(1000);
  const segundo = sonando ? segundoActual(sonando, ahora) : null;
  const transcurrido = segundo === null ? null : Math.floor(segundo);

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
          {onSaltar && (
            <button
              type="button"
              onClick={onSaltar}
              disabled={saltando}
              className="flex min-h-11 items-center justify-center gap-2 self-end rounded-xl border border-borde px-4 text-base font-medium disabled:opacity-60"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M5 5.5v13a1 1 0 0 0 1.5.86L16 13.7V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.3L6.5 4.64A1 1 0 0 0 5 5.5Z" />
              </svg>
              {saltando ? "Saltando…" : "Saltar canción"}
            </button>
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

/**
 * «A continuación»: la cola en el orden en que va a sonar. Con el modo por estilos (HU9 escenario 8),
 * agrupada por bloques con el nombre del estilo, y con un selector para cambiar el estilo (FR-025b, FR-029).
 */
function ListaCola({
  bloques,
  agrupada,
  estilos,
  yo,
  puedeQuitarTodas,
  onQuitar,
  onCambiarEstilo,
  reordenando,
  puedeMoverCancion,
  puedeMoverEstilo,
  onMoverCancion,
  onMoverEstilo,
}: {
  bloques: Bloque<CancionCola>[];
  agrupada: boolean;
  estilos: Estilo[];
  yo: Participante;
  puedeQuitarTodas: boolean;
  onQuitar: (c: CancionCola) => void;
  onCambiarEstilo: (c: CancionCola, estiloId: string) => void;
  /** FR-017: modo «Reordenar» (solo anfitrión y admins): flechas en vez de quitar y cambiar estilo. */
  reordenando: boolean;
  puedeMoverCancion: (c: CancionCola, d: Direccion) => boolean;
  puedeMoverEstilo: (estiloId: string, d: Direccion) => boolean;
  onMoverCancion: (c: CancionCola, d: Direccion) => void;
  onMoverEstilo: (estiloId: string, d: Direccion) => void;
}) {
  let posicion = 0;
  // Las flechas de grupo, solo en la primera aparición de cada estilo (después se repite la rotación).
  const yaConFlechas = new Set<string>();
  return (
    <div className="flex flex-col gap-3">
      {bloques.map((bloque, b) => {
        const estilo = estilos.find((e) => e.id === bloque.estiloId);
        const flechasGrupo = agrupada && reordenando && !yaConFlechas.has(bloque.estiloId);
        yaConFlechas.add(bloque.estiloId);
        return (
          <section key={b} aria-label={agrupada ? `Bloque de ${estilo?.nombre ?? "Otros"}` : undefined}>
            {agrupada && (
              <h3 className="flex items-center gap-2 pb-1 text-[13px] font-semibold uppercase tracking-wider text-suave">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: colorEstilo(estilo) }} aria-hidden="true" />
                {estilo?.nombre ?? "Otros"}
                <span className="font-normal normal-case tracking-normal text-tenue">
                  · {bloque.canciones.length} {bloque.canciones.length === 1 ? "canción" : "canciones"}
                </span>
                {flechasGrupo && (
                  <span className="ml-auto flex gap-1.5 normal-case">
                    <Flechas
                      nombre={`el grupo ${estilo?.nombre ?? "Otros"} en la rotación`}
                      puedeSubir={puedeMoverEstilo(bloque.estiloId, "subir")}
                      puedeBajar={puedeMoverEstilo(bloque.estiloId, "bajar")}
                      onMover={(d) => onMoverEstilo(bloque.estiloId, d)}
                    />
                  </span>
                )}
              </h3>
            )}
            <ol className="flex flex-col">
              {bloque.canciones.map((cancion) => {
                posicion++;
                const esMia = cancion.anadidaPor === yo.id;
                return (
                  <li key={cancion.id} className="flex items-center gap-3 border-b border-borde/60 py-2.5">
                    <span className="w-5 shrink-0 text-center text-sm text-tenue">{posicion}</span>
                    <Miniatura cancion={cancion} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{cancion.titulo}</p>
                      <p className="truncate text-[13px] text-tenue">
                        {esMia ? "Tú" : (cancion.aliasAnadidaPor ?? "Alguien")}
                        {cancion.duracionS > 0 && ` · ${formatoDuracion(cancion.duracionS)}`}
                      </p>
                    </div>
                    {reordenando && (
                      <Flechas
                        nombre={cancion.titulo}
                        puedeSubir={puedeMoverCancion(cancion, "subir")}
                        puedeBajar={puedeMoverCancion(cancion, "bajar")}
                        onMover={(d) => onMoverCancion(cancion, d)}
                      />
                    )}
                    {!reordenando && agrupada && puedeCambiarEstilo(yo, cancion.anadidaPor) && (
                      <SelectorEstilo
                        estilos={estilos}
                        valor={bloque.estiloId}
                        etiqueta={`Estilo de ${cancion.titulo}`}
                        onCambiar={(id) => onCambiarEstilo(cancion, id)}
                      />
                    )}
                    {!reordenando && (esMia || puedeQuitarTodas) && (
                      <button
                        type="button"
                        onClick={() => onQuitar(cancion)}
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
          </section>
        );
      })}
    </div>
  );
}

/** Flechas de subir y bajar (44 px) para reordenar (FR-017). */
function Flechas({
  nombre,
  puedeSubir,
  puedeBajar,
  onMover,
}: {
  nombre: string;
  puedeSubir: boolean;
  puedeBajar: boolean;
  onMover: (d: Direccion) => void;
}) {
  return (
    <>
      {(["subir", "bajar"] as const).map((d) => (
        <button
          key={d}
          type="button"
          aria-label={`${d === "subir" ? "Subir" : "Bajar"} ${nombre}`}
          disabled={d === "subir" ? !puedeSubir : !puedeBajar}
          onClick={() => onMover(d)}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-borde text-texto disabled:opacity-25"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d={d === "subir" ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
          </svg>
        </button>
      ))}
    </>
  );
}

/** Selector compacto del estilo de una canción (un select nativo: accesible y cómodo en el móvil). */
function SelectorEstilo({
  estilos,
  valor,
  etiqueta,
  onCambiar,
}: {
  estilos: Estilo[];
  valor: string;
  etiqueta: string;
  onCambiar: (estiloId: string) => void;
}) {
  return (
    <select
      aria-label={etiqueta}
      value={valor}
      onChange={(e) => onCambiar(e.target.value)}
      className="h-11 w-[104px] shrink-0 truncate rounded-xl border border-borde bg-fondo px-2 text-[13px] text-suave"
    >
      {estilos.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  );
}

/** FR-030: lista plegable de lo que ya sonó (y lo que se saltó), de lo más reciente a lo más antiguo. */
function YaSonaron({ historial, yo }: { historial: CancionSonada[]; yo: Participante }) {
  if (historial.length === 0) return null;
  return (
    <details className="group rounded-[20px] border border-borde">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-lg font-bold">Ya sonaron</span>
        <span className="flex items-center gap-2 text-[13px] text-tenue">
          {historial.length} {historial.length === 1 ? "canción" : "canciones"}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="transition-transform group-open:rotate-180" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      <ol className="flex flex-col px-5 pb-3">
        {historial.map((c) => (
          <li key={c.id} className="flex items-center gap-3 border-t border-borde/60 py-2.5">
            <Miniatura cancion={c} />
            <div className="min-w-0 flex-1">
              <p className={`truncate font-medium ${c.saltada ? "text-suave" : ""}`}>{c.titulo}</p>
              <p className="truncate text-[13px] text-tenue">
                {c.anadidaPor === yo.id ? "Tú" : (c.aliasAnadidaPor ?? "Alguien")} ·{" "}
                {new Date(c.cuando).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}
                {c.saltada && " · saltada"}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

function Miniatura({ cancion, grande = false }: { cancion: { miniatura: string }; grande?: boolean }) {
  return (
    <div className={`shrink-0 overflow-hidden rounded-lg bg-borde ${grande ? "h-[54px] w-24" : "h-9 w-16"}`}>
      {cancion.miniatura && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cancion.miniatura} alt="" loading="lazy" className="size-full object-cover" />
      )}
    </div>
  );
}
