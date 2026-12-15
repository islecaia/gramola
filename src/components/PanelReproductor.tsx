"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { claseBotonPrincipal, claseBotonSecundario } from "./estilos";
import { useAhora } from "@/lib/useAhora";
import { idDispositivo } from "@/lib/useEstadoReproductor";
import { LATIDO_MS, REPRODUCTOR_CADUCA_MS, type CancionCola, type EstadoReproductor, type Participante } from "@/lib/tipos";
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
  onCambio: () => void;
  onSesionCaducada: () => void;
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
          {yo.rol === "host" && (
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
function Reproductor({ codigo, token, sonando, hayCola, onCambio, onSesionCaducada, dispositivo }: Props & { dispositivo: string }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const reproductor = useRef<ReproductorYT | null>(null);
  const [listo, setListo] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const [fallo, setFallo] = useState("");
  const pidiendo = useRef(false);
  const actual = useRef<CancionCola | null>(sonando);
  const cargado = useRef<string | null>(null);

  useEffect(() => {
    actual.current = sonando;
  }, [sonando]);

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
            onReady: () => setListo(true),
            onStateChange: (e) => {
              if (e.data === YT_ESTADO.SONANDO) setBloqueado(false);
              if (e.data === YT_ESTADO.TERMINADO && actual.current) siguienteRef.current(actual.current.id);
            },
            onError: (e) => {
              if (actual.current) siguienteRef.current(actual.current.id, motivoErrorYT(e.data));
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
    if (!listo || !yt) return;
    if (sonando) {
      if (cargado.current === sonando.id) return;
      cargado.current = sonando.id;
      // Al recargar la página, se retoma por donde iba.
      const transcurrido = sonando.inicio ? Math.floor((Date.now() - new Date(sonando.inicio).getTime()) / 1000) : 0;
      const desde = sonando.duracionS > 0 && transcurrido > 0 && transcurrido < sonando.duracionS - 5 ? transcurrido : 0;
      yt.loadVideoById({ videoId: sonando.youtubeId, startSeconds: desde });
      // Si el navegador no deja empezar con sonido sin un toque, se pide uno.
      const t = setTimeout(() => {
        const e = yt.getPlayerState();
        if (e === YT_ESTADO.SIN_EMPEZAR || e === YT_ESTADO.PREPARADO) setBloqueado(true);
      }, 3000);
      return () => clearTimeout(t);
    }
    cargado.current = null;
    yt.stopVideo();
    if (hayCola) siguienteRef.current();
  }, [listo, sonando, hayCola]);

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

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-black">
        <div ref={contenedor} className="size-full" />
        {!sonando && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-superficie px-6 text-center">
            <p className="font-display text-xl font-bold">Añade una canción</p>
            <p className="text-sm text-suave">En cuanto entre una en la cola, sonará aquí.</p>
          </div>
        )}
        {bloqueado && sonando && (
          <button
            type="button"
            onClick={() => {
              reproductor.current?.playVideo();
              setBloqueado(false);
            }}
            className="absolute inset-0 flex items-center justify-center bg-black/70 font-display text-lg font-bold"
          >
            Pulsa para que empiece a sonar
          </button>
        )}
      </div>
      <p className="text-[13px] text-tenue">Este dispositivo es el reproductor de la sala.</p>
      {fallo && (
        <p role="alert" className="text-sm text-acento">
          {fallo}
        </p>
      )}
    </div>
  );
}
