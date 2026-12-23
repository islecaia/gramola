"use client";

import { useState } from "react";
import { claseInput } from "./estilos";
import {
  BLOQUE_MAX,
  BLOQUE_MIN,
  ESTILO_OTROS,
  MAX_ESTILOS,
  MAX_NOMBRE_ESTILO,
  colorEstilo,
  normalizarNombre,
  validarListaEstilos,
  type Bloque,
  type Estilo,
} from "@/lib/estilos";
import { puede } from "@/lib/permisos";
import type { AjustesSala, Participante } from "@/lib/tipos";

type AlError = (datos: { error?: string; tokenInvalido?: boolean }, porDefecto: string) => void;

interface Props {
  codigo: string;
  token: string;
  yo: Participante;
  ajustes: AjustesSala | null;
  estilos: Estilo[] | null;
  /** Canciones que esperan en cada estilo. */
  enCola: { estiloId: string | null }[];
  /** La cola en bloques, tal como va a sonar (null si el modo está desactivado). */
  bloques: Bloque<unknown>[] | null;
  onAviso: (t: string) => void;
  onError: AlError;
}

/**
 * HU9: «Modo por estilos» (pantalla 6 del diseño). Activar el modo (FR-024), canciones por bloque (FR-027)
 * y lista y orden de rotación de los estilos (FR-026). Un invitado lo ve pero no lo cambia.
 */
export default function ModoEstilos({ codigo, token, yo, ajustes, estilos, enCola, bloques, onAviso, onError }: Props) {
  const [guardando, setGuardando] = useState(false);
  // Borrador de la lista de estilos hasta pulsar «Guardar». Null = igual que en la sala.
  const [borrador, setBorrador] = useState<{ id: string | null; nombre: string }[] | null>(null);
  const [nuevo, setNuevo] = useState("");
  const puedeCambiar = puede(yo.rol, "cambiarAjustes");

  if (!ajustes || !estilos) return <p className="text-sm text-tenue">Cargando estilos…</p>;

  const lista = borrador ?? estilos.map((e) => ({ id: e.id as string | null, nombre: e.nombre }));
  const enColaPorEstilo = (id: string | null) => (id ? enCola.filter((c) => c.estiloId === id).length : 0);
  const estiloDe = (id: string | null) => estilos.find((e) => e.id === id);

  async function guardar(cambios: Record<string, unknown>, porDefecto: string) {
    setGuardando(true);
    onAviso("");
    try {
      const res = await fetch(`/api/salas/${codigo}/estilos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...cambios }),
      });
      const datos = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError(datos, porDefecto);
        return false;
      }
      return true;
    } catch {
      onAviso("No hay conexión: no se ha guardado.");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  function mover(i: number, paso: -1 | 1) {
    const copia = [...lista];
    [copia[i], copia[i + paso]] = [copia[i + paso], copia[i]];
    setBorrador(copia);
  }

  function anadir(e: React.FormEvent) {
    e.preventDefault();
    const nombre = nuevo.replace(/\s+/g, " ").trim();
    if (!nombre) return;
    if (lista.some((x) => normalizarNombre(x.nombre) === normalizarNombre(nombre))) {
      onAviso(`«${nombre}» ya está en la lista.`);
      return;
    }
    // Los nuevos van antes de «Otros», que suele cerrar la rotación.
    const iOtros = lista.findIndex((x) => normalizarNombre(x.nombre) === normalizarNombre(ESTILO_OTROS));
    const copia = [...lista];
    copia.splice(iOtros === -1 ? copia.length : iOtros, 0, { id: null, nombre });
    setBorrador(copia);
    setNuevo("");
    onAviso("");
  }

  async function guardarLista() {
    const valida = validarListaEstilos(lista);
    if (!valida.ok) {
      onAviso(valida.mensaje);
      return;
    }
    if (await guardar({ estilos: valida.estilos }, "No se pudo guardar la lista de estilos.")) setBorrador(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col rounded-[20px] bg-superficie px-4">
        <div className="flex items-center justify-between gap-3 border-b border-borde/60 py-3">
          <div>
            <p className="font-semibold">Agrupar por estilo</p>
            <p className="text-[13px] text-tenue">Suenan en bloques que van rotando</p>
          </div>
          {puedeCambiar ? (
            <button
              type="button"
              role="switch"
              aria-checked={ajustes.modoEstilos}
              aria-label="Modo por estilos"
              disabled={guardando}
              onClick={() => guardar({ activo: !ajustes.modoEstilos }, "No se pudo cambiar el modo por estilos.")}
              className={`relative h-11 w-[66px] shrink-0 rounded-full p-1.5 transition-colors disabled:opacity-60 ${ajustes.modoEstilos ? "bg-acento" : "bg-borde"}`}
            >
              <span
                className={`block size-8 rounded-full bg-white transition-transform ${ajustes.modoEstilos ? "translate-x-[22px]" : ""}`}
                aria-hidden="true"
              />
            </button>
          ) : (
            <span className="text-sm font-semibold text-suave">{ajustes.modoEstilos ? "Activado" : "Desactivado"}</span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <p className="font-semibold">Canciones por bloque</p>
          {puedeCambiar ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Una canción menos por bloque"
                disabled={guardando || ajustes.tamanoBloque <= BLOQUE_MIN}
                onClick={() => guardar({ tamanoBloque: ajustes.tamanoBloque - 1 }, "No se pudo cambiar el tamaño del bloque.")}
                className="flex size-11 items-center justify-center rounded-xl border border-borde text-xl disabled:opacity-40"
              >
                −
              </button>
              <span className="w-8 text-center font-display text-2xl font-bold" aria-live="polite">
                {ajustes.tamanoBloque}
              </span>
              <button
                type="button"
                aria-label="Una canción más por bloque"
                disabled={guardando || ajustes.tamanoBloque >= BLOQUE_MAX}
                onClick={() => guardar({ tamanoBloque: ajustes.tamanoBloque + 1 }, "No se pudo cambiar el tamaño del bloque.")}
                className="flex size-11 items-center justify-center rounded-xl border border-borde text-xl disabled:opacity-40"
              >
                +
              </button>
            </div>
          ) : (
            <span className="font-display text-2xl font-bold">{ajustes.tamanoBloque}</span>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="font-display text-base font-bold">Orden de rotación</h3>
          {puedeCambiar && <span className="text-[13px] text-tenue">Usa las flechas para reordenar.</span>}
        </div>
        <ol className="flex flex-col gap-2">
          {lista.map((e, i) => {
            const estilo = estiloDe(e.id);
            const esOtros = normalizarNombre(e.nombre) === normalizarNombre(ESTILO_OTROS);
            const n = enColaPorEstilo(e.id);
            return (
              <li key={e.id ?? `nuevo-${e.nombre}`} className="flex min-h-12 items-center gap-2 rounded-[14px] bg-superficie py-1 pl-4 pr-1">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: esOtros ? colorEstilo(undefined) : colorEstilo(estilo ?? { id: "", nombre: e.nombre, posicion: i }) }}
                  aria-hidden="true"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{e.nombre}</span>
                  <span className="text-[13px] text-tenue">{e.id ? `${n} en cola` : "nuevo"}</span>
                </span>
                {puedeCambiar && (
                  <>
                    <button
                      type="button"
                      aria-label={`Subir ${e.nombre}`}
                      disabled={i === 0}
                      onClick={() => mover(i, -1)}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-suave disabled:opacity-30"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="m6 15 6-6 6 6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      aria-label={`Bajar ${e.nombre}`}
                      disabled={i === lista.length - 1}
                      onClick={() => mover(i, 1)}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-suave disabled:opacity-30"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      aria-label={esOtros ? "«Otros» no se puede quitar" : `Quitar ${e.nombre}`}
                      disabled={esOtros}
                      onClick={() => setBorrador(lista.filter((_, j) => j !== i))}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-suave disabled:opacity-0"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ol>

        {puedeCambiar && lista.length < MAX_ESTILOS && (
          <form onSubmit={anadir} className="flex gap-2">
            <label className="sr-only" htmlFor="nuevo-estilo">
              Nombre del nuevo estilo
            </label>
            <input
              id="nuevo-estilo"
              value={nuevo}
              maxLength={MAX_NOMBRE_ESTILO}
              onChange={(e) => setNuevo(e.target.value)}
              placeholder="Nuevo estilo"
              className={`${claseInput} min-w-0 flex-1`}
            />
            <button
              type="submit"
              disabled={!nuevo.trim()}
              className="h-12 shrink-0 rounded-xl border border-dashed border-borde px-4 text-base font-medium text-suave disabled:opacity-50"
            >
              + Añadir estilo
            </button>
          </form>
        )}

        {borrador && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={guardando}
              onClick={guardarLista}
              className="min-h-11 rounded-xl bg-acento px-5 text-base font-semibold text-acento-tinta disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar estilos"}
            </button>
            <button type="button" onClick={() => setBorrador(null)} className="min-h-11 px-3 text-base font-medium text-suave">
              Deshacer
            </button>
          </div>
        )}
        {borrador && lista.length < estilos.length && (
          <p className="text-[13px] text-tenue">Las canciones de un estilo que quites pasan a «{ESTILO_OTROS}».</p>
        )}
      </section>

      {ajustes.modoEstilos && bloques && <AsiSonara bloques={bloques} estilos={estilos} />}
      {!puedeCambiar && <p className="text-[13px] text-tenue">Solo el anfitrión o un admin pueden cambiarlo.</p>}
    </div>
  );
}

/** «Así sonará»: la primera vuelta de bloques que va a sonar y los estilos que se saltan por estar vacíos. */
function AsiSonara({ bloques, estilos }: { bloques: Bloque<unknown>[]; estilos: Estilo[] }) {
  const vuelta: Bloque<unknown>[] = [];
  const vistos = new Set<string>();
  for (const b of bloques) {
    if (vistos.has(b.estiloId)) break;
    vistos.add(b.estiloId);
    vuelta.push(b);
  }
  const vuelveA = bloques.length > vuelta.length ? estilos.find((e) => e.id === bloques[vuelta.length].estiloId) : undefined;
  const vacios = estilos.filter((e) => !bloques.some((b) => b.estiloId === e.id));

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4">
      <h3 className="text-[13px] font-semibold uppercase tracking-wider text-suave">Así sonará</h3>
      {vuelta.length === 0 ? (
        <p className="text-sm text-tenue">La cola está vacía.</p>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
          {vuelta.map((b, i) => {
            const estilo = estilos.find((e) => e.id === b.estiloId);
            const color = colorEstilo(estilo);
            return (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span className="text-tenue" aria-hidden="true">→</span>}
                <span className="rounded-lg px-2.5 py-1 font-semibold" style={{ color, backgroundColor: `${color}26` }}>
                  {b.canciones.length} {estilo?.nombre ?? ESTILO_OTROS}
                </span>
              </span>
            );
          })}
          {vuelveA && <span className="text-suave">→ vuelve a {vuelveA.nombre}</span>}
        </p>
      )}
      {vacios.length > 0 && (
        <p className="text-[13px] text-tenue">
          {vacios.map((e) => `«${e.nombre}»`).join(", ")} {vacios.length === 1 ? "no tiene canciones y se salta" : "no tienen canciones y se saltan"}.
        </p>
      )}
    </section>
  );
}
