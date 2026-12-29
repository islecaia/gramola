"use client";

import { textoAutor } from "@/lib/nombres-ocultos";
import { MEDALLAS, type PuestoRanking } from "@/lib/ranking";
import { useCallback, useEffect, useRef, useState } from "react";
import { claseBotonPrincipal, claseBotonSecundario } from "./estilos";
import { puede } from "@/lib/permisos";
import { useAhora } from "@/lib/useAhora";
import { idDispositivo } from "@/lib/useEstadoReproductor";
import { LATIDO_MS, REPRODUCTOR_CADUCA_MS, segundoActual, type CancionCola, type EstadoReproductor, type Participante } from "@/lib/tipos";
import { YT_ESTADO, cargarAPIYouTube, motivoErrorYT, type ReproductorYT } from "@/lib/youtube-iframe";

interface Props {
  codigo: string;
  token: string;
  yo: Participante;
  estado: EstadoReproductor | null;
  /** Alias del participante que tiene el reproductor, si se conoce. */
  aliasReproductor: string | null;
  sonando: CancionCola | null;
  hayCola: boolean;
  /** Las 3 siguientes de la cola, para la pantalla grande (FR-013). */
  proximas: CancionCola[];
  onCambio: () => void;
  onSesionCaducada: () => void;
  /** FR-017: pasar a la siguiente canción (lo mismo que «Saltar canción»), junto al vídeo y en la pantalla grande. */
  onSaltar?: () => void;
  /** FR-058: ↺ y 🔁 también en la pantalla grande (solo anfitrión y admins, sin escucha individual). */
  onReiniciar?: () => void;
  onRepetir?: (repetir: boolean) => void;
  saltando?: boolean;
  /** FR-034: si la pantalla grande enseña la franja con el QR y «A continuación» (ajuste de la sala). */
  mostrarFranja?: boolean;
  /** FR-037: con «Nombres ocultos», la pantalla grande (la mira todo el mundo) no dice quién puso cada canción. */
  nombresOcultos?: boolean;
  /** FR-040: con la escucha individual, el reproductor de la sala se queda parado (no carga ni pasa canciones). */
  parado?: boolean;
  /** FR-039: con la entrada bloqueada, la pantalla grande no enseña el QR (el pase no sale en la tele). */
  entradaBloqueada?: boolean;
  /** FR-051: el top 3 para la franja, o null si no debe salir (rankingEnTele). */
  topRanking?: PuestoRanking[] | null;
}

async function llamar(codigo: string, cuerpo: Record<string, unknown>) {
  const res = await fetch(`/api/salas/${codigo}/reproductor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  return { res, datos: await res.json().catch(() => ({})) };
}

/**
 * HU4 / FR-022: un solo dispositivo reproductor por sala. Solo lo ven anfitrión y admins:
 * - si nadie reproduce, «Reproducir en este dispositivo»;
 * - si reproduce otro, quién es (y el anfitrión puede pasarlo aquí);
 * - si es este dispositivo, el vídeo de YouTube.
 */
export default function PanelReproductor(props: Props) {
  const { codigo, token, yo, estado, aliasReproductor, onCambio, onSesionCaducada } = props;
  const [dispositivo] = useState(idDispositivo);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ahora = useAhora(10_000);

  const soyReproductor = estado?.dispositivo === dispositivo;
  const hayOtroActivo =
    !soyReproductor &&
    estado?.dispositivo != null &&
    estado.latido != null &&
    ahora - new Date(estado.latido).getTime() < REPRODUCTOR_CADUCA_MS;

  async function tomar(forzar = false) {
    setOcupado(true);
    setAviso("");
    try {
      const { res, datos } = await llamar(codigo, { token, dispositivo, accion: "tomar", forzar });
      if (res.ok) onCambio();
      else if (datos.tokenInvalido) onSesionCaducada();
      else setAviso(datos.error ?? "No se pudo activar el reproductor.");
    } catch {
      setAviso("No hay conexión. Inténtalo de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  async function soltar() {
    await llamar(codigo, { token, dispositivo, accion: "soltar" }).catch(() => null);
    onCambio();
  }

  if (estado === null) return null;

  if (soyReproductor)
    return (
      <section className="flex flex-col gap-3">
        <Reproductor {...props} dispositivo={dispositivo} />
        <button type="button" onClick={soltar} className="min-h-11 self-start rounded-xl px-1 text-sm text-suave underline underline-offset-4">
          Dejar de reproducir en este dispositivo
        </button>
      </section>
    );

  return (
    <section className="flex flex-col gap-3 rounded-[20px] border border-borde p-5">
      {hayOtroActivo ? (
        <>
          <p className="text-sm text-suave">
            La música suena en el dispositivo de <span className="text-texto">{aliasReproductor ?? "otra persona"}</span>.
          </p>
          {puede(yo.rol, "pasarReproductor") && (
            <button type="button" disabled={ocupado} onClick={() => tomar(true)} className={`h-12 ${claseBotonSecundario}`}>
              Pasar el reproductor aquí
            </button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-suave">
            Nadie está reproduciendo. Si este dispositivo está conectado al altavoz o a la tele, haz que suene aquí.
          </p>
          <button type="button" disabled={ocupado} onClick={() => tomar(false)} className={claseBotonPrincipal}>
            Reproducir en este dispositivo
          </button>
        </>
      )}
      {aviso && (
        <p role="alert" className="text-sm text-acento">
          {aviso}
        </p>
      )}
    </section>
  );
}

/** El vídeo de YouTube que reproduce la cola en orden (FR-008) y salta los que fallan (FR-009). */
function Reproductor({
  codigo,
  token,
  sonando,
  hayCola,
  proximas,
  onCambio,
  onSesionCaducada,
  onSaltar,
  onReiniciar,
  onRepetir,
  saltando,
  mostrarFranja = true,
  nombresOcultos = false,
  entradaBloqueada = false,
  topRanking = null,
  parado = false,
  dispositivo,
}: Props & { dispositivo: string }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const escenario = useRef<HTMLDivElement>(null);
  const [grande, setGrande] = useState(false);
  const reproductor = useRef<ReproductorYT | null>(null);
  const [listo, setListo] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const [fallo, setFallo] = useState("");
  const pidiendo = useRef(false);
  const actual = useRef<CancionCola | null>(sonando);
  const cargado = useRef<string | null>(null);
  const paradoRef = useRef(parado);

  useEffect(() => {
    actual.current = sonando;
  }, [sonando]);
  useEffect(() => {
    paradoRef.current = parado;
  }, [parado]);

  /** Cierra la canción actual (si hay) y pide al servidor que empiece la siguiente. */
  const siguiente = useCallback(
    async (terminada?: string, motivo?: string) => {
      if (pidiendo.current) return;
      pidiendo.current = true;
      try {
        const { res, datos } = await llamar(codigo, { token, dispositivo, accion: "siguiente", terminada, motivo });
        if (datos.tokenInvalido) onSesionCaducada();
        else if (!res.ok && res.status !== 409) setFallo(datos.error ?? "No se pudo pasar a la siguiente canción.");
        else setFallo("");
        onCambio();
      } catch {
        setFallo("Sin conexión: la siguiente canción empezará cuando vuelva.");
      } finally {
        pidiendo.current = false;
      }
    },
    [codigo, token, dispositivo, onCambio, onSesionCaducada],
  );
  const siguienteRef = useRef(siguiente);
  useEffect(() => {
    siguienteRef.current = siguiente;
  }, [siguiente]);

  // El vídeo llena siempre su caja: si la caja cambia de tamaño (girar el móvil, pantalla grande), se le dice a YouTube.
  useEffect(() => {
    const caja = contenedor.current;
    if (!caja || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(() => {
      const { width, height } = caja.getBoundingClientRect();
      if (width > 0 && height > 0) reproductor.current?.setSize(Math.round(width), Math.round(height));
    });
    observador.observe(caja);
    return () => observador.disconnect();
  }, []);

  // Crear el reproductor de YouTube una sola vez.
  useEffect(() => {
    let cancelado = false;
    cargarAPIYouTube()
      .then((YT) => {
        if (cancelado || !contenedor.current) return;
        const div = document.createElement("div");
        contenedor.current.replaceChildren(div);
        reproductor.current = new YT.Player(div, {
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 },
          events: {
            onReady: (e) => {
              const { width, height } = contenedor.current?.getBoundingClientRect() ?? { width: 0, height: 0 };
              if (width > 0 && height > 0) e.target.setSize(Math.round(width), Math.round(height));
              setListo(true);
            },
            onStateChange: (e) => {
              if (e.data === YT_ESTADO.SONANDO) setBloqueado(false);
              if (e.data === YT_ESTADO.TERMINADO && actual.current && !paradoRef.current) siguienteRef.current(actual.current.id);
            },
            onError: (e) => {
              if (actual.current && !paradoRef.current) siguienteRef.current(actual.current.id, motivoErrorYT(e.data));
            },
          },
        });
      })
      .catch(() => setFallo("No se pudo cargar el reproductor de YouTube. Recarga la página."));
    return () => {
      cancelado = true;
      reproductor.current?.destroy();
      reproductor.current = null;
    };
  }, []);

  // Seguir a la cola: cargar la canción que suena, o pedir la primera si no suena nada.
  useEffect(() => {
    const yt = reproductor.current;
    // Con la escucha individual, la sala no suena (lo para el efecto de más abajo).
    if (!listo || !yt || parado) return;
    if (sonando) {
      if (cargado.current === sonando.id) return;
      cargado.current = sonando.id;
      // Al recargar la página o volver a tomar el reproductor, se retoma por donde iba
      // (o por donde se quedó, si estaba parada).
      const transcurrido = Math.floor(segundoActual(sonando, Date.now()) ?? 0);
      // Si ya tendría que haber terminado (no había reproductor mientras tanto), se da por sonada
      // y se pasa a la siguiente en lugar de empezarla otra vez.
      if (sonando.duracionS > 0 && transcurrido >= sonando.duracionS - 3) {
        yt.stopVideo();
        // Sin vídeo cargado: si el servidor la vuelve a empezar (🔁, FR-058), se cargará entonces desde el principio.
        cargado.current = null;
        siguienteRef.current(sonando.id);
        return;
      }
      const desde = transcurrido > 0 ? transcurrido : 0;
      yt.loadVideoById({ videoId: sonando.youtubeId, startSeconds: desde });
      // Si el navegador no deja empezar con sonido sin un toque, lo detecta el vigilante de abajo.
      return;
    }
    cargado.current = null;
    yt.stopVideo();
    if (hayCola) siguienteRef.current();
  }, [listo, sonando, hayCola, parado]);

  // FR-058: si la misma canción cambia de inicio en el servidor (↺ desde el principio, o 🔁 al repetirse),
  // el vídeo salta a ese segundo. Los avisos de pausa del propio reproductor apenas lo mueven y no hacen saltar.
  const inicioVisto = useRef<string | null>(null);
  useEffect(() => {
    const yt = reproductor.current;
    const marca = sonando ? `${sonando.id}|${sonando.inicio}` : null;
    if (!listo || !yt || parado || !sonando || cargado.current !== sonando.id) {
      inicioVisto.current = marca;
      return;
    }
    if (marca === inicioVisto.current) return;
    const mismaCancion = inicioVisto.current?.startsWith(`${sonando.id}|`) ?? false;
    inicioVisto.current = marca;
    // Una canción nueva ya la carga «seguir a la cola»: aquí solo se atiende el cambio de inicio de la misma.
    if (!mismaCancion) return;
    if (sonando.pausadaEnS !== null) return;
    const transcurrido = segundoActual(sonando, Date.now()) ?? 0;
    const terminado = yt.getPlayerState() === YT_ESTADO.TERMINADO;
    if (terminado || Math.abs(yt.getCurrentTime() - transcurrido) > 3) {
      yt.seekTo(transcurrido, true);
      yt.playVideo();
    }
  }, [listo, sonando, parado]);

  /**
   * Dice al servidor en qué segundo va el vídeo y si está parado. Parado: la barra de «Sonando ahora»
   * de todos se queda fija en ese segundo. Sonando: la barra sigue desde ahí.
   */
  const enviarPosicion = useCallback(
    (cancion: string, segundos: number, pausada: boolean) => {
      llamar(codigo, { token, dispositivo, accion: "posicion", cancion, segundos, pausada }).catch(() => null);
    },
    [codigo, token, dispositivo],
  );

  // FR-040: al empezar la escucha individual, se apunta en qué segundo iba de verdad el vídeo (en pausa) y se para.
  // Al terminarla, el efecto de «seguir a la cola» la vuelve a cargar desde ese segundo.
  useEffect(() => {
    const yt = reproductor.current;
    if (!listo || !yt || !parado) return;
    // Solo si el vídeo ha llegado a sonar: sin empezar, YouTube no da el segundo real y vale la pausa que ya puso el servidor.
    const e = yt.getPlayerState();
    if (cargado.current && actual.current?.id === cargado.current && (e === YT_ESTADO.SONANDO || e === YT_ESTADO.PAUSADO))
      enviarPosicion(cargado.current, yt.getCurrentTime(), true);
    cargado.current = null;
    yt.stopVideo();
  }, [listo, parado, enviarPosicion]);

  // Vigilante, cada segundo: si hay canción y el vídeo lleva 2 s sin sonar (el navegador no lo deja
  // empezar sin un toque, o se ha pausado), aparece «Pulsa para que empiece a sonar» y se avisa una
  // sola vez al servidor de que está parada en tal segundo. Al volver a sonar se avisa otra vez.
  useEffect(() => {
    if (!listo) return;
    let segundosParado = 0;
    let pausaEnviada = false;
    const id = setInterval(() => {
      const yt = reproductor.current;
      const cancion = actual.current;
      if (!yt || !cancion || cargado.current !== cancion.id) {
        segundosParado = 0;
        pausaEnviada = false;
        return;
      }
      const e = yt.getPlayerState();
      if (e === YT_ESTADO.SONANDO) {
        if (pausaEnviada || cancion.pausadaEnS !== null) enviarPosicion(cancion.id, yt.getCurrentTime(), false);
        segundosParado = 0;
        pausaEnviada = false;
        setBloqueado(false);
        return;
      }
      if (e !== YT_ESTADO.PAUSADO && e !== YT_ESTADO.SIN_EMPEZAR && e !== YT_ESTADO.PREPARADO) return;
      segundosParado += 1;
      if (segundosParado < 2) return;
      setBloqueado(true);
      if (!pausaEnviada && cancion.pausadaEnS === null) {
        // En pausa, YouTube da el segundo exacto; sin empezar aún no, así que se usa el que marca la cola.
        const segundos = e === YT_ESTADO.PAUSADO ? yt.getCurrentTime() : (segundoActual(cancion, Date.now()) ?? 0);
        enviarPosicion(cancion.id, segundos, true);
      }
      pausaEnviada = true;
    }, 1000);
    return () => clearInterval(id);
  }, [listo, enviarPosicion]);

  // Latido: «sigo siendo el reproductor».
  useEffect(() => {
    const latir = async () => {
      const { res, datos } = await llamar(codigo, { token, dispositivo, accion: "latido" }).catch(() => ({ res: null, datos: {} }));
      if (res?.status === 409 || datos.perdido) onCambio();
    };
    latir();
    const id = setInterval(latir, LATIDO_MS);
    return () => clearInterval(id);
  }, [codigo, token, dispositivo, onCambio]);

  /**
   * HU6: pantalla grande. El vídeo no se mueve ni se vuelve a crear (no se corta la música):
   * solo cambia el aspecto del contenedor que lo envuelve, que además se pone a pantalla completa.
   */
  async function entrarPantallaGrande() {
    setGrande(true);
    try {
      await escenario.current?.requestFullscreen?.();
    } catch {
      // Sin Fullscreen API (p. ej. iPhone): se queda ocupando toda la ventana.
    }
  }

  const salirPantallaGrande = useCallback(() => {
    setGrande(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => null);
  }, []);

  useEffect(() => {
    if (!grande) return;
    // Escape sale de la pantalla completa del navegador; aquí se vuelve también a la vista normal.
    const alCambiar = () => {
      if (!document.fullscreenElement) setGrande(false);
    };
    const alPulsar = (e: KeyboardEvent) => e.key === "Escape" && salirPantallaGrande();
    document.addEventListener("fullscreenchange", alCambiar);
    window.addEventListener("keydown", alPulsar);
    return () => {
      document.removeEventListener("fullscreenchange", alCambiar);
      window.removeEventListener("keydown", alPulsar);
    };
  }, [grande, salirPantallaGrande]);

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={escenario}
        // FR-056: en el móvil en vertical, con franja, vídeo arriba y franja debajo; sin franja, el vídeo ocupa toda la pantalla (FR-034).
        className={grande ? `fixed inset-0 z-50 flex bg-fondo ${mostrarFranja ? "vertical-movil:flex-col" : ""}` : "relative"}
        aria-label={grande ? "Pantalla grande" : undefined}
      >
      <div className={grande ? `relative min-w-0 flex-1 bg-black ${mostrarFranja ? "vertical-movil:flex vertical-movil:w-full vertical-movil:flex-col" : ""}` : "relative aspect-video w-full overflow-hidden rounded-[20px] bg-black"}>
        {/* FR-056: en el móvil en vertical, con franja, el vídeo mide todo el ancho y crece para usar el alto que sobra (como mínimo 56,25vw o un 26 % del alto). */}
        <div ref={contenedor} className={`size-full [&_iframe]:block [&_iframe]:size-full ${grande && mostrarFranja ? "vertical-movil:h-auto vertical-movil:min-h-[min(56.25vw,26vh)] vertical-movil:flex-1" : ""}`} />
        {grande && sonando && !parado && <InfoSonando cancion={sonando} nombresOcultos={nombresOcultos} debajo={mostrarFranja} />}
        {grande && !mostrarFranja && (
          // FR-034: sin franja, el vídeo ocupa toda la pantalla (YouTube lo encaja sin estirarlo, con bandas negras
          // si la pantalla no es 16:9). Quedan «Siguiente» y «Salir» en una esquina, pequeños y semitransparentes:
          // no se esconden solos porque el ratón sobre el vídeo de YouTube no se puede detectar y se perderían.
          <div className="absolute right-4 top-14 z-10 flex gap-2 opacity-60 transition-opacity hover:opacity-100 focus-within:opacity-100">
            {onReiniciar && sonando && (
              <button
                type="button"
                onClick={onReiniciar}
                disabled={saltando}
                className="flex h-11 items-center gap-1.5 rounded-xl bg-black/70 px-3.5 text-sm font-semibold disabled:opacity-60"
              >
                <span aria-hidden="true">↺</span> Al inicio
              </button>
            )}
            {onRepetir && sonando && (
              <button
                type="button"
                onClick={() => onRepetir(!sonando.repetir)}
                disabled={saltando}
                aria-pressed={sonando.repetir ?? false}
                className={`flex h-11 items-center gap-1.5 rounded-xl bg-black/70 px-3.5 text-sm font-semibold disabled:opacity-60 ${sonando.repetir ? "text-acento" : ""}`}
              >
                <span aria-hidden="true">🔁</span> {sonando.repetir ? "No repetir" : "Repetir"}
              </button>
            )}
            {onSaltar && sonando && (
              <button
                type="button"
                onClick={onSaltar}
                disabled={saltando}
                aria-label="Pasar a la siguiente canción"
                className="flex h-11 items-center gap-2 rounded-xl bg-black/70 px-3.5 text-sm font-semibold disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M5 5.5v13a1 1 0 0 0 1.5.86L16 13.7V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.3L6.5 4.64A1 1 0 0 0 5 5.5Z" />
                </svg>
                {saltando ? "Pasando…" : "Siguiente"}
              </button>
            )}
            <button
              type="button"
              onClick={salirPantallaGrande}
              aria-label="Salir de la pantalla grande"
              className="flex h-11 items-center gap-2 rounded-xl bg-black/70 px-3.5 text-sm font-semibold"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
              </svg>
              Salir
            </button>
          </div>
        )}
        {parado && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-superficie px-6 text-center">
            <p className={`font-display font-bold ${grande ? "text-6xl vertical-movil:text-2xl horizontal-bajo:text-4xl" : "text-xl"}`}>Escucha individual</p>
            <p className={grande ? "mt-3 text-2xl text-suave vertical-movil:mt-1 vertical-movil:text-sm horizontal-bajo:text-lg" : "text-sm text-suave"}>
              Cada uno escucha la lista en su móvil. {grande ? "Escanea el QR y añade tus canciones." : "Aquí no suena nada hasta que se desactive."}
            </p>
          </div>
        )}
        {!sonando && !parado && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-superficie px-6 text-center">
            <p className={`font-display font-bold ${grande ? "text-6xl vertical-movil:text-2xl horizontal-bajo:text-4xl" : "text-xl"}`}>Añade una canción</p>
            <p className={grande ? "mt-3 text-2xl text-suave vertical-movil:mt-1 vertical-movil:text-sm horizontal-bajo:text-lg" : "text-sm text-suave"}>
              {grande ? "Escanea el código QR y pon la primera." : "En cuanto entre una en la cola, sonará aquí."}
            </p>
          </div>
        )}
        {bloqueado && sonando && !parado && (
          <button
            type="button"
            onClick={() => {
              const yt = reproductor.current;
              if (!yt) return;
              // Se sigue desde el segundo que marca la cola, para que vídeo y «Sonando ahora» vayan a la par.
              const transcurrido = segundoActual(sonando, Date.now()) ?? 0;
              if (sonando.duracionS > 0 && transcurrido >= sonando.duracionS - 3) {
                yt.stopVideo();
                siguienteRef.current(sonando.id);
              } else {
                if (transcurrido > 0 && Math.abs(yt.getCurrentTime() - transcurrido) > 2) yt.seekTo(transcurrido, true);
                yt.playVideo();
              }
              setBloqueado(false);
            }}
            className={`absolute inset-0 z-20 flex items-center justify-center bg-black/70 font-display font-bold ${grande ? "text-4xl vertical-movil:text-xl horizontal-bajo:text-2xl" : "text-lg"}`}
          >
            Pulsa para que empiece a sonar
          </button>
        )}
      </div>
      {grande && mostrarFranja && (
        <LateralPantallaGrande
          codigo={codigo}
          proximas={proximas}
          nombresOcultos={nombresOcultos}
          entradaBloqueada={entradaBloqueada}
          topRanking={topRanking}
          onSalir={salirPantallaGrande}
          onSaltar={onSaltar && sonando ? onSaltar : undefined}
          onReiniciar={onReiniciar && sonando ? onReiniciar : undefined}
          onRepetir={onRepetir && sonando ? () => onRepetir(!sonando.repetir) : undefined}
          repetir={sonando?.repetir ?? false}
          saltando={saltando}
        />
      )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-tenue">Este dispositivo es el reproductor de la sala.</p>
        <div className="flex flex-wrap gap-2">
          {onSaltar && sonando && (
            <button
              type="button"
              onClick={onSaltar}
              disabled={saltando}
              aria-label="Pasar a la siguiente canción"
              className="flex min-h-11 items-center gap-2 rounded-xl border border-borde px-4 text-base font-medium disabled:opacity-60"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M5 5.5v13a1 1 0 0 0 1.5.86L16 13.7V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.3L6.5 4.64A1 1 0 0 0 5 5.5Z" />
                </svg>
              {saltando ? "Pasando…" : "Siguiente"}
            </button>
          )}
          <button
            type="button"
            onClick={entrarPantallaGrande}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-borde px-4 text-base font-medium"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
            Pantalla grande
          </button>
        </div>
      </div>
      {fallo && (
        <p role="alert" className="text-sm text-acento">
          {fallo}
        </p>
      )}
    </div>
  );
}

/** Pantalla grande: título grande, quién la puso y barra de progreso, sobre el vídeo (diseño, pantalla 5). */
/** `debajo`: en el móvil en vertical (FR-056), con franja, va debajo del vídeo y no encima. */
function InfoSonando({ cancion, nombresOcultos, debajo }: { cancion: CancionCola; nombresOcultos: boolean; debajo: boolean }) {
  // Como antes: si no se sabe quién la puso, no se dice nada.
  // FR-047: las aleatorias (sin autor) dicen «Gramola».
  const quien =
    (cancion.aliasAnadidaPor || cancion.anadidaPor === null) &&
    textoAutor(cancion.anadidaPor, cancion.aliasAnadidaPor, { yoId: null, veNombres: !nombresOcultos });
  const ahora = useAhora(1000);
  const transcurrido = segundoActual(cancion, ahora);
  return (
    <div className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-12 pb-10 pt-24 vertical-movil:gap-1 vertical-movil:px-4 vertical-movil:pb-3 ${debajo ? "vertical-movil:static vertical-movil:bg-none vertical-movil:pt-3" : "vertical-movil:pt-10"} horizontal-bajo:gap-1 horizontal-bajo:px-6 horizontal-bajo:pb-5 horizontal-bajo:pt-12`}>
      <span className="text-lg font-semibold uppercase tracking-[3px] text-acento vertical-movil:text-[11px] horizontal-bajo:text-sm">Sonando ahora</span>
      <p className="line-clamp-2 font-display text-6xl font-bold leading-tight tracking-tight vertical-movil:text-xl horizontal-bajo:text-3xl">{cancion.titulo}</p>
      <p className="text-2xl text-texto/85 vertical-movil:truncate vertical-movil:text-sm horizontal-bajo:text-base">
        {cancion.canal}
        {quien && (
          <>
            {" · la puso "}
            <span className="font-semibold text-texto">{quien}</span>
          </>
        )}
      </p>
      {transcurrido !== null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20 vertical-movil:mt-1 horizontal-bajo:mt-2">
          <div className="h-full rounded-full bg-acento" style={{ width: `${(transcurrido / cancion.duracionS) * 100}%` }} />
        </div>
      )}
    </div>
  );
}

/** Pantalla grande: QR para unirse, código y las 3 siguientes (FR-013), en directo. */
function LateralPantallaGrande({
  codigo,
  proximas,
  nombresOcultos,
  entradaBloqueada,
  topRanking,
  onSalir,
  onSaltar,
  onReiniciar,
  onRepetir,
  repetir,
  saltando,
}: {
  codigo: string;
  proximas: CancionCola[];
  nombresOcultos: boolean;
  entradaBloqueada: boolean;
  topRanking: PuestoRanking[] | null;
  onSalir: () => void;
  /** Solo anfitrión y admins, y solo mientras suena algo. */
  onSaltar?: () => void;
  /** FR-058: ↺ y 🔁, encima de «Siguiente» y «Salir». */
  onReiniciar?: () => void;
  onRepetir?: () => void;
  repetir: boolean;
  saltando?: boolean;
}) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    // La librería del QR se descarga solo al abrir la pantalla grande.
    import("qrcode").then(({ default: QRCode }) =>
      QRCode.toDataURL(`${window.location.origin}/sala/${codigo}`, {
        margin: 1,
        width: 640,
        color: { dark: "#0E0D12", light: "#FFFFFF" },
      }).then(setQr),
    );
  }, [codigo]);

  return (
    <aside className="order-first flex w-[min(34vw,460px)] shrink-0 flex-col gap-[3vh] overflow-hidden bg-[#0A090D] px-10 py-[4vh] vertical-movil:order-none vertical-movil:min-h-0 vertical-movil:w-full vertical-movil:flex-initial vertical-movil:gap-[min(1rem,2vh)] vertical-movil:px-5 vertical-movil:py-[min(1rem,2vh)] horizontal-bajo:gap-2.5 horizontal-bajo:px-5 horizontal-bajo:py-3">
      {entradaBloqueada ? (
        <div className="flex flex-col items-center gap-[1.5vh] text-center">
          <h2 className="font-display text-[clamp(1.5rem,4.5vh,2.25rem)] font-bold leading-tight">Entrada cerrada</h2>
          <p className="text-[clamp(1rem,2.8vh,1.25rem)] text-suave">Para entrar, pide un pase al anfitrión.</p>
        </div>
      ) : (
        // FR-056: en el móvil, el QR va a la izquierda del título y del código, en una rejilla de dos columnas.
        <div className="flex flex-col items-center gap-[2.5vh] text-center vertical-movil:grid vertical-movil:grid-cols-[auto_1fr] vertical-movil:gap-x-4 vertical-movil:gap-y-1 vertical-movil:text-left horizontal-bajo:grid horizontal-bajo:grid-cols-[auto_1fr] horizontal-bajo:gap-x-3 horizontal-bajo:gap-y-0.5 horizontal-bajo:text-left">
          <h2 className="font-display text-[clamp(1.5rem,4.5vh,2.25rem)] font-bold leading-tight vertical-movil:self-end vertical-movil:text-xl horizontal-bajo:self-end horizontal-bajo:text-lg">Escanea y pon tu canción</h2>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt={`QR para entrar en la sala ${codigo}`} className="aspect-square w-full max-w-[min(320px,28vh)] rounded-3xl bg-white p-3 vertical-movil:order-first vertical-movil:row-span-2 vertical-movil:w-[min(7rem,12vh)] vertical-movil:max-w-none vertical-movil:rounded-2xl vertical-movil:p-2 horizontal-bajo:order-first horizontal-bajo:row-span-2 horizontal-bajo:w-24 horizontal-bajo:max-w-none horizontal-bajo:rounded-xl horizontal-bajo:p-1.5" />
          ) : (
            <div className="aspect-square w-full max-w-[min(320px,28vh)] rounded-3xl bg-borde vertical-movil:order-first vertical-movil:row-span-2 vertical-movil:w-[min(7rem,12vh)] vertical-movil:max-w-none horizontal-bajo:order-first horizontal-bajo:row-span-2 horizontal-bajo:w-24 horizontal-bajo:max-w-none" />
          )}
          <p className="text-[clamp(1rem,2.8vh,1.25rem)] text-suave vertical-movil:self-start vertical-movil:text-base horizontal-bajo:self-start horizontal-bajo:text-sm">
            o entra con el código <span className="font-display font-bold tracking-[4px] text-texto">{codigo}</span>
          </p>
        </div>
      )}
      {/* La lista cede sitio si la pantalla es baja: los botones de abajo siempre caben. */}
      <div className="flex min-h-0 flex-1 flex-col gap-[1.5vh] overflow-hidden vertical-movil:flex-initial">
        <h3 className="text-[clamp(0.8rem,2.2vh,1rem)] font-semibold uppercase tracking-[3px] text-suave">A continuación</h3>
        {proximas.length === 0 ? (
          <p className="text-xl text-tenue">La cola está vacía.</p>
        ) : (
          <ol className="flex flex-col gap-[2vh] vertical-movil:gap-2 horizontal-bajo:gap-1">
            {proximas.map((c, i) => (
              <li key={c.id} className="flex items-baseline gap-4">
                <span className="font-display text-[clamp(1.125rem,3.3vh,1.5rem)] font-bold text-acento vertical-movil:text-lg horizontal-bajo:text-base">{i + 1}</span>
                <div className="min-w-0">
                  <p className="truncate text-[clamp(1.125rem,3.3vh,1.5rem)] font-semibold vertical-movil:text-lg horizontal-bajo:text-base">{c.titulo}</p>
                  {(c.anadidaPor === null || (!nombresOcultos && c.aliasAnadidaPor)) && (
                    <p className="truncate text-[clamp(0.875rem,2.5vh,1.125rem)] text-tenue vertical-movil:text-sm horizontal-bajo:text-xs">la puso {c.anadidaPor === null ? "Gramola" : c.aliasAnadidaPor}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      {/* FR-051: el top 3 de quién pone más canciones, en una sola fila compacta para no quitarle sitio a la lista. */}
      {topRanking && topRanking.length > 0 && (
        <div className="flex shrink-0 flex-col gap-[0.8vh]">
          <h3 className="text-[clamp(0.7rem,1.8vh,0.875rem)] font-semibold uppercase tracking-[3px] text-suave">🏆 Top 3</h3>
          <ol className="flex gap-3">
            {topRanking.map((p, i) => (
              <li key={p.id} className="flex min-w-0 flex-1 items-baseline gap-1.5 text-[clamp(0.875rem,2.3vh,1.125rem)]">
                <span aria-label={`Puesto ${i + 1}`}>{MEDALLAS[i]}</span>
                <span className="min-w-0 truncate font-semibold">{p.alias}</span>
                <span className="shrink-0 font-display font-bold text-acento">{p.canciones}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {/* Abajo del todo, en la franja: no tapan el vídeo. */}
      {(onReiniciar || onRepetir) && (
        <div className="flex shrink-0 gap-3">
          {onReiniciar && (
            <button
              type="button"
              onClick={onReiniciar}
              disabled={saltando}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-borde text-sm font-semibold disabled:opacity-60"
            >
              <span aria-hidden="true">↺</span> Al inicio
            </button>
          )}
          {onRepetir && (
            <button
              type="button"
              onClick={onRepetir}
              disabled={saltando}
              aria-pressed={repetir}
              className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border text-sm font-semibold disabled:opacity-60 ${repetir ? "border-acento text-acento" : "border-borde"}`}
            >
              <span aria-hidden="true">🔁</span> {repetir ? "No repetir" : "Repetir"}
            </button>
          )}
        </div>
      )}
      <div className="flex shrink-0 gap-3">
        {onSaltar && (
          <button
            type="button"
            onClick={onSaltar}
            disabled={saltando}
            aria-label="Pasar a la siguiente canción"
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-borde text-base font-semibold disabled:opacity-60"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M5 5.5v13a1 1 0 0 0 1.5.86L16 13.7V18a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v4.3L6.5 4.64A1 1 0 0 0 5 5.5Z" />
            </svg>
            {saltando ? "Pasando…" : "Siguiente"}
          </button>
        )}
        <button
          type="button"
          onClick={onSalir}
          aria-label="Salir de la pantalla grande"
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-borde text-base font-semibold"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
          </svg>
          Salir
        </button>
      </div>
    </aside>
  );
}
