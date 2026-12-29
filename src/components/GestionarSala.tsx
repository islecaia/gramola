"use client";

import { useState } from "react";
import { claseInput } from "./estilos";
import BotonAleatorias from "./BotonAleatorias";
import BotonMezclar from "./BotonMezclar";
import ModoEstilos from "./ModoEstilos";
import type { Bloque, Estilo } from "@/lib/estilos";
import { EXPULSION_MAX, EXPULSION_MIN, EXPULSION_POR_DEFECTO, estaFuera, leerMinutosExpulsion, nombreDuracion } from "@/lib/expulsion";
import { motivoNoCambiarRol, motivoNoExpulsar, motivoNoTraspasar, puede } from "@/lib/permisos";
import { leerCopia } from "@/lib/exportar";
import { mensajeFotosBloqueadas } from "@/lib/fotos";
import { CLAVE_PESTANA, NOMBRE_PESTANA, pestanaInicial, pestanasVisibles, type PestanaGestion } from "@/lib/pestanas-gestion";
import { useAhora } from "@/lib/useAhora";
import { veNombres } from "@/lib/nombres-ocultos";
import { MEDALLAS, type PuestoRanking } from "@/lib/ranking";
import { MENSAJE_RANGO_BLOQUEO, validarDuracionMaxima, validarMinutosBloqueo } from "@/lib/reglas-cola";
import { BLOQUEO_MIN_MAX, DURACION_MAX_POR_DEFECTO_MIN, DURACION_MAX_TOPE_MIN, NOMBRE_ROL, type AjustesSala, type ModoBloqueo, type Participante, type ParticipanteSala, type Rol } from "@/lib/tipos";

interface Props {
  codigo: string;
  token: string;
  yo: Participante;
  participantes: ParticipanteSala[] | null;
  ajustes: AjustesSala | null;
  /** HU9: estilos de la sala, la cola (para contar por estilo) y sus bloques si el modo está activo. */
  estilos: Estilo[] | null;
  enCola: { estiloId: string | null }[];
  bloques: Bloque<unknown>[] | null;
  /** FR-051: quién pone más canciones. */
  ranking: PuestoRanking[];
  onSesionCaducada: () => void;
}

const COLOR_ROL: Record<Rol, string> = { host: "text-acento", admin: "text-[#FFB86B]", guest: "text-tenue" };
const COLORES_AVATAR = ["#5A2A3C", "#2C3A5C", "#4A3326", "#244536", "#3D2D55", "#4D4420"];

async function pedir(url: string, metodo: string, cuerpo: Record<string, unknown>) {
  const res = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const datos = res.status === 204 ? {} : await res.json().catch(() => ({}));
  return { res, datos };
}

/**
 * HU7 y HU8: «Gestionar sala». Todos ven los participantes con su rol (FR-019) y las reglas;
 * solo anfitrión y admins cambian roles y ajustes, y solo el anfitrión quita admins y cierra la sala.
 * Los permisos se comprueban también en el servidor.
 */

export default function GestionarSala({ codigo, token, yo, participantes, ajustes, estilos, enCola, bloques, ranking, onSesionCaducada }: Props) {
  const puedeGestionar = puede(yo.rol, "cambiarAjustes");
  // Se abre en la última pestaña usada en este dispositivo (sin localStorage, en Personas).
  const [pestana, setPestana] = useState<PestanaGestion>(() => {
    try {
      return pestanaInicial(localStorage.getItem(CLAVE_PESTANA), puedeGestionar);
    } catch {
      return "personas";
    }
  });
  const visibles = pestanasVisibles(puedeGestionar);
  const actual = visibles.includes(pestana) ? pestana : "personas";
  const ahora = useAhora(30_000);
  const enLaSala = participantes?.filter((p) => !estaFuera(p, ahora)) ?? null;
  const [aviso, setAviso] = useState("");

  function elegir(p: PestanaGestion) {
    setPestana(p);
    setAviso("");
    try {
      localStorage.setItem(CLAVE_PESTANA, p);
    } catch {
      // Modo privado: no se recuerda, sin más.
    }
  }

  function tratarError(datos: { error?: string; tokenInvalido?: boolean }, porDefecto: string) {
    if (datos.tokenInvalido) onSesionCaducada();
    else setAviso(datos.error ?? porDefecto);
  }

  return (
    <details className="group rounded-[20px] border border-borde">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-lg font-bold">{puedeGestionar ? "Gestionar sala" : "Participantes y reglas"}</span>
        <span className="flex items-center gap-2 text-[13px] text-tenue">
          {enLaSala ? `${enLaSala.length} en la sala` : ""}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="transition-transform group-open:rotate-180" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>

      <div className="flex flex-col gap-4 px-5 pb-5">
        <div role="tablist" className={`grid ${visibles.length === 3 ? "grid-cols-3" : "grid-cols-2"} gap-1 rounded-[14px] bg-superficie p-1`}>
          {visibles.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={actual === p}
              onClick={() => elegir(p)}
              className={`min-h-11 rounded-[10px] text-base font-semibold ${actual === p ? "bg-borde text-texto" : "text-suave"}`}
            >
              {NOMBRE_PESTANA[p]}
            </button>
          ))}
        </div>

        {aviso && (
          <p role="alert" className="text-sm text-acento">
            {aviso}
          </p>
        )}

        {actual === "personas" ? (
          <>
            {/* Primero las opciones de entrada y nombres, después las personas (lo pidió Ismael el 28/12). */}
            <Ajustes parte="personas" codigo={codigo} token={token} yo={yo} ajustes={ajustes} onAviso={setAviso} onError={tratarError} />
            <ListaParticipantes codigo={codigo} token={token} yo={yo} participantes={participantes} onAviso={setAviso} onError={tratarError} />
            {/* FR-051: el ranking completo; con nombres ocultos, solo anfitrión y admins. */}
            {ranking.length > 0 && ajustes && veNombres(yo.rol, ajustes.nombresOcultos) && <ListaRanking ranking={ranking} yo={yo} />}
          </>
        ) : actual === "sala" ? (
          <Ajustes parte="sala" codigo={codigo} token={token} yo={yo} ajustes={ajustes} onAviso={setAviso} onError={tratarError} />
        ) : (
          <>
            {/* FR-047 y FR-049: acciones sobre la cola, arriba de la pestaña Lista (lo pidió Ismael el 28/12). */}
            {(puede(yo.rol, "mezclarCola") || puede(yo.rol, "anadirAleatorias")) && (
              <section className="flex flex-col gap-2 rounded-[20px] bg-superficie p-4">
                <h3 className="font-display text-base font-bold">Cola</h3>
                <div className="flex flex-wrap items-start gap-2">
                  {puede(yo.rol, "anadirAleatorias") && <BotonAleatorias codigo={codigo} token={token} onSesionCaducada={onSesionCaducada} />}
                  {puede(yo.rol, "mezclarCola") && enCola.length >= 2 && (
                    <BotonMezclar
                      codigo={codigo}
                      token={token}
                      n={enCola.length}
                      repartirActivo={ajustes?.repartirTurnos ?? false}
                      onSesionCaducada={onSesionCaducada}
                    />
                  )}
                </div>
              </section>
            )}
            <Ajustes parte="lista" codigo={codigo} token={token} yo={yo} ajustes={ajustes} onAviso={setAviso} onError={tratarError} />
            <ModoEstilos
            codigo={codigo}
            token={token}
            yo={yo}
            ajustes={ajustes}
            estilos={estilos}
            enCola={enCola}
            bloques={bloques}
            onAviso={setAviso}
            onError={tratarError}
          />
          </>
        )}
      </div>
    </details>
  );
}

type AlError = (datos: { error?: string; tokenInvalido?: boolean }, porDefecto: string) => void;

function ListaParticipantes({
  codigo,
  token,
  yo,
  participantes,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  yo: Participante;
  participantes: ParticipanteSala[] | null;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [cambiando, setCambiando] = useState<string | null>(null);
  // HU12: a quién se le están enseñando las opciones de «Sacar de la sala».
  const [eligiendo, setEligiendo] = useState<string | null>(null);
  // FR-042: a quién se le está pidiendo confirmar «Hacer anfitrión».
  const [pasandoA, setPasandoA] = useState<string | null>(null);
  const [minutosTexto, setMinutosTexto] = useState(String(EXPULSION_POR_DEFECTO));
  const minutos = leerMinutosExpulsion(minutosTexto);
  const sumar = (d: number) =>
    setMinutosTexto(String(Math.min(EXPULSION_MAX, Math.max(EXPULSION_MIN, (minutos ?? EXPULSION_POR_DEFECTO) + d))));
  const ahora = useAhora(30_000);

  async function expulsar(p: ParticipanteSala, minutos: number | null | "readmitir") {
    setCambiando(p.id);
    onAviso("");
    try {
      const cuerpo = minutos === "readmitir" ? { token, readmitir: true } : { token, expulsar: { minutos } };
      const { res, datos } = await pedir(`/api/salas/${codigo}/participantes/${p.id}`, "PATCH", cuerpo);
      if (!res.ok) onError(datos, minutos === "readmitir" ? "No se pudo readmitir." : "No se pudo sacar de la sala.");
      else if (minutos !== "readmitir") onAviso(`${p.alias} está fuera de la sala${minutos === null ? "" : ` durante ${nombreDuracion(minutos)}`}. Sus canciones han salido de la cola.`);
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setCambiando(null);
      setEligiendo(null);
    }
  }

  async function hacerAnfitrion(p: ParticipanteSala) {
    setCambiando(p.id);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}/participantes/${p.id}`, "PATCH", { token, anfitrion: true });
      if (!res.ok) onError(datos, "No se pudo pasar el anfitrión.");
      else onAviso(`${p.alias} es ahora el anfitrión. Tú pasas a ser administrador.`);
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setCambiando(null);
      setPasandoA(null);
    }
  }

  async function cambiarRol(p: ParticipanteSala, rol: "admin" | "guest") {
    setCambiando(p.id);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}/participantes/${p.id}`, "PATCH", { token, rol });
      if (!res.ok) onError(datos, "No se pudo cambiar el rol.");
    } catch {
      onAviso("No hay conexión: el rol no ha cambiado.");
    } finally {
      setCambiando(null);
    }
  }

  if (!participantes) return <p className="text-sm text-tenue">Cargando participantes…</p>;

  const fuera = participantes.filter((p) => estaFuera(p, ahora));
  const dentro = participantes.filter((p) => !estaFuera(p, ahora));

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col">
        {dentro.map((p, i) => {
          const soyYo = p.id === yo.id;
          // HU7: el anfitrión y los admins hacen admin a un invitado; solo el anfitrión quita admins.
          const puedeHacerAdmin = !soyYo && p.rol === "guest" && !motivoNoCambiarRol(yo, p, "admin");
          const puedeQuitarAdmin = !soyYo && p.rol === "admin" && !motivoNoCambiarRol(yo, p, "guest");
          // HU12: el anfitrión saca a invitados y admins; un admin, solo a invitados.
          const puedeSacar = !motivoNoExpulsar(yo, p);
          // FR-042: solo el anfitrión, a otra persona que está dentro (la lista «dentro» ya deja fuera a los expulsados).
          const puedePasar = !motivoNoTraspasar(yo, { id: p.id, rol: p.rol, fuera: false });
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-3 border-b border-borde/60 py-2.5 last:border-b-0">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full font-display font-bold"
                style={{ backgroundColor: COLORES_AVATAR[i % COLORES_AVATAR.length] }}
              >
                {p.alias.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {p.alias}
                  {soyYo && " (tú)"}
                </p>
                <p className={`text-[13px] font-semibold ${COLOR_ROL[p.rol]}`}>{NOMBRE_ROL[p.rol]}</p>
              </div>
              {puedeHacerAdmin && (
                <button
                  type="button"
                  disabled={cambiando === p.id}
                  onClick={() => cambiarRol(p, "admin")}
                  className="min-h-11 shrink-0 rounded-xl border border-acento px-3.5 text-sm font-semibold text-acento disabled:opacity-60"
                >
                  Hacer admin
                </button>
              )}
              {puedeQuitarAdmin && (
                <button
                  type="button"
                  disabled={cambiando === p.id}
                  onClick={() => cambiarRol(p, "guest")}
                  className="min-h-11 shrink-0 rounded-xl border border-borde px-3.5 text-sm font-semibold text-suave disabled:opacity-60"
                >
                  Quitar admin
                </button>
              )}
              {puedePasar && pasandoA !== p.id && (
                <button
                  type="button"
                  disabled={cambiando === p.id}
                  onClick={() => {
                    setEligiendo(null);
                    setPasandoA(p.id);
                  }}
                  className="min-h-11 shrink-0 rounded-xl border border-borde px-3.5 text-sm font-semibold text-suave disabled:opacity-60"
                >
                  Hacer anfitrión
                </button>
              )}
              {puedePasar && pasandoA === p.id && (
                <div className="flex w-full flex-wrap items-center gap-2 pl-[52px]" role="group" aria-label={`Pasar el anfitrión a ${p.alias}`}>
                  <p className="w-full text-sm">
                    ¿Pasar el anfitrión a <span className="font-semibold">{p.alias}</span>? Tú pasarás a ser administrador.
                  </p>
                  <button
                    type="button"
                    disabled={cambiando === p.id}
                    onClick={() => hacerAnfitrion(p)}
                    className="min-h-11 rounded-xl bg-acento px-3.5 text-sm font-semibold text-acento-tinta disabled:opacity-60"
                  >
                    Sí, pasarlo
                  </button>
                  <button type="button" disabled={cambiando === p.id} onClick={() => setPasandoA(null)} className="min-h-11 px-2 text-sm font-medium text-suave">
                    Cancelar
                  </button>
                </div>
              )}
              {puedeSacar && eligiendo !== p.id && (
                <button
                  type="button"
                  disabled={cambiando === p.id}
                  onClick={() => {
                  setMinutosTexto(String(EXPULSION_POR_DEFECTO));
                  setPasandoA(null);
                  setEligiendo(p.id);
                }}
                  aria-label={`Sacar a ${p.alias} de la sala`}
                  className="min-h-11 shrink-0 rounded-xl border border-borde px-3.5 text-sm font-semibold text-suave disabled:opacity-60"
                >
                  Expulsar
                </button>
              )}
              {puedeSacar && eligiendo === p.id && (
                <div className="flex w-full flex-wrap items-center gap-2 pl-[52px]" role="group" aria-label={`¿Cuánto tiempo fuera ${p.alias}?`}>
                  <span className="text-[13px] text-tenue">Fuera durante:</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Un minuto menos"
                      onClick={() => sumar(-1)}
                      disabled={minutos !== null && minutos <= EXPULSION_MIN}
                      className="size-11 rounded-xl border border-borde text-lg font-semibold disabled:opacity-40"
                    >
                      −
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Minutos fuera de la sala"
                      value={minutosTexto}
                      onChange={(e) => setMinutosTexto(e.target.value)}
                      className={`${claseInput} h-11 w-16 px-2 text-center`}
                    />
                    <button
                      type="button"
                      aria-label="Un minuto más"
                      onClick={() => sumar(1)}
                      disabled={minutos !== null && minutos >= EXPULSION_MAX}
                      className="size-11 rounded-xl border border-borde text-lg font-semibold disabled:opacity-40"
                    >
                      +
                    </button>
                    <span className="text-sm text-suave">min</span>
                  </div>
                  <button
                    type="button"
                    disabled={cambiando === p.id || minutos === null}
                    onClick={() => minutos !== null && expulsar(p, minutos)}
                    className="min-h-11 rounded-xl bg-acento px-3.5 text-sm font-semibold text-acento-tinta disabled:opacity-60"
                  >
                    Expulsar
                  </button>
                  <button
                    type="button"
                    disabled={cambiando === p.id}
                    onClick={() => expulsar(p, null)}
                    className="min-h-11 rounded-xl border border-acento px-3 text-sm font-semibold text-acento disabled:opacity-60"
                  >
                    Sin límite
                  </button>
                  {minutos === null && (
                    <p className="w-full text-[13px] text-acento">Escribe de {EXPULSION_MIN} a {EXPULSION_MAX} minutos (24 h).</p>
                  )}
                  <button type="button" onClick={() => setEligiendo(null)} className="min-h-11 px-2 text-sm font-medium text-suave">
                    Cancelar
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {fuera.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-[13px] font-semibold uppercase tracking-wider text-suave">Sacados de la sala</h3>
          <ul className="flex flex-col">
            {fuera.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-borde/60 py-2.5 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-suave">{p.alias}</p>
                  <p className="text-[13px] text-tenue">
                    {p.expulsadoHasta
                      ? `Hasta las ${new Date(p.expulsadoHasta).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`
                      : "Sin límite"}
                  </p>
                </div>
                {!motivoNoExpulsar(yo, p) && (
                  <button
                    type="button"
                    disabled={cambiando === p.id}
                    onClick={() => expulsar(p, "readmitir")}
                    className="min-h-11 shrink-0 rounded-xl border border-acento px-3.5 text-sm font-semibold text-acento disabled:opacity-60"
                  >
                    Readmitir
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Ajustes({
  parte,
  codigo,
  token,
  yo,
  ajustes,
  onAviso,
  onError,
}: {
  /** Qué parte de los ajustes enseñar: la de cada pestaña. */
  parte: PestanaGestion;
  codigo: string;
  token: string;
  yo: Participante;
  ajustes: AjustesSala | null;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  // Borrador local: lo que se está editando, hasta pulsar «Guardar». Null = igual que en la sala.
  const [borrador, setBorrador] = useState<{ modo: ModoBloqueo; minutos: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const puedeCambiar = puede(yo.rol, "cambiarAjustes");

  // Solo una vez (en Lista, que es donde están las reglas que todos ven); en las demás pestañas no hace falta avisar.
  if (!ajustes) return parte === "lista" ? <p className="text-sm text-tenue">Cargando ajustes…</p> : null;

  const modo = borrador?.modo ?? ajustes.modoBloqueo;
  const minutosTexto = borrador?.minutos ?? String(ajustes.minutosBloqueo);
  const minutos = Number(minutosTexto);
  const fueraDeRango = modo === "minutes" && validarMinutosBloqueo(minutosTexto) === null;

  function cambiar(nuevo: { modo?: ModoBloqueo; minutos?: string }) {
    setGuardado(false);
    setBorrador({ modo: nuevo.modo ?? modo, minutos: nuevo.minutos ?? minutosTexto });
  }

  async function guardar() {
    // HU8 escenario 4: fuera de rango, se indica el rango permitido.
    if (fueraDeRango) {
      onAviso(MENSAJE_RANGO_BLOQUEO);
      return;
    }
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, modoBloqueo: modo, minutosBloqueo: minutos });
      if (res.ok) {
        setBorrador(null);
        setGuardado(true);
      } else onError(datos, "No se pudieron guardar los ajustes.");
    } catch {
      onAviso("No hay conexión: los ajustes no se han guardado.");
    } finally {
      setGuardando(false);
    }
  }

  async function cerrar() {
    setCerrando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "DELETE", { token });
      if (!res.ok) onError(datos, "No se pudo cerrar la sala.");
      // Si va bien, la sala pasa a «cerrada» por Realtime y todos ven que ha terminado.
    } catch {
      onAviso("No hay conexión: la sala sigue abierta.");
    } finally {
      setCerrando(false);
      setConfirmarCierre(false);
    }
  }

  const textoRegla =
    modo === "permanent"
      ? "Una canción que ya ha sonado no se puede volver a pedir en esta sala."
      : minutos === 0
        ? "Sin bloqueo: una canción puede volver a pedirse en cuanto termine."
        : "Una canción que ya ha sonado no se puede volver a pedir hasta que pase este tiempo.";

  // Pestaña «Personas»: quién entra y qué se ve de cada uno.
  if (parte === "personas")
    return (
      <>
        {puede(yo.rol, "bloquearEntrada") && (
          <BloquearEntrada codigo={codigo} token={token} bloqueada={ajustes.entradaBloqueada} onAviso={onAviso} onError={onError} />
        )}
        {puedeCambiar && <NombresOcultos codigo={codigo} token={token} ocultos={ajustes.nombresOcultos} onAviso={onAviso} onError={onError} />}
      </>
    );

  // Pestaña «Sala»: cómo funciona la fiesta; «Cerrar sala» al final y separado.
  if (parte === "sala")
    return (
      <div className="flex flex-col gap-4">
        {puedeCambiar && <FranjaPantallaGrande codigo={codigo} token={token} mostrar={ajustes.mostrarFranja} onAviso={onAviso} onError={onError} />}
        {puedeCambiar && <RankingPantallaGrande codigo={codigo} token={token} ajustes={ajustes} onAviso={onAviso} onError={onError} />}

        {puedeCambiar && <FotosAPartirDe codigo={codigo} token={token} desde={ajustes.fotosDesde} onAviso={onAviso} onError={onError} />}

        <div className="flex flex-col pt-4">
          {puede(yo.rol, "cerrarSala") &&
            (confirmarCierre ? (
              <div className="flex flex-col gap-3 rounded-[20px] border border-acento/60 p-4">
                <p className="text-sm">¿Cerrar la sala? La música se para y nadie podrá volver a entrar. No se puede deshacer.</p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    disabled={cerrando}
                    onClick={cerrar}
                    className="min-h-11 flex-1 rounded-xl bg-[#FF7A7A] px-4 text-base font-semibold text-acento-tinta disabled:opacity-60"
                  >
                    {cerrando ? "Cerrando…" : "Sí, cerrar"}
                  </button>
                  <button type="button" onClick={() => setConfirmarCierre(false)} className="min-h-11 flex-1 rounded-xl border border-borde px-4 text-base font-semibold">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmarCierre(true)} className="min-h-11 self-center px-4 text-base font-semibold text-[#FF7A7A]">
                Cerrar sala
              </button>
            ))}
        </div>
      </div>
    );

  // Pestaña «Lista»: cómo suena la música (el modo por estilos va detrás, en GestionarSala).
  return (
    <div className="flex flex-col gap-4">
      {puedeCambiar && <RepartirTurnos codigo={codigo} token={token} activo={ajustes.repartirTurnos} onAviso={onAviso} onError={onError} />}

      <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4">
        <h3 className="font-display text-base font-bold">Bloqueo tras sonar</h3>
        {puedeCambiar ? (
          <>
            <div role="radiogroup" aria-label="Tipo de bloqueo" className="grid grid-cols-2 gap-1 rounded-[14px] bg-fondo p-1">
              {(["minutes", "permanent"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={modo === m}
                  onClick={() => cambiar({ modo: m })}
                  className={`min-h-11 rounded-[10px] text-base font-semibold ${modo === m ? "bg-borde text-texto" : "text-suave"}`}
                >
                  {m === "minutes" ? "Por tiempo" : "Definitivo"}
                </button>
              ))}
            </div>
            {modo === "minutes" && (
              <div className="flex flex-col gap-2">
                <label className="flex items-center justify-between gap-3 text-sm text-texto/85">
                  Minutos (0 a {BLOQUEO_MIN_MAX})
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={BLOQUEO_MIN_MAX}
                    value={minutosTexto}
                    onChange={(e) => cambiar({ minutos: e.target.value })}
                    aria-invalid={fueraDeRango}
                    className={`${claseInput} w-24 text-right font-semibold ${fueraDeRango ? "border-acento" : ""}`}
                  />
                </label>
                <input
                  type="range"
                  min={0}
                  max={BLOQUEO_MIN_MAX}
                  step={5}
                  value={Number.isFinite(minutos) ? Math.min(BLOQUEO_MIN_MAX, Math.max(0, minutos)) : 0}
                  onChange={(e) => cambiar({ minutos: e.target.value })}
                  aria-label="Minutos de bloqueo tras sonar"
                  className="h-11 w-full accent-acento"
                />
              </div>
            )}
            <p className="text-[13px] text-tenue">{textoRegla}</p>
            {fueraDeRango && <p className="text-sm text-acento">Tiene que estar entre 0 y {BLOQUEO_MIN_MAX} minutos.</p>}
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={!borrador || guardando}
                onClick={guardar}
                className="min-h-11 rounded-xl bg-acento px-5 text-base font-semibold text-acento-tinta disabled:opacity-50"
              >
                {guardando ? "Guardando…" : "Guardar"}
              </button>
              {guardado && !borrador && <span className="text-sm text-suave">Guardado. Se aplica a las nuevas peticiones.</span>}
            </div>
          </>
        ) : (
          // HU8 escenario 3: un invitado ve las reglas pero no las cambia.
          <>
            <p className="font-semibold">
              {ajustes.modoBloqueo === "permanent"
                ? "Definitivo"
                : ajustes.minutosBloqueo === 0
                  ? "Sin bloqueo"
                  : `${ajustes.minutosBloqueo} min`}
            </p>
            <p className="text-[13px] text-tenue">{textoRegla}</p>
            <p className="text-[13px] text-tenue">Solo el anfitrión o un admin pueden cambiarlo.</p>
          </>
        )}
      </section>

      <DuracionMaxima
        codigo={codigo}
        token={token}
        actual={ajustes.duracionMaximaMin}
        puedeCambiar={puedeCambiar}
        onAviso={onAviso}
        onError={onError}
      />

      {puedeCambiar && (
        <EscuchaIndividualAjuste codigo={codigo} token={token} activa={ajustes.escuchaIndividual} onAviso={onAviso} onError={onError} />
      )}

      {puede(yo.rol, "importar") && <ImportarLista codigo={codigo} token={token} onError={onError} />}
    </div>
  );
}

/** De una fecha ISO al valor de un <input type="datetime-local"> en la hora del dispositivo (AAAA-MM-DDTHH:MM). */
function aHoraLocal(iso: string): string {
  const f = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}T${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

/**
 * FR-043: «Fotos a partir de». Hasta ese día y hora, los invitados no suben fotos (sí las ven y descargan);
 * anfitrión y admins, siempre. Vacío = sin bloqueo.
 */
function FotosAPartirDe({
  codigo,
  token,
  desde,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  desde: string | null;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [texto, setTexto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const ahora = useAhora(30_000);
  const pasada = desde !== null && Date.parse(desde) <= ahora;
  const valor = texto ?? (desde ? aHoraLocal(desde) : "");
  const cambiado = texto !== null && texto !== (desde ? aHoraLocal(desde) : "");

  async function guardar(nuevo: string | null) {
    setGuardando(true);
    onAviso("");
    try {
      // El navegador lee la fecha en su hora local; al servidor llega en ISO (UTC).
      const fotosDesde = nuevo ? new Date(nuevo).toISOString() : null;
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, fotosDesde });
      if (!res.ok) onError(datos, "No se pudo cambiar «Fotos a partir de».");
      else setTexto(null);
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">Fotos a partir de</h3>
        <p className="text-[13px] text-tenue">
          {pasada
            ? "La hora ya ha llegado: todos pueden subir fotos."
            : desde
            ? `${mensajeFotosBloqueadas(desde).replace("Podréis subir fotos a partir del", "Los invitados podrán subir fotos a partir del")}. Tú y los administradores, siempre.`
            : "Sin bloqueo: todos pueden subir fotos ya."}
        </p>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-suave">Día y hora</span>
        <input
          type="datetime-local"
          value={valor}
          onChange={(e) => setTexto(e.target.value)}
          className={`${claseInput} min-h-11`}
        />
      </label>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={guardando || !cambiado || valor === ""}
          onClick={() => guardar(valor)}
          className="min-h-11 flex-1 rounded-xl bg-acento px-4 text-base font-semibold text-acento-tinta disabled:opacity-50"
        >
          {guardando ? "Guardando…" : "Guardar"}
        </button>
        {desde && (
          <button
            type="button"
            disabled={guardando}
            onClick={() => guardar(null)}
            className="min-h-11 flex-1 rounded-xl border border-borde px-4 text-base font-semibold disabled:opacity-50"
          >
            Quitar
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * FR-044: «Repartir turnos». Al activarlo, la cola se reparte por rondas entre quienes añadieron canciones; las nuevas
 * entran en su ronda. Lo que se arrastra se queda donde se suelta, y al desactivarlo la cola se queda como está.
 */
function RepartirTurnos({
  codigo,
  token,
  activo,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  activo: boolean;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [guardando, setGuardando] = useState(false);

  async function cambiar() {
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, repartirTurnos: !activo });
      if (!res.ok) onError(datos, "No se pudo cambiar «Repartir turnos».");
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex items-center justify-between gap-4 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">Repartir turnos</h3>
        <p className="text-[13px] text-tenue">
          {activo
            ? "Suena una canción de cada persona por ronda. Lo que arrastres se queda donde lo sueltes."
            : "Las canciones suenan en el orden de la cola."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-label="Repartir turnos"
        disabled={guardando}
        onClick={cambiar}
        className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${activo ? "bg-acento" : "bg-borde"}`}
      >
        <span className={`block size-8 rounded-full bg-white transition-transform ${activo ? "translate-x-[22px]" : ""}`} />
      </button>
    </section>
  );
}

/**
 * FR-034: enseñar u ocultar en la pantalla grande la franja con el QR y «A continuación». Se guarda al momento
 * y llega por Realtime a la tele, aunque se cambie desde el móvil.
 */
function FranjaPantallaGrande({
  codigo,
  token,
  mostrar,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  mostrar: boolean;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [guardando, setGuardando] = useState(false);

  async function cambiar() {
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, mostrarFranja: !mostrar });
      if (!res.ok) onError(datos, "No se pudo cambiar la pantalla grande.");
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex items-center justify-between gap-4 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">QR y lista en la pantalla grande</h3>
        <p className="text-[13px] text-tenue">
          {mostrar ? "Se ve la franja con el QR y las siguientes canciones." : "Oculta: el vídeo ocupa toda la pantalla."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={mostrar}
        aria-label="Mostrar el QR y la lista en la pantalla grande"
        disabled={guardando}
        onClick={cambiar}
        className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${mostrar ? "bg-acento" : "bg-borde"}`}
      >
        <span className={`block size-8 rounded-full bg-white transition-transform ${mostrar ? "translate-x-[22px]" : ""}`} />
      </button>
    </section>
  );
}

/** FR-051: «Ranking en la pantalla grande». El top 3 va en la franja: sin ella, o con nombres ocultos, no sale. */
function RankingPantallaGrande({
  codigo,
  token,
  ajustes,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  ajustes: AjustesSala;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [guardando, setGuardando] = useState(false);
  const activo = ajustes.mostrarRanking;

  async function cambiar() {
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, mostrarRanking: !activo });
      if (!res.ok) onError(datos, "No se pudo cambiar el ranking de la pantalla grande.");
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  const detalle = !activo
    ? "Oculto: la franja no enseña el top 3."
    : !ajustes.mostrarFranja
      ? "Activado, pero no se ve: la franja con el QR está oculta."
      : ajustes.nombresOcultos
        ? "Activado, pero no se ve: «Nombres ocultos» está activo."
        : "La franja enseña el top 3 de quién pone más canciones.";

  return (
    <section className="flex items-center justify-between gap-4 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">Ranking en la pantalla grande</h3>
        <p className="text-[13px] text-tenue">{detalle}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-label="Mostrar el ranking en la pantalla grande"
        disabled={guardando}
        onClick={cambiar}
        className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${activo ? "bg-acento" : "bg-borde"}`}
      >
        <span className={`block size-8 rounded-full bg-white transition-transform ${activo ? "translate-x-[22px]" : ""}`} />
      </button>
    </section>
  );
}

/** FR-039: «Bloquear entrada». Con ella activa, solo entra alguien nuevo con el enlace con pase de «Invitar». */
function BloquearEntrada({
  codigo,
  token,
  bloqueada,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  bloqueada: boolean;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [guardando, setGuardando] = useState(false);

  async function cambiar() {
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, entradaBloqueada: !bloqueada });
      if (!res.ok) onError(datos, "No se pudo cambiar «Bloquear entrada».");
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex items-center justify-between gap-4 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">Bloquear entrada</h3>
        <p className="text-[13px] text-tenue">
          {bloqueada
            ? "Solo entra alguien nuevo con el enlace con pase de «Invitar». Quien ya está dentro sigue igual."
            : "Cualquiera con el enlace, el QR o el código puede entrar."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={bloqueada}
        aria-label="Bloquear entrada"
        disabled={guardando}
        onClick={cambiar}
        className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${bloqueada ? "bg-acento" : "bg-borde"}`}
      >
        <span className={`block size-8 rounded-full bg-white transition-transform ${bloqueada ? "translate-x-[22px]" : ""}`} />
      </button>
    </section>
  );
}

/** FR-040: «Escucha individual». Con ella activa, cada uno escucha la lista en su dispositivo y la sala se para. */
function EscuchaIndividualAjuste({
  codigo,
  token,
  activa,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  activa: boolean;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [guardando, setGuardando] = useState(false);

  async function cambiar() {
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, escuchaIndividual: !activa });
      if (!res.ok) onError(datos, "No se pudo cambiar «Escucha individual».");
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex items-center justify-between gap-4 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">Escucha individual</h3>
        <p className="text-[13px] text-tenue">
          {activa
            ? "Cada uno escucha la lista en su dispositivo, a su ritmo. La sala no suena; al desactivarla, sigue donde estaba."
            : "La música suena para todos en el reproductor de la sala."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activa}
        aria-label="Escucha individual"
        disabled={guardando}
        onClick={cambiar}
        className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${activa ? "bg-acento" : "bg-borde"}`}
      >
        <span className={`block size-8 rounded-full bg-white transition-transform ${activa ? "translate-x-[22px]" : ""}`} />
      </button>
    </section>
  );
}

/** FR-037: «Nombres ocultos». Con él activo, los invitados no ven quién puso cada canción (salvo las suyas). */
function NombresOcultos({
  codigo,
  token,
  ocultos,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  ocultos: boolean;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [guardando, setGuardando] = useState(false);

  async function cambiar() {
    setGuardando(true);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, nombresOcultos: !ocultos });
      if (!res.ok) onError(datos, "No se pudo cambiar «Nombres ocultos».");
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="flex items-center justify-between gap-4 rounded-[20px] bg-superficie p-4">
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold">Nombres ocultos</h3>
        <p className="text-[13px] text-tenue">
          {ocultos
            ? "Los invitados no ven quién pone cada canción, ni en la pantalla grande. Tú y los admins sí."
            : "Todos ven quién pone cada canción."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={ocultos}
        aria-label="Nombres ocultos"
        disabled={guardando}
        onClick={cambiar}
        className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${ocultos ? "bg-acento" : "bg-borde"}`}
      >
        <span className={`block size-8 rounded-full bg-white transition-transform ${ocultos ? "translate-x-[22px]" : ""}`} />
      </button>
    </section>
  );
}

interface ResumenImportacion {
  anadidas: number;
  saltadas: { titulo: string; motivo: string }[];
  noLeidas: number;
}

/**
 * HU14 / FR-035: importar la copia (.json) de otra sala. Solo anfitrión y admins. Primero se enseña qué entra y qué
 * se salta (el servidor aplica las reglas de siempre); al confirmar, se añaden al final de la cola.
 */
function ImportarLista({ codigo, token, onError }: { codigo: string; token: string; onError: AlError }) {
  const [copia, setCopia] = useState<{ nombre: string; datos: unknown } | null>(null);
  const [incluirSonadas, setIncluirSonadas] = useState(false);
  const [resumen, setResumen] = useState<ResumenImportacion | null>(null);
  const [hecho, setHecho] = useState<ResumenImportacion | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function pedirResumen(datos: unknown, sonadas: boolean, probar: boolean) {
    setTrabajando(true);
    setAviso("");
    try {
      const { res, datos: r } = await pedir(`/api/salas/${codigo}/importar`, "POST", { token, copia: datos, incluirSonadas: sonadas, probar });
      if (!res.ok) {
        if (r.tokenInvalido) onError(r, "No se pudo importar.");
        else setAviso(r.error ?? "No se pudo importar.");
        setResumen(null);
        return;
      }
      if (probar) setResumen(r as ResumenImportacion);
      else {
        setHecho(r as ResumenImportacion);
        setCopia(null);
        setResumen(null);
      }
    } catch {
      setAviso("No hay conexión: no se ha importado nada.");
    } finally {
      setTrabajando(false);
    }
  }

  async function elegirArchivo(archivo: File | undefined) {
    setHecho(null);
    setResumen(null);
    setAviso("");
    if (!archivo) return;
    let datos: unknown;
    try {
      datos = JSON.parse(await archivo.text());
    } catch {
      setAviso("Ese archivo no es una copia de una sala de Gramola.");
      return;
    }
    const leida = leerCopia(datos);
    if (!leida.ok) {
      setAviso(leida.error);
      return;
    }
    setCopia({ nombre: archivo.name, datos });
    await pedirResumen(datos, incluirSonadas, true);
  }

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4">
      <div>
        <h3 className="font-display text-base font-bold">Importar lista</h3>
        <p className="text-[13px] text-tenue">
          Sube la copia (.json) que se exporta desde «A continuación» en otra sala. Sus canciones se añaden al final de la cola, a
          tu nombre.
        </p>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-borde px-4 text-sm font-semibold">
        {copia ? copia.nombre : "Elegir archivo"}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={(e) => {
            elegirArchivo(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={incluirSonadas}
          onChange={(e) => {
            setIncluirSonadas(e.target.checked);
            if (copia) pedirResumen(copia.datos, e.target.checked, true);
          }}
          className="size-4 accent-acento"
        />
        Incluir también las que ya sonaron
      </label>
      {resumen && copia && (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            {resumen.anadidas === 0
              ? "No se añadiría ninguna canción."
              : `Se añadirán ${resumen.anadidas} ${resumen.anadidas === 1 ? "canción" : "canciones"} a la cola.`}
            {resumen.saltadas.length > 0 && ` Se saltan ${resumen.saltadas.length}:`}
          </p>
          {resumen.saltadas.length > 0 && (
            <ul className="max-h-40 overflow-y-auto text-[13px] text-tenue">
              {resumen.saltadas.map((x, i) => (
                <li key={i} className="truncate">
                  «{x.titulo}»: {x.motivo}
                </li>
              ))}
            </ul>
          )}
          {resumen.noLeidas > 0 && <p className="text-[13px] text-tenue">{resumen.noLeidas} no se han podido leer.</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={trabajando || resumen.anadidas === 0}
              onClick={() => pedirResumen(copia.datos, incluirSonadas, false)}
              className="min-h-11 flex-1 rounded-xl bg-acento px-4 text-sm font-semibold text-acento-tinta disabled:opacity-50"
            >
              {trabajando ? "Importando…" : `Importar ${resumen.anadidas}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setCopia(null);
                setResumen(null);
              }}
              className="min-h-11 px-3 text-sm font-medium text-suave"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {hecho && (
        <p role="status" className="text-sm text-[#5FD39A]">
          Añadidas {hecho.anadidas} {hecho.anadidas === 1 ? "canción" : "canciones"} a la cola
          {hecho.saltadas.length > 0 ? `; se han saltado ${hecho.saltadas.length}.` : "."}
        </p>
      )}
      {aviso && <p className="text-sm text-acento">{aviso}</p>}
    </section>
  );
}

/**
 * FR-021: duración máxima de una canción en la sala: de 1 a 180 minutos (10 por defecto) o sin límite.
 * Solo anfitrión y admins la cambian; los demás la ven. Las canciones que ya están en la cola no se tocan.
 */
function DuracionMaxima({
  codigo,
  token,
  actual,
  puedeCambiar,
  onAviso,
  onError,
}: {
  codigo: string;
  token: string;
  actual: number | null;
  puedeCambiar: boolean;
  onAviso: (t: string) => void;
  onError: AlError;
}) {
  const [texto, setTexto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const sinLimite = actual === null;
  const valorTexto = texto ?? String(actual ?? DURACION_MAX_POR_DEFECTO_MIN);
  const minutos = validarDuracionMaxima(valorTexto);
  const cambiado = texto !== null && minutos !== undefined && minutos !== actual;

  async function guardar(valor: number | null) {
    setGuardando(true);
    setGuardado(false);
    onAviso("");
    try {
      const { res, datos } = await pedir(`/api/salas/${codigo}`, "PATCH", { token, duracionMaximaMin: valor });
      if (!res.ok) onError(datos, "No se pudo cambiar la duración máxima.");
      else {
        setTexto(null);
        setGuardado(true);
      }
    } catch {
      onAviso("No hay conexión: no ha cambiado nada.");
    } finally {
      setGuardando(false);
    }
  }

  const sumar = (d: number) => {
    const n = Number.isFinite(Number(valorTexto)) ? Number(valorTexto) : DURACION_MAX_POR_DEFECTO_MIN;
    setTexto(String(Math.min(DURACION_MAX_TOPE_MIN, Math.max(1, Math.round(n) + d))));
    setGuardado(false);
  };

  const resumen = sinLimite ? "Sin límite" : `${actual} min como máximo`;

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold">Duración máxima de una canción</h3>
          <p className="text-[13px] text-tenue">{sinLimite ? "Sin límite: se puede añadir una canción dure lo que dure." : resumen}</p>
        </div>
        {puedeCambiar && (
          <button
            type="button"
            role="switch"
            aria-checked={sinLimite}
            aria-label="Sin límite de duración"
            disabled={guardando}
            onClick={() => guardar(sinLimite ? (minutos ?? DURACION_MAX_POR_DEFECTO_MIN) : null)}
            className="flex shrink-0 items-center gap-2 text-sm font-semibold text-suave disabled:opacity-60"
          >
            Sin límite
            <span className={`relative block h-11 w-[66px] rounded-full p-1.5 transition-colors ${sinLimite ? "bg-acento" : "bg-borde"}`}>
              <span className={`block size-8 rounded-full bg-white transition-transform ${sinLimite ? "translate-x-[22px]" : ""}`} />
            </span>
          </button>
        )}
      </div>
      {puedeCambiar && !sinLimite && (
        <>
          {/* En el móvil, «Guardar» baja a su propia línea (no cabía en la fila); en el ordenador, a la derecha. */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label="Un minuto menos"
              onClick={() => sumar(-1)}
              className="size-11 shrink-0 rounded-xl border border-borde text-lg font-semibold"
            >
              −
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={DURACION_MAX_TOPE_MIN}
                value={valorTexto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setGuardado(false);
                }}
                aria-invalid={minutos === undefined}
                aria-label="Minutos como máximo"
                className={`${claseInput} w-20 text-center font-semibold ${minutos === undefined ? "border-acento" : ""}`}
              />
              min
            </label>
            <button
              type="button"
              aria-label="Un minuto más"
              onClick={() => sumar(1)}
              className="size-11 shrink-0 rounded-xl border border-borde text-lg font-semibold"
            >
              +
            </button>
            <button
              type="button"
              disabled={!cambiado || guardando}
              onClick={() => minutos !== undefined && guardar(minutos)}
              className="min-h-11 w-full rounded-xl bg-acento px-5 lg:ml-auto lg:w-auto text-base font-semibold text-acento-tinta disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
          </div>
          {minutos === undefined && <p className="text-sm text-acento">Tiene que estar entre 1 y {DURACION_MAX_TOPE_MIN} minutos.</p>}
        </>
      )}
      {puedeCambiar && (
        <p className="text-[13px] text-tenue">
          {guardado ? "Guardado. " : ""}Se aplica a las canciones que se añadan a partir de ahora; las que ya están en la cola se quedan.
          Los directos nunca se pueden añadir.
        </p>
      )}
    </section>
  );
}

/** FR-051: el ranking completo, de quien más canciones ha puesto a quien menos. */
function ListaRanking({ ranking, yo }: { ranking: PuestoRanking[]; yo: Participante }) {
  return (
    <section className="flex flex-col gap-2 rounded-[20px] bg-superficie p-4">
      <h3 className="font-display text-base font-bold">🏆 Ranking</h3>
      <ol className="flex flex-col">
        {ranking.map((p, i) => (
          <li key={p.id} className="flex min-h-11 items-center gap-3 border-t border-borde/60 first:border-t-0">
            <span className="w-7 shrink-0 text-center font-display font-bold text-acento">{MEDALLAS[i] ?? i + 1}</span>
            <span className="min-w-0 flex-1 truncate">{p.id === yo.id ? `${p.alias} (tú)` : p.alias}</span>
            <span className="shrink-0 text-[13px] text-tenue">
              {p.canciones} {p.canciones === 1 ? "canción" : "canciones"}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
