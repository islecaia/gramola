"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import BuscarSeccion from "@/components/BuscarSeccion";
import dynamic from "next/dynamic";
import { claseBotonPrincipal, claseInput } from "@/components/estilos";
import { formatoDuracion, formatoMinutos } from "@/lib/formato";
import ListaCola from "@/components/ListaCola";
import MiNombre from "@/components/MiNombre";
import EscuchaIndividual, { useEscuchaIndividual } from "@/components/EscuchaIndividual";
import { listaIndividual } from "@/lib/escucha-individual";
import { textoAutor, veNombres } from "@/lib/nombres-ocultos";
import Miniatura from "@/components/Miniatura";
import YaSonaron from "@/components/YaSonaron";
import { BLOQUE_POR_DEFECTO, ordenarPorBloques, turnoActual } from "@/lib/estilos";
import { puede } from "@/lib/permisos";
import BotonVaciar from "@/components/BotonVaciar";
import { historialVisible } from "@/lib/vaciar";
import { TOP_TELE, calcularRanking, rankingEnTele } from "@/lib/ranking";
import { useCancionesRanking } from "@/lib/useRanking";
import { borrarExpulsion, borrarSesion, guardarExpulsion, guardarSesion, leerAliasRecordado, leerExpulsion, leerSesion } from "@/lib/sesion";
import { estaFuera, expulsionVigente, textoExpulsion, type DatosExpulsion } from "@/lib/expulsion";
import { supabase } from "@/lib/supabase";
import { useAhora } from "@/lib/useAhora";
import { useCola } from "@/lib/useCola";
import { useEstadoReproductor } from "@/lib/useEstadoReproductor";
import { useAjustesSala, useEstilos, useParticipantes } from "@/lib/useSala";
import { useSinRed } from "@/lib/useConexion";

// Se descargan aparte, después de pintar la sala: no hacen falta para ver la cola y buscar.
// «Invitar» y «Fotos» solo al abrirlos; el reproductor solo para quien puede reproducir; «Gestionar sala» va plegado.
const InvitarPanel = dynamic(() => import("@/components/InvitarPanel"));
const PanelReproductor = dynamic(() => import("@/components/PanelReproductor"));
const GestionarSala = dynamic(() => import("@/components/GestionarSala"));
const ExportarLista = dynamic(() => import("@/components/ExportarLista"));
const FotosSeccion = dynamic(() => import("@/components/FotosSeccion"));
import { NOMBRE_ROL, segundoActual, type CancionCola, type Participante, type RespuestaEntrada, type SalaPublica } from "@/lib/tipos";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "no-existe" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "pedir-alias"; sala: SalaPublica; aviso?: string }
  | { tipo: "dentro"; sala: SalaPublica; yo: Participante; token: string }
  /** HU12: a este dispositivo lo han sacado de la sala (hasta null = sin límite). */
  | { tipo: "expulsado"; hasta: string | null; token: string | null; participanteId: string | null };

async function pedirEntrada(codigo: string, cuerpo: { token?: string; alias?: string; pase?: string }) {
  const res = await fetch(`/api/salas/${codigo}/unirse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return { res, datos: await res.json() };
}

/** FR-039: el pase que trae el enlace de «Invitar» (`?pase=…`), para entrar con la entrada bloqueada. */
function paseDeLaUrl(): string | undefined {
  return new URLSearchParams(window.location.search).get("pase") || undefined;
}

/** Ya dentro, el pase no hace falta: se quita de la barra de direcciones para que no se comparta sin querer. */
function quitarPaseDeLaUrl() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("pase")) return;
  url.searchParams.delete("pase");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

export default function SalaCliente({ codigo }: { codigo: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });

  const entrar = useCallback(
    async (cuerpo: { token?: string; alias?: string; pase?: string }, sala?: SalaPublica) => {
      const { res, datos } = await pedirEntrada(codigo, cuerpo);
      if (res.ok) {
        const r = datos as RespuestaEntrada;
        guardarSesion(codigo, { token: r.token, participante: r.participante, sala: r.sala });
        borrarExpulsion(codigo);
        quitarPaseDeLaUrl();
        setEstado({ tipo: "dentro", sala: r.sala, yo: r.participante, token: r.token });
      } else if (datos.expulsado) {
        guardarExpulsion(codigo, datos.hasta ?? null);
        setEstado({
          tipo: "expulsado",
          hasta: datos.hasta ?? null,
          token: cuerpo.token ?? null,
          participanteId: cuerpo.token ? (leerSesion(codigo)?.participante.id ?? null) : null,
        });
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
        if (sesion) {
          // Ya habías entrado en esta sala: se pinta al momento con lo guardado y el token se comprueba
          // por detrás (si la sala ha terminado o el token ya no vale, cambia la pantalla).
          // (Si este navegador estaba expulsado, no se pinta la sala: decide el servidor.)
          if (sesion.sala && !leerExpulsion(codigo))
            setEstado({ tipo: "dentro", sala: sesion.sala, yo: sesion.participante, token: sesion.token });
          try {
            return await entrar({ token: sesion.token });
          } catch (e) {
            if (sesion.sala) return; // Sin red: se sigue en la sala; el aviso «Sin conexión» ya lo explica.
            throw e;
          }
        }
        // HU12: si este navegador fue sacado de la sala, no se deja entrar con otro alias mientras dure.
        const expulsion = leerExpulsion(codigo);
        if (expulsion) return setEstado({ tipo: "expulsado", hasta: expulsion.hasta, token: null, participanteId: null });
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
  if (estado.tipo === "expulsado")
    return (
      <Expulsado
        hasta={estado.hasta}
        participanteId={estado.participanteId}
        onReintentar={() => {
          borrarExpulsion(codigo);
          if (estado.token) entrar({ token: estado.token });
          else window.location.reload();
        }}
      />
    );
  if (estado.tipo === "pedir-alias")
    return <PedirAlias sala={estado.sala} aviso={estado.aviso} onEnviar={(alias) => entrar({ alias, pase: paseDeLaUrl() }, estado.sala)} />;
  return (
    <VistaSala
      sala={estado.sala}
      yo={estado.yo}
      token={estado.token}
      onExpulsado={(hasta) => {
        guardarExpulsion(codigo, hasta);
        setEstado({ tipo: "expulsado", hasta, token: estado.token, participanteId: estado.yo.id });
      }}
      onSesionCaducada={() => {
        borrarSesion(codigo);
        window.location.reload();
      }}
    />
  );
}

/** HU12: pantalla de quien ha sido sacado de la sala. */
function Expulsado({
  hasta,
  participanteId,
  onReintentar,
}: {
  hasta: string | null;
  participanteId: string | null;
  onReintentar: () => void;
}) {
  const ahora = useAhora(5_000);
  const acabada = hasta !== null && new Date(hasta).getTime() <= ahora;
  // Vuelve a entrar solo, una vez: al acabar el tiempo o en cuanto le readmiten.
  const volviendo = useRef(false);
  const volver = useRef(onReintentar);
  useEffect(() => {
    volver.current = onReintentar;
  }, [onReintentar]);
  const entrarDeNuevo = useCallback(() => {
    if (volviendo.current) return;
    volviendo.current = true;
    volver.current();
    // Si el servidor aún no le deja (relojes que no coinciden), se puede volver a intentar.
    setTimeout(() => (volviendo.current = false), 10_000);
  }, []);

  useEffect(() => {
    if (acabada) entrarDeNuevo();
  }, [acabada, ahora, entrarDeNuevo]);

  // HU12: «Readmitir» llega por Realtime (su fila de participants); por si Realtime falla, se mira también cada 20 s.
  useEffect(() => {
    if (!supabase || !participanteId) return;
    const db = supabase;
    const mirar = (fila: DatosExpulsion | null) => {
      if (fila && !expulsionVigente(fila, Date.now())) entrarDeNuevo();
    };
    const leer = async () => {
      const { data } = await db.from("participants").select("expelled_at, expelled_until").eq("id", participanteId).maybeSingle();
      mirar(data);
    };
    const canal = db
      .channel(`expulsion-${participanteId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "participants", filter: `id=eq.${participanteId}` }, (c) =>
        mirar(c.new as DatosExpulsion),
      )
      .subscribe((e) => {
        if (e === "SUBSCRIBED") leer();
      });
    const id = setInterval(leer, 20_000);
    return () => {
      clearInterval(id);
      db.removeChannel(canal);
    };
  }, [participanteId, entrarDeNuevo]);

  return (
    <Centrado>
      <h1 className="font-display text-2xl font-bold">{acabada ? "Volviendo a la sala…" : "Un administrador te ha sacado de esta sala"}</h1>
      <p className="text-suave">
        {acabada
          ? "Ha pasado el tiempo: entras otra vez con tu alias."
          : hasta === null
            ? "No puedes volver a entrar en esta sala."
            : textoExpulsion(hasta, ahora).replace("Un administrador te ha sacado de esta sala. ", "")}
      </p>
      <Link href="/" className="text-suave underline underline-offset-4">
        Ir al inicio
      </Link>
    </Centrado>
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

function VistaSala({
  sala,
  yo: yoAlEntrar,
  token,
  onExpulsado,
  onSesionCaducada,
}: {
  sala: SalaPublica;
  yo: Participante;
  token: string;
  onExpulsado: (hasta: string | null) => void;
  onSesionCaducada: () => void;
}) {
  const [invitando, setInvitando] = useState(false);
  // FR-041: la ventana de fotos se abre con el botón «Fotos» de la cabecera.
  const [viendoFotos, setViendoFotos] = useState(false);
  const [aviso, setAviso] = useState("");
  const { participantes } = useParticipantes(sala.id);
  const { ajustes } = useAjustesSala(sala.id);
  // HU7: el rol se sigue en directo; si me hacen admin o me lo quitan, cambia al momento.
  const rolVivo = participantes?.find((p) => p.id === yoAlEntrar.id)?.rol ?? yoAlEntrar.rol;
  // HU12: si me sacan de la sala, mi pantalla cambia al momento (llega por Realtime con la lista de participantes).
  const ahoraLista = useAhora(30_000);
  const yoEnLista = participantes?.find((p) => p.id === yoAlEntrar.id);
  const meHanSacado = yoEnLista ? estaFuera(yoEnLista, ahoraLista) : false;
  useEffect(() => {
    if (meHanSacado && yoEnLista) onExpulsado(yoEnLista.expulsadoHasta);
  }, [meHanSacado, yoEnLista, onExpulsado]);
  const enLaSala = participantes?.filter((p) => !estaFuera(p, ahoraLista));
  // FR-051: quién pone más canciones (sin quien está fuera ni las de Gramola).
  const cancionesRanking = useCancionesRanking(sala.id);
  const ranking = calcularRanking(
    cancionesRanking,
    (participantes ?? []).map((p) => ({ id: p.id, alias: p.alias, fuera: estaFuera(p, ahoraLista) })),
  );
  // Mi nombre: el nombre también se sigue en directo (lo cambio yo desde aquí o llega por Realtime).
  const [aliasGuardado, setAliasGuardado] = useState(yoAlEntrar.alias);
  const yo: Participante = { ...yoAlEntrar, rol: rolVivo, alias: yoEnLista?.alias ?? aliasGuardado };
  // FR-037: con «Nombres ocultos», los invitados no ven quién puso cada canción (salvo las suyas).
  const nombresOcultos = ajustes?.nombresOcultos ?? false;
  const verNombres = veNombres(yo.rol, nombresOcultos);
  const nombreCambiado = (alias: string) => {
    setAliasGuardado(alias);
    guardarSesion(sala.codigo, { token, participante: { ...yoAlEntrar, alias }, sala });
  };
  const { cargando, sonando, enCola, saltada, historial, desconectado, recargar } = useCola(sala.id);
  const sinRed = useSinRed();
  const [saltando, setSaltando] = useState(false);
  const { estilos } = useEstilos(sala.id);

  // HU9 (FR-028): con el modo por estilos, la cola se ve en el orden en que va a sonar, agrupada por bloques.
  // Es el mismo cálculo que hace el servidor al pasar de canción (lib/estilos.ts).
  const tamanoBloque = ajustes?.tamanoBloque ?? BLOQUE_POR_DEFECTO;
  const modoEstilos = Boolean(ajustes?.modoEstilos && estilos?.length);
  const turno = modoEstilos ? turnoActual([...(sonando ? [sonando] : []), ...historial], estilos!, tamanoBloque) : null;
  // FR-044: con «Repartir turnos», cada bloque coge primero una canción de cada persona.
  const repartir = ajustes?.repartirTurnos ?? false;
  const bloques = modoEstilos ? ordenarPorBloques(enCola, estilos!, tamanoBloque, turno, repartir) : null;
  const colaOrdenada = bloques ? bloques.flatMap((b) => b.canciones) : enCola;

  // FR-040: con la escucha individual, cada uno recorre la lista en su dispositivo y la sala no suena.
  const escuchaIndividual = ajustes?.escuchaIndividual ?? false;
  const listaEscucha = listaIndividual(sonando, colaOrdenada);
  const escucha = useEscuchaIndividual(sala.codigo, listaEscucha);
  const puedeSaltarAhora = puede(yo.rol, "saltar") && !escuchaIndividual;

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
  /** FR-058: ↺ la que suena vuelve al principio; 🔁 se repetirá una vez al acabar (o se quita la marca). */
  async function accionSonando(accion: "reiniciar" | "repetir", repetir?: boolean) {
    if (!sonando) return;
    setSaltando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/reproductor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, accion, cancion: sonando.id, repetir }),
      });
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else if (!res.ok) setAviso(datos.error ?? "No se pudo hacer.");
      recargar();
    } catch {
      setAviso("No hay conexión: no se ha podido hacer.");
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
  const puedeVaciar = puede(yo.rol, "vaciarListas");
  // FR-048: «Ya han sonado» enseña lo que sonó después de vaciarla; el turno de estilos sigue usando todo.
  const historialVisto = historialVisible(historial, ajustes?.historialVaciadoEl ?? null);
  // FR-017: anfitrión y admins pueden arrastrar siempre canciones y, con el modo por estilos, grupos.
  const reordenando = puede(yo.rol, "reordenar") && enCola.length > 1;

  /** FR-038: anfitrión o admin hacen sonar ya una canción de la cola; la que sonaba queda saltada. */
  async function ponerYa(cancion: CancionCola) {
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/reproductor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, accion: "ponerYa", cancion: cancion.id }),
      });
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else if (!res.ok) setAviso(datos.error ?? "No se pudo poner la canción.");
      recargar();
    } catch {
      setAviso("No hay conexión: la canción no se ha puesto.");
    }
  }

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

  /** FR-017: colocar una canción arrastrada entre dos (con el modo por estilos, dentro de su estilo). */
  async function colocar(cancion: CancionCola, vecinas: { despuesDe: string | null; antesDe: string | null }) {
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/cola/${cancion.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, colocar: vecinas }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo mover la canción.");
    } catch {
      setAviso("No hay conexión: la canción no se ha movido.");
    } finally {
      recargar();
    }
  }

  /**
   * Arrastrar grupos de estilo (FR-026): se guarda la cola entera en el orden nuevo. Como tras un bloque suena
   * el estilo de la siguiente canción de la cola (FR-028), mover sus canciones es mover el grupo.
   */
  async function moverGrupos(orden: string[]) {
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${sala.codigo}/cola`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, orden }),
      });
      if (res.ok) return;
      const datos = await res.json().catch(() => ({}));
      if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo mover el grupo.");
    } catch {
      setAviso("No hay conexión: el orden de los grupos no ha cambiado.");
    } finally {
      recargar();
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

  // FR-052: «Fotos» e «Invitar». En el ordenador, a la derecha de la cabecera; en el móvil, debajo del buscador (FR-053).
  const botonesCabecera = (
    <>
      <button
        type="button"
        onClick={() => setViendoFotos(true)}
        className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-borde px-3.5 text-base font-medium"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
        Fotos
      </button>
      <button
        type="button"
        onClick={() => setInvitando(true)}
        className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-borde px-4 text-base font-medium"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
        Invitar
      </button>
    </>
  );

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
      ranking={ranking}
      onSesionCaducada={onSesionCaducada}
    />
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 pb-10 pt-10 lg:max-w-6xl lg:px-8">
      {/*
        Móvil (FR-053): una columna. Las dos columnas se disuelven (display: contents) y el orden lo ponen
        las clases order: cabecera, buscador, Fotos e Invitar, «Gestionar sala», aviso de conexión,
        reproductor, «Sonando ahora», cola y «Ya sonaron». Ordenador (lg): dos
        columnas. A la izquierda, más ancha, la sala y el reproductor (cabecera, vídeo y «Gestionar
        sala»); a la derecha, todo lo de las canciones («Sonando ahora» arriba, buscador, cola y «Ya sonaron»).
      */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          {/* FR-052: en el ordenador, Fotos e Invitar a la derecha; en el móvil van debajo del buscador (FR-053). */}
          <header className="-order-5 flex flex-col gap-3 lg:order-none lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              {/* FR-054: «Cambiar de sala» lleva a la portada sin borrar la sesión ni tocar el servidor. */}
              <div className="flex items-center gap-3">
                <h1 className="min-w-0 truncate font-display text-[26px] font-bold tracking-tight">{ajustes?.nombre ?? sala.nombre}</h1>
                <Link href="/" className="flex min-h-11 shrink-0 items-center text-sm font-semibold text-acento">
                  Cambiar de sala
                </Link>
              </div>
              <p className="text-sm text-suave">
                Código <span className="font-display font-bold tracking-[2px] text-texto">{sala.codigo}</span>
                {enLaSala && ` · ${enLaSala.length} en la sala`}
              </p>
              <div className="mt-1 text-[13px] text-tenue">
                Eres <MiNombre codigo={sala.codigo} token={token} alias={yo.alias} onCambiado={nombreCambiado} /> · {NOMBRE_ROL[yo.rol]}
              </div>
            </div>
            <div className="hidden lg:flex lg:shrink-0 lg:gap-2">{botonesCabecera}</div>
          </header>

          {/* FR-053: en el móvil, Fotos e Invitar debajo del buscador, y «Gestionar sala» debajo de ellos. */}
          <div className="-order-3 grid grid-cols-2 gap-2 lg:hidden">{botonesCabecera}</div>
          <div className="-order-2 lg:hidden">{gestion}</div>

          {(sinRed || desconectado) && (
            <p role="status" className="-order-2 rounded-xl lg:order-none border border-borde px-4 py-2.5 text-sm text-suave">
              {sinRed ? "Sin conexión. Cuando vuelva, la cola se pondrá al día sola." : "Reconectando…"}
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
              onSaltar={puedeSaltarAhora ? saltar : undefined}
              onReiniciar={puedeSaltarAhora ? () => accionSonando("reiniciar") : undefined}
              onRepetir={puedeSaltarAhora ? (repetir) => accionSonando("repetir", repetir) : undefined}
              saltando={saltando}
              parado={escuchaIndividual}
              mostrarFranja={ajustes?.mostrarFranja ?? true}
              nombresOcultos={nombresOcultos}
              entradaBloqueada={ajustes?.entradaBloqueada ?? false}
              topRanking={
                ajustes &&
                rankingEnTele({ mostrarFranja: ajustes.mostrarFranja, mostrarRanking: ajustes.mostrarRanking, nombresOcultos: ajustes.nombresOcultos })
                  ? ranking.slice(0, TOP_TELE)
                  : null
              }
            />
          )}

          {/* En el ordenador, debajo del reproductor; en el móvil, debajo de la cabecera (ver arriba). */}
          <div className="hidden lg:block">{gestion}</div>
        </div>

        <div className="contents lg:flex lg:flex-col lg:gap-5">
          {escuchaIndividual ? (
            <EscuchaIndividual
              lista={listaEscucha}
              actual={escucha.actual}
              escuchadas={escucha.escuchadas}
              pedido={escucha.pedido}
              onEscuchar={escucha.escuchar}
              onTerminar={escucha.terminar}
              onRota={escucha.saltarRota}
              onEmpezada={escucha.empezada}
            />
          ) : (
            <SonandoAhora
              sonando={sonando}
              yo={yo}
              verNombres={verNombres}
              hayCola={enCola.length > 0}
              onSaltar={puedeSaltarAhora ? saltar : undefined}
              onReiniciar={puedeSaltarAhora ? () => accionSonando("reiniciar") : undefined}
              onRepetir={puedeSaltarAhora ? (repetir) => accionSonando("repetir", repetir) : undefined}
              saltando={saltando}
            />
          )}

          {/* FR-053: en el móvil, el buscador justo debajo de la cabecera. */}
          <div className="-order-4 lg:order-none">
            <BuscarSeccion
              codigo={sala.codigo}
              token={token}
              sonando={sonando}
              enCola={colaOrdenada}
              onSesionCaducada={onSesionCaducada}
              duracionMaximaMin={ajustes ? ajustes.duracionMaximaMin : 10}
            />
          </div>

          <section aria-labelledby="titulo-cola" className="flex flex-col gap-2">
            {/* FR-050: fila 1, el resumen y las acciones; fila 2, el título (lo pidió Ismael el 28/12). */}
            {(enCola.length > 0 || sonando || historialVisto.length > 0) && (
            <div className="flex items-start justify-between gap-3">
              <span className="whitespace-nowrap pt-3 text-[13px] text-tenue">
                {enCola.length > 0 && (
                  <>
                    {enCola.length} {enCola.length === 1 ? "canción" : "canciones"}
                    {totalS > 0 && ` · ${formatoMinutos(totalS)}`}
                  </>
                )}
              </span>
              <div className="flex flex-wrap items-start justify-end gap-1">
                {puedeVaciar && enCola.length > 0 && (
                  <BotonVaciar
                    codigo={sala.codigo}
                    token={token}
                    peticion={{ lista: "cola", estiloId: null }}
                    n={enCola.length}
                    etiqueta="Vaciar la cola"
                    onSesionCaducada={onSesionCaducada}
                  />
                )}
                {(sonando || enCola.length > 0 || historialVisto.length > 0) && (
                  <ExportarLista
                    sala={{ id: sala.id, codigo: sala.codigo, nombre: ajustes?.nombre ?? sala.nombre }}
                    sonando={sonando}
                    cola={colaOrdenada}
                    estilos={estilos}
                    verNombres={verNombres}
                    historialVaciadoEl={ajustes?.historialVaciadoEl ?? null}
                  />
                )}
              </div>
            </div>
            )}
            <h2 id="titulo-cola" className="font-display text-lg font-bold">A continuación</h2>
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
            ) : (
              <>
              {/* FR-040: la que sonaba en la sala al activar la escucha es la primera de la lista personal. */}
              {escuchaIndividual && sonando && (
                <FilaSalaEnPausa
                  cancion={sonando}
                  escuchando={escucha.actual === sonando.id}
                  escuchada={escucha.escuchadas.has(sonando.id)}
                  quien={textoAutor(sonando.anadidaPor, sonando.aliasAnadidaPor, { yoId: yo.id, veNombres: verNombres })}
                  onEscuchar={() => escucha.escuchar(sonando.id)}
                />
              )}
              {enCola.length === 0 ? (
              <p className="text-sm text-tenue">
                {escuchaIndividual && sonando ? "No hay más canciones. ¡Añade otra!" : "La cola está vacía. ¡Añade la primera canción!"}
              </p>
            ) : (
              <ListaCola
                bloques={bloques ?? [{ estiloId: "", canciones: enCola }]}
                agrupada={bloques !== null}
                estilos={estilos ?? []}
                turno={turno}
                tamanoBloque={tamanoBloque}
                repartir={repartir}
                yo={yo}
                verNombres={verNombres}
                puedeQuitarTodas={puedeQuitarTodas}
                reordenando={reordenando}
                onQuitar={quitar}
                onPonerYa={puedeSaltarAhora ? ponerYa : undefined}
                escucha={
                  escuchaIndividual
                    ? { actual: escucha.actual, escuchadas: escucha.escuchadas, onEscuchar: (c) => escucha.escuchar(c.id) }
                    : undefined
                }
                onCambiarEstilo={cambiarEstilo}
                onColocar={colocar}
                onMoverGrupos={moverGrupos}
                vaciar={puedeVaciar ? { codigo: sala.codigo, token, onSesionCaducada } : undefined}
              />
            )}
              </>
            )}
          </section>

          <YaSonaron
            codigo={sala.codigo}
            token={token}
            yo={yo}
            historial={historialVisto}
            sonando={sonando}
            enCola={enCola}
            ajustes={ajustes}
            onSesionCaducada={onSesionCaducada}
          />
        </div>
      </div>

      {viendoFotos && (
        <FotosSeccion
          codigo={sala.codigo}
          salaId={sala.id}
          token={token}
          yo={yo}
          verNombres={verNombres}
          fotosDesde={ajustes?.fotosDesde ?? null}
          onSesionCaducada={onSesionCaducada}
          onCerrar={() => setViendoFotos(false)}
        />
      )}

      {invitando && (
        <InvitarPanel
          codigo={sala.codigo}
          nombre={sala.nombre}
          token={token}
          entradaBloqueada={ajustes?.entradaBloqueada ?? false}
          puedeVerPase={puede(yo.rol, "bloquearEntrada")}
          onCerrar={() => setInvitando(false)}
        />
      )}
    </main>
  );
}

/** «Sonando ahora» para todos, con quién la puso y la barra de progreso (HU4). */
function SonandoAhora({
  sonando,
  yo,
  verNombres,
  hayCola,
  onSaltar,
  onReiniciar,
  onRepetir,
  saltando,
}: {
  sonando: CancionCola | null;
  yo: Participante;
  verNombres: boolean;
  hayCola: boolean;
  /** Solo para anfitrión y admins (FR-017). */
  onSaltar?: () => void;
  /** FR-058 ↺ y 🔁: solo para anfitrión y admins, sin escucha individual. */
  onReiniciar?: () => void;
  onRepetir?: (repetir: boolean) => void;
  saltando: boolean;
}) {
  const ahora = useAhora(1000);
  const quienSonando =
    sonando && (sonando.aliasAnadidaPor || sonando.anadidaPor === yo.id || sonando.anadidaPor === null)
      ? textoAutor(sonando.anadidaPor, sonando.aliasAnadidaPor, { yoId: yo.id, veNombres: verNombres })
      : null;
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
                {quienSonando && ` · la puso ${quienSonando === "Tú" ? "tú" : quienSonando}`}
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
          {sonando.repetir && (
            <p className="text-sm font-medium text-acento">🔁 Se repetirá una vez</p>
          )}
          {(onReiniciar || onRepetir || onSaltar) && (
          <div className="flex justify-end gap-2">
          {onReiniciar && (
            <button
              type="button"
              onClick={onReiniciar}
              disabled={saltando}
              className="flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 rounded-xl border border-borde px-2 text-sm font-medium whitespace-nowrap disabled:opacity-60"
            >
              <span aria-hidden="true">↺</span> Al inicio
            </button>
          )}
          {onRepetir && (
            <button
              type="button"
              onClick={() => onRepetir(!sonando.repetir)}
              disabled={saltando}
              aria-pressed={sonando.repetir ?? false}
              className={`flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 rounded-xl border px-2 text-sm font-medium whitespace-nowrap disabled:opacity-60 ${sonando.repetir ? "border-acento text-acento" : "border-borde"}`}
            >
              <span aria-hidden="true">🔁</span> {sonando.repetir ? "No repetir" : "Repetir"}
            </button>
          )}
          {onSaltar && (
            <button
              type="button"
              onClick={onSaltar}
              disabled={saltando}
              className="flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 rounded-xl border border-borde px-2 text-sm font-medium whitespace-nowrap disabled:opacity-60"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M5 5.5v13a1 1 0 0 0 1.5.86L16 13.7V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.3L6.5 4.64A1 1 0 0 0 5 5.5Z" />
              </svg>
              {saltando ? "…" : onReiniciar ? "Saltar" : "Saltar canción"}
            </button>
          )}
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

/** FR-040: la canción que sonaba en la sala, en pausa durante la escucha individual, como primera fila de la lista. */
function FilaSalaEnPausa({
  cancion,
  escuchando,
  escuchada,
  quien,
  onEscuchar,
}: {
  cancion: CancionCola;
  escuchando: boolean;
  escuchada: boolean;
  quien: string | null;
  onEscuchar: () => void;
}) {
  return (
    <div className="flex items-center gap-2.5 border-b border-borde/60 py-2.5">
      <span className="w-5 shrink-0 text-center text-sm text-tenue">0</span>
      <Miniatura cancion={cancion} />
      <div className={`min-w-0 flex-1 ${escuchada && !escuchando ? "opacity-50" : ""}`}>
        {escuchando ? (
          <span className="mb-0.5 inline-block rounded-full bg-acento/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-acento">
            Escuchando
          </span>
        ) : escuchada ? (
          <span className="mb-0.5 inline-block rounded-full bg-borde px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-suave">
            ✓ Escuchada
          </span>
        ) : null}
        <p className={`line-clamp-2 break-words text-[15px] font-medium leading-snug ${escuchando ? "text-acento" : ""}`}>{cancion.titulo}</p>
        <p className="truncate text-[13px] text-tenue">
          {["En pausa en la sala", quien, cancion.duracionS > 0 ? formatoDuracion(cancion.duracionS) : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <button
        type="button"
        onClick={onEscuchar}
        aria-label={`Escuchar ${cancion.titulo} en este dispositivo`}
        title="Escuchar aquí"
        className="flex size-11 shrink-0 items-center justify-center rounded-xl text-acento"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M7 4.5v15l12.5-7.5z" />
        </svg>
      </button>
    </div>
  );
}
