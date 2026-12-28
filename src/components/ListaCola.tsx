"use client";

import { useId, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Miniatura from "./Miniatura";
import { colaTrasMoverGrupos, colorEstilo, ordenarPorBloques, type Bloque, type Estilo, type Turno } from "@/lib/estilos";
import { formatoDuracion } from "@/lib/formato";
import BotonVaciar from "./BotonVaciar";
import { textoAutor } from "@/lib/nombres-ocultos";
import { puedeCambiarEstilo } from "@/lib/permisos";
import { vecinasAlSoltar } from "@/lib/reglas-cola";
import type { CancionCola, Participante } from "@/lib/tipos";

/**
 * Empezar a arrastrar (FR-017): con el ratón, pulsando en cualquier parte de la fila o de la cabecera y moviendo;
 * en el móvil, solo desde el asa ≡ (así deslizar el dedo por la lista sigue desplazando la página).
 */
class SensorArrastre extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: ({ nativeEvent: e }: ReactPointerEvent) => {
        if (!e.isPrimary || e.button !== 0) return false;
        // La X y el selector de estilo siguen funcionando con un clic normal.
        if (e.target instanceof Element && e.target.closest("button, select, a, input")) return false;
        if (e.pointerType === "mouse") return true;
        return e.target instanceof Element && e.target.closest("[data-asa]") !== null;
      },
    },
  ];
}

/** Teclado: solo se coge con espacio o Intro sobre la propia fila o cabecera, no sobre la X o el selector. */
class TecladoArrastre extends KeyboardSensor {
  static activators = [
    {
      eventName: "onKeyDown" as const,
      handler: (...args: Parameters<(typeof KeyboardSensor.activators)[number]["handler"]>) =>
        args[0].target === args[0].currentTarget && KeyboardSensor.activators[0].handler(...args),
    },
  ];
}

const CANCION = "c:";
const GRUPO = "g:";

interface Props {
  bloques: Bloque<CancionCola>[];
  /** Con el modo por estilos (HU9 escenario 8): agrupada por bloques con el nombre del estilo. */
  agrupada: boolean;
  estilos: Estilo[];
  /** Cómo va el bloque en curso: si está a medias, su grupo va primero y no se arrastra (sigue al que suena). */
  turno: Turno | null;
  /** Canciones por bloque (FR-027), para enseñar al momento cómo quedan los grupos al soltar. */
  tamanoBloque: number;
  /** FR-044: «Repartir turnos» (para enseñar al momento cómo quedan los bloques al mover un grupo). */
  repartir?: boolean;
  yo: Participante;
  /** FR-037: con «Nombres ocultos», un invitado solo ve «Tú» en las suyas. */
  verNombres: boolean;
  puedeQuitarTodas: boolean;
  /** FR-017: anfitrión y admins pueden arrastrar siempre (con 2 canciones o más). */
  reordenando: boolean;
  onQuitar: (c: CancionCola) => void;
  /** FR-038: solo para anfitrión y admins; hace sonar esta canción ya. */
  onPonerYa?: (c: CancionCola) => void;
  /** FR-040: con la escucha individual, por dónde va este dispositivo y cuáles ya ha escuchado; el ▶ es personal. */
  escucha?: { actual: string | null; escuchadas: ReadonlySet<string>; onEscuchar: (c: CancionCola) => void };
  onCambiarEstilo: (c: CancionCola, estiloId: string) => void;
  onColocar: (c: CancionCola, vecinas: { despuesDe: string | null; antesDe: string | null }) => void;
  /** Toda la cola (ids) en el orden nuevo tras mover un grupo. */
  onMoverGrupos: (orden: string[]) => void;
  /** FR-048: si se ve, «Vaciar» en cada bloque de estilo (anfitrión y admins). */
  vaciar?: { codigo: string; token: string; onSesionCaducada: () => void };
}

/**
 * «A continuación»: la cola en el orden en que va a sonar. Con el modo por estilos, agrupada por bloques y con
 * un selector para cambiar el estilo (FR-025b, FR-029). Anfitrión y admins arrastran siempre las canciones (dentro de su
 * bloque) y los grupos de estilo por su cabecera (mueve sus canciones en la cola, FR-026). También con teclado.
 */
export default function ListaCola(props: Props) {
  const { bloques: bloquesProps, agrupada, estilos, turno, tamanoBloque, repartir = false, reordenando, onColocar, onMoverGrupos } = props;
  // Lo soltado se enseña al momento, hasta que llega la cola nueva por Realtime (entonces cambia la clave).
  const clave = bloquesProps.map((b) => `${b.estiloId}:${b.canciones.map((c) => c.id).join(",")}`).join("|");
  const [optimista, setOptimista] = useState<{ base: string; bloques: Bloque<CancionCola>[] } | null>(null);
  const bloques = optimista?.base === clave ? optimista.bloques : bloquesProps;
  const [activo, setActivo] = useState<{ tipo: string; bloque: number } | null>(null);
  // Id estable entre servidor y navegador (evita el aviso de hidratación de los aria-describedby).
  const idContexto = useId();

  const sensores = useSensors(
    useSensor(SensorArrastre, { activationConstraint: { distance: 4 } }),
    useSensor(TecladoArrastre, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Los grupos que se pueden arrastrar: la primera aparición de cada estilo, salvo el bloque a medias del turno,
  // que va primero porque sigue a la canción que suena.
  const fijoDelante = Boolean(turno?.enBloque && bloques[0]?.estiloId === turno.estiloId);
  const grupos: { indice: number; estiloId: string }[] = [];
  if (agrupada) {
    const vistos = new Set<string>();
    bloques.forEach((b, indice) => {
      if (vistos.has(b.estiloId)) return;
      vistos.add(b.estiloId);
      if (!(fijoDelante && indice === 0)) grupos.push({ indice, estiloId: b.estiloId });
    });
  }
  const esGrupo = new Map(grupos.map((g) => [g.indice, g.estiloId]));

  const nombreEstilo = (id: string) => estilos.find((e) => e.id === id)?.nombre ?? "Otros";
  const nombre = (id: UniqueIdentifier) => {
    const texto = String(id);
    if (texto.startsWith(GRUPO)) return `el grupo ${nombreEstilo(texto.slice(GRUPO.length))}`;
    const cancion = bloques.flatMap((b) => b.canciones).find((c) => c.id === texto.slice(CANCION.length));
    return cancion ? `«${cancion.titulo}»` : "la canción";
  };
  const anuncios: Announcements = {
    onDragStart: ({ active }) => `Has cogido ${nombre(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${nombre(active.id)} está en el sitio de ${nombre(over.id)}.` : `${nombre(active.id)} está fuera de la lista.`),
    onDragEnd: ({ active, over }) => (over ? `Has soltado ${nombre(active.id)} en el sitio de ${nombre(over.id)}.` : `Has soltado ${nombre(active.id)}.`),
    onDragCancel: ({ active }) => `Cancelado. ${nombre(active.id)} vuelve a su sitio.`,
  };

  function alEmpezar({ active }: DragStartEvent) {
    setActivo({ tipo: String(active.id).slice(0, 2), bloque: (active.data.current?.bloque as number) ?? -1 });
  }

  function alSoltar({ active, over }: DragEndEvent) {
    setActivo(null);
    if (!over || active.id === over.id) return;
    const a = String(active.id);
    const o = String(over.id);

    if (a.startsWith(GRUPO) && o.startsWith(GRUPO)) {
      const ids = grupos.map((g) => g.estiloId);
      const indices = grupos.map((g) => g.indice);
      const nuevo = arrayMove(indices, ids.indexOf(a.slice(2)), ids.indexOf(o.slice(2)));
      // Se mueven las canciones de esos grupos en la cola; se enseña al momento cómo quedará.
      const cola = colaTrasMoverGrupos(bloques, nuevo, fijoDelante);
      setOptimista({ base: clave, bloques: ordenarPorBloques(cola, estilos, tamanoBloque, turno, repartir) });
      onMoverGrupos(cola.map((c) => c.id));
      return;
    }

    if (!a.startsWith(CANCION) || !o.startsWith(CANCION)) return;
    const b = active.data.current?.bloque as number;
    if (over.data.current?.bloque !== b) return;
    const bloque = bloques[b];
    const ids = bloque.canciones.map((c) => c.id);
    const nuevo = arrayMove(bloque.canciones, ids.indexOf(a.slice(2)), ids.indexOf(o.slice(2)));
    const cancion = bloque.canciones.find((c) => c.id === a.slice(2))!;
    // La lista que cuenta: toda la cola o, por estilos, todas las de ese estilo (sus bloques, en orden de llegada).
    const relevante = bloques.filter((x) => x.estiloId === bloque.estiloId).flatMap((x) => x.canciones.map((c) => c.id));
    const vecinas = vecinasAlSoltar(relevante, nuevo.map((c) => c.id), cancion.id);
    setOptimista({ base: clave, bloques: bloques.map((x, i) => (i === b ? { ...x, canciones: nuevo } : x)) });
    onColocar(cancion, vecinas);
  }

  // Número de la primera canción de cada bloque (1, 2, 3… seguidos en toda la cola).
  const primeras = bloques.reduce<number[]>((acc, x, i) => [...acc, i === 0 ? 0 : acc[i - 1] + bloques[i - 1].canciones.length], []);
  const secciones = bloques.map((bloque, b) => {
    const primera = primeras[b];
    return (
      <SeccionBloque
        key={esGrupo.has(b) ? `${GRUPO}${bloque.estiloId}` : `fijo-${b}`}
        idOrdenable={esGrupo.has(b) ? `${GRUPO}${bloque.estiloId}` : `x:${b}`}
        indice={b}
        bloque={bloque}
        primeraPosicion={primera}
        arrastrable={reordenando && esGrupo.has(b)}
        bloqueado={activo !== null && activo.tipo !== GRUPO}
        activo={activo}
        {...props}
      />
    );
  });

  return (
    <DndContext
      id={idContexto}
      sensors={sensores}
      collisionDetection={closestCenter}
      onDragStart={alEmpezar}
      onDragEnd={alSoltar}
      onDragCancel={() => setActivo(null)}
      accessibility={{
        announcements: anuncios,
        screenReaderInstructions: {
          draggable:
            "Para mover, pulsa espacio o Intro, usa las flechas arriba y abajo y vuelve a pulsar espacio o Intro para soltar. Escape cancela.",
        },
      }}
    >
      <SortableContext items={grupos.map((g) => `${GRUPO}${g.estiloId}`)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-3">{secciones}</div>
      </SortableContext>
    </DndContext>
  );
}

function SeccionBloque({
  idOrdenable,
  indice,
  bloque,
  primeraPosicion,
  arrastrable,
  bloqueado,
  activo,
  agrupada,
  estilos,
  reordenando,
  vaciar,
  ...resto
}: Props & {
  /** Único en la lista: «g:estilo» si el grupo se puede arrastrar; si no, uno por posición. */
  idOrdenable: string;
  indice: number;
  bloque: Bloque<CancionCola>;
  primeraPosicion: number;
  arrastrable: boolean;
  /** Mientras se arrastra una canción, los grupos no son destino. */
  bloqueado: boolean;
  activo: { tipo: string; bloque: number } | null;
}) {
  const estilo = estilos.find((e) => e.id === bloque.estiloId);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: idOrdenable,
    disabled: { draggable: !arrastrable, droppable: !arrastrable || bloqueado },
  });
  const ids = bloque.canciones.map((c) => `${CANCION}${c.id}`);
  // «Vaciar» en un bloque quita todas las que esperan de ese estilo, también las de sus otros bloques.
  const todasDelEstilo = resto.bloques.filter((x) => x.estiloId === bloque.estiloId).reduce((n, x) => n + x.canciones.length, 0);

  return (
    <section
      ref={arrastrable ? setNodeRef : undefined}
      style={arrastrable ? { transform: CSS.Translate.toString(transform), transition } : undefined}
      aria-label={agrupada ? `Bloque de ${estilo?.nombre ?? "Otros"}` : undefined}
      className={isDragging ? "relative z-10 rounded-xl bg-superficie opacity-90 shadow-lg" : undefined}
    >
      {agrupada && (
        <div className="flex items-start gap-1">
        <h3
          ref={arrastrable ? setActivatorNodeRef : undefined}
          {...(arrastrable ? { ...attributes, ...listeners, "aria-label": `Mover el grupo ${estilo?.nombre ?? "Otros"}` } : {})}
          className={`flex min-h-11 flex-1 items-center gap-2 pb-1 text-[13px] font-semibold uppercase tracking-wider text-suave ${
            arrastrable ? "cursor-grab select-none rounded-lg active:cursor-grabbing" : ""
          }`}
        >
          <span className="size-2.5 rounded-full" style={{ backgroundColor: colorEstilo(estilo) }} aria-hidden="true" />
          {estilo?.nombre ?? "Otros"}
          <span className="font-normal normal-case tracking-normal text-tenue">
            · {bloque.canciones.length} {bloque.canciones.length === 1 ? "canción" : "canciones"}
          </span>
          {arrastrable && <Asa className="ml-auto" />}
        </h3>
          {vaciar && (
            <BotonVaciar
              codigo={vaciar.codigo}
              token={vaciar.token}
              peticion={{ lista: "cola", estiloId: bloque.estiloId }}
              n={todasDelEstilo}
              nombreEstilo={estilo?.nombre ?? null}
              etiqueta={`Vaciar ${estilo?.nombre ?? "Otros"}`}
              onSesionCaducada={vaciar.onSesionCaducada}
            />
          )}
        </div>
      )}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col">
          {bloque.canciones.map((cancion, i) => (
            <FilaCancion
              key={cancion.id}
              cancion={cancion}
              numero={primeraPosicion + i + 1}
              indiceBloque={indice}
              estiloBloque={bloque.estiloId}
              arrastrable={reordenando && bloque.canciones.length > 1}
              soloDestinoDe={activo}
              agrupada={agrupada}
              estilos={estilos}
              {...resto}
            />
          ))}
        </ol>
      </SortableContext>
    </section>
  );
}

function FilaCancion({
  cancion,
  numero,
  indiceBloque,
  estiloBloque,
  arrastrable,
  soloDestinoDe,
  agrupada,
  estilos,
  yo,
  verNombres,
  puedeQuitarTodas,
  onQuitar,
  onPonerYa,
  escucha,
  onCambiarEstilo,
}: Pick<Props, "agrupada" | "estilos" | "yo" | "verNombres" | "puedeQuitarTodas" | "onQuitar" | "onPonerYa" | "escucha" | "onCambiarEstilo"> & {
  cancion: CancionCola;
  numero: number;
  indiceBloque: number;
  estiloBloque: string;
  arrastrable: boolean;
  soloDestinoDe: { tipo: string; bloque: number } | null;
}) {
  // Una canción solo se suelta en su bloque (con el modo por estilos, dentro de su estilo).
  // FR-040: en la escucha individual, cuál suena aquí y cuáles ya se han escuchado en este dispositivo.
  const escuchando = escucha?.actual === cancion.id;
  const escuchada = escucha?.escuchadas.has(cancion.id) ?? false;
  const otroDestino = soloDestinoDe !== null && (soloDestinoDe.tipo !== CANCION || soloDestinoDe.bloque !== indiceBloque);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `${CANCION}${cancion.id}`,
    data: { bloque: indiceBloque },
    disabled: { draggable: !arrastrable, droppable: !arrastrable || otroDestino },
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...(arrastrable ? { ...attributes, ...listeners, "aria-label": `Mover «${cancion.titulo}»` } : {})}
      className={`flex items-center gap-2.5 border-b border-borde/60 py-2.5 ${
        arrastrable ? "cursor-grab select-none active:cursor-grabbing" : ""
      } ${isDragging ? "relative z-10 rounded-xl bg-superficie shadow-lg" : ""}`}
    >
      <span className="w-5 shrink-0 text-center text-sm text-tenue">{numero}</span>
      {/* Con el modo por estilos, en el móvil se quita la miniatura para que quepan título y selector. */}
      <div className={agrupada ? "hidden sm:block" : "contents"}>
        <Miniatura cancion={cancion} />
      </div>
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
        <p className={`line-clamp-2 break-words text-[15px] font-medium leading-snug ${escuchando ? "text-acento" : ""}`}>
          {cancion.titulo}
        </p>
        {/* Con el modo por estilos, el selector va debajo del título: en el móvil no caben en la misma línea. */}
        <div className={agrupada ? "flex items-center gap-2" : undefined}>
          <p className="min-w-0 flex-1 truncate text-[13px] text-tenue">
            {[textoAutor(cancion.anadidaPor, cancion.aliasAnadidaPor, { yoId: yo.id, veNombres: verNombres }), cancion.duracionS > 0 ? formatoDuracion(cancion.duracionS) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {agrupada && puedeCambiarEstilo(yo, cancion.anadidaPor) && (
            <SelectorEstilo
              estilos={estilos}
              valor={estiloBloque}
              etiqueta={`Estilo de ${cancion.titulo}`}
              onCambiar={(id) => onCambiarEstilo(cancion, id)}
            />
          )}
        </div>
      </div>
      {escucha && (
        <button
          type="button"
          onClick={() => escucha.onEscuchar(cancion)}
          aria-label={`Escuchar ${cancion.titulo} en este dispositivo`}
          title="Escuchar aquí"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-acento"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l12.5-7.5z" />
          </svg>
        </button>
      )}
      {onPonerYa && !escucha && (
        <button
          type="button"
          onClick={() => onPonerYa(cancion)}
          aria-label={`Poner ya ${cancion.titulo}`}
          title="Poner ya"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-acento"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l12.5-7.5z" />
          </svg>
        </button>
      )}
      {(cancion.anadidaPor === yo.id || puedeQuitarTodas) && (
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
      {arrastrable && <Asa />}
    </li>
  );
}

/** El asa ≡ (44 px): en el móvil se arrastra desde aquí; no deja que el navegador desplace la página. */
function Asa({ className = "" }: { className?: string }) {
  return (
    <span
      data-asa=""
      aria-hidden="true"
      className={`flex size-11 shrink-0 touch-none items-center justify-center rounded-xl text-suave ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M5 8h14M5 12h14M5 16h14" />
      </svg>
    </span>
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
      {/* FR-031: los estilos no admitidos no se ofrecen (salvo el que ya tenga). */}
      {estilos.filter((e) => !e.excluido || e.id === valor).map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  );
}
