import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { puede } from "./permisos";
import { cambiosPosicion } from "./reproductor";
import type { CancionCola } from "./tipos";

/**
 * Encargo `gdd/encargos/escucha-individual.md` (FR-040): una lista entre todos, cada uno la escucha a su ritmo.
 *
 * Interfaz que fija el encargo (`src/lib/escucha-individual.ts`):
 * - EstadoEscucha = { actual: string | null; escuchadas: string[] }
 * - claveEscucha(codigo) → "gramola:escucha:CODIGO"
 * - leerEstadoEscucha(texto)            (texto: lo que da localStorage.getItem, string | null)
 * - listaIndividual(sonando, cola)      (sonando: CancionCola | null; cola: CancionCola[]) → CancionCola[]
 * - inicioIndividual(lista, estado)
 * - siguienteIndividual(lista, actual, escuchadas)
 * - anteriorIndividual(lista, actual)
 * - marcarEscuchada(estado, id) → EstadoEscucha nuevo
 * - pausarParaEscucha(db, salaId, ahora)  (ahora: Date, como en reproductor.ts)
 *
 * Las listas se comparan por ids. inicio/siguiente/anterior pueden devolver el id o la canción: se mira solo el id.
 *
 * `pausarParaEscucha`: el falso simula `queue_items` en memoria; select y update aplican de verdad sus filtros
 * (`eq`, `in`, `is`, `not`). Un select filtrado por `id` o por `status = playing` devuelve una fila (maybeSingle),
 * como en `pasarALaSiguiente`. Pausada = `started_at` y `played_at` no nulos. Se mira el estado final.
 *
 * Se importa `./escucha-individual` dentro de cada test para que, mientras no exista, cada test falle por eso
 * y los de la migración y los permisos se ejecuten igualmente.
 */
const escucha = () => import("./escucha-individual");

const cancion = (id: string, estado: CancionCola["estado"] = "queued"): CancionCola => ({
  id,
  youtubeId: `yt-${id}`,
  titulo: `Canción ${id}`,
  canal: "Canal",
  duracionS: 200,
  miniatura: "",
  anadidaPor: null,
  aliasAnadidaPor: null,
  estado,
  inicio: null,
  pausadaEnS: null,
  estiloId: null,
  anadidaEl: "2026-12-26T21:00:00Z",
});

const ids = (lista: { id: string }[]) => lista.map((c) => c.id);
const idDe = (x: unknown): string | null =>
  x === null || x === undefined ? null : typeof x === "string" ? x : ((x as { id: string }).id ?? null);

/** Lista de ejemplo: a, b, c, d. */
const LISTA = ["a", "b", "c", "d"].map((id) => cancion(id));
const VACIO = { actual: null, escuchadas: [] as string[] };

describe("claveEscucha", () => {
  it("escenario 4 (sigue donde iba): la clave de localStorage es gramola:escucha:CODIGO", async () => {
    const { claveEscucha } = await escucha();
    expect(claveEscucha("ABC123")).toBe("gramola:escucha:ABC123");
  });

  it("escenario 4: cada sala tiene su clave", async () => {
    const { claveEscucha } = await escucha();
    expect(claveEscucha("SALA1")).not.toBe(claveEscucha("SALA2"));
  });
});

describe("escenario 4 (sigue donde iba): leerEstadoEscucha", () => {
  it("con un texto válido devuelve la canción en la que iba y las escuchadas", async () => {
    const { leerEstadoEscucha } = await escucha();
    expect(leerEstadoEscucha(JSON.stringify({ actual: "c", escuchadas: ["a", "b"] }))).toEqual({
      actual: "c",
      escuchadas: ["a", "b"],
    });
  });

  it("con actual null y sin escuchadas también es válido", async () => {
    const { leerEstadoEscucha } = await escucha();
    expect(leerEstadoEscucha(JSON.stringify({ actual: null, escuchadas: [] }))).toEqual(VACIO);
  });

  it("si no hay nada guardado (null) devuelve el estado vacío", async () => {
    const { leerEstadoEscucha } = await escucha();
    expect(leerEstadoEscucha(null)).toEqual(VACIO);
  });

  it("con un texto vacío devuelve el estado vacío", async () => {
    const { leerEstadoEscucha } = await escucha();
    expect(leerEstadoEscucha("")).toEqual(VACIO);
  });

  it.each([
    ["JSON roto", "{actual: c"],
    ["un número", "42"],
    ["null en JSON", "null"],
    ["una lista", '["a","b"]'],
    ["actual que no es texto", JSON.stringify({ actual: 5, escuchadas: [] })],
    ["escuchadas que no es lista", JSON.stringify({ actual: "a", escuchadas: "a" })],
  ])("con un texto mal formado (%s) devuelve el estado vacío sin fallar", async (_, texto) => {
    const { leerEstadoEscucha } = await escucha();
    expect(() => leerEstadoEscucha(texto)).not.toThrow();
    expect(leerEstadoEscucha(texto)).toEqual(VACIO);
  });
});

describe("escenario 3 (la lista crece y no se gasta): listaIndividual", () => {
  it("pone primero la que sonaba en la sala y después la cola en su orden", async () => {
    const { listaIndividual } = await escucha();
    const sonando = cancion("s", "playing");
    expect(ids(listaIndividual(sonando, [cancion("x"), cancion("y"), cancion("z")]))).toEqual(["s", "x", "y", "z"]);
  });

  it("sin canción sonando, es la cola en su orden", async () => {
    const { listaIndividual } = await escucha();
    expect(ids(listaIndividual(null, [cancion("y"), cancion("x"), cancion("z")]))).toEqual(["y", "x", "z"]);
  });

  it("no repite canciones: la que suena no sale dos veces aunque también venga en la cola", async () => {
    const { listaIndividual } = await escucha();
    const sonando = cancion("s", "playing");
    expect(ids(listaIndividual(sonando, [cancion("x"), cancion("s"), cancion("y")]))).toEqual(["s", "x", "y"]);
  });

  it("no repite canciones: un id repetido en la cola sale una sola vez, en su primer sitio", async () => {
    const { listaIndividual } = await escucha();
    expect(ids(listaIndividual(null, [cancion("x"), cancion("y"), cancion("x")]))).toEqual(["x", "y"]);
  });

  it("una canción añadida a la cola aparece al final de la lista", async () => {
    const { listaIndividual } = await escucha();
    const antes = [cancion("x"), cancion("y")];
    const despues = [...antes, cancion("nueva")];
    expect(ids(listaIndividual(null, despues))).toEqual(["x", "y", "nueva"]);
  });

  it("sin nada sonando y la cola vacía, la lista está vacía", async () => {
    const { listaIndividual } = await escucha();
    expect(listaIndividual(null, [])).toEqual([]);
  });
});

describe("escenario 3 (la lista crece y no se gasta): marcarEscuchada", () => {
  it("añade el id a escuchadas y conserva la canción en la que va", async () => {
    const { marcarEscuchada } = await escucha();
    const nuevo = marcarEscuchada({ actual: "b", escuchadas: ["a"] }, "b");
    expect(nuevo.actual).toBe("b");
    expect([...nuevo.escuchadas].sort()).toEqual(["a", "b"]);
  });

  it("no repite un id que ya estaba escuchado", async () => {
    const { marcarEscuchada } = await escucha();
    const nuevo = marcarEscuchada({ actual: "a", escuchadas: ["a", "b"] }, "a");
    expect(nuevo.escuchadas.filter((id) => id === "a")).toHaveLength(1);
    expect([...nuevo.escuchadas].sort()).toEqual(["a", "b"]);
  });

  it("devuelve un estado nuevo y no cambia el que recibe", async () => {
    const { marcarEscuchada } = await escucha();
    const estado = { actual: "a", escuchadas: ["x"] };
    const nuevo = marcarEscuchada(estado, "a");
    expect(nuevo).not.toBe(estado);
    expect(estado).toEqual({ actual: "a", escuchadas: ["x"] });
  });

  it("escuchar una canción no la quita de la lista", async () => {
    const { listaIndividual, marcarEscuchada, inicioIndividual } = await escucha();
    const cola = [cancion("x"), cancion("y")];
    const estado = marcarEscuchada({ actual: "x", escuchadas: [] }, "x");
    expect(ids(listaIndividual(null, cola))).toEqual(["x", "y"]);
    // Y se puede volver a ella: si iba por la escuchada, sigue en ella.
    expect(idDe(inicioIndividual(listaIndividual(null, cola), estado))).toBe("x");
  });
});

describe("escenario 2 (cada uno a su ritmo) y 4 (sigue donde iba): inicioIndividual", () => {
  it("empieza por estado.actual si sigue en la lista, aunque esté escuchada", async () => {
    const { inicioIndividual } = await escucha();
    expect(idDe(inicioIndividual(LISTA, { actual: "c", escuchadas: ["a", "c"] }))).toBe("c");
  });

  it("escenario 4: si quitaron la canción en la que iba, empieza por la primera sin escuchar", async () => {
    const { inicioIndividual } = await escucha();
    expect(idDe(inicioIndividual(LISTA, { actual: "quitada", escuchadas: ["a", "b"] }))).toBe("c");
  });

  it("sin canción guardada, empieza por la primera sin escuchar", async () => {
    const { inicioIndividual } = await escucha();
    expect(idDe(inicioIndividual(LISTA, { actual: null, escuchadas: ["a"] }))).toBe("b");
  });

  it("si todas están escuchadas, empieza por la primera", async () => {
    const { inicioIndividual } = await escucha();
    expect(idDe(inicioIndividual(LISTA, { actual: null, escuchadas: ["a", "b", "c", "d"] }))).toBe("a");
  });

  it("estado vacío: empieza por la primera", async () => {
    const { inicioIndividual } = await escucha();
    expect(idDe(inicioIndividual(LISTA, VACIO))).toBe("a");
  });

  it("con la lista vacía devuelve null", async () => {
    const { inicioIndividual } = await escucha();
    expect(inicioIndividual([], VACIO)).toBeNull();
    expect(inicioIndividual([], { actual: "a", escuchadas: ["a"] })).toBeNull();
  });
});

describe("escenario 2 (cada uno a su ritmo): siguienteIndividual", () => {
  it("devuelve la siguiente después de actual", async () => {
    const { siguienteIndividual } = await escucha();
    expect(idDe(siguienteIndividual(LISTA, "b", []))).toBe("c");
  });

  it("la siguiente es la que va detrás aunque ya esté escuchada", async () => {
    const { siguienteIndividual } = await escucha();
    expect(idDe(siguienteIndividual(LISTA, "a", ["b"]))).toBe("b");
  });

  it("devuelve null si actual es la última", async () => {
    const { siguienteIndividual } = await escucha();
    expect(siguienteIndividual(LISTA, "d", [])).toBeNull();
  });

  it("si actual ya no está en la lista, devuelve la primera sin escuchar", async () => {
    const { siguienteIndividual } = await escucha();
    expect(idDe(siguienteIndividual(LISTA, "quitada", ["a", "b"]))).toBe("c");
  });
});

describe("escenario 2 (cada uno a su ritmo): anteriorIndividual", () => {
  it("devuelve la de antes", async () => {
    const { anteriorIndividual } = await escucha();
    expect(idDe(anteriorIndividual(LISTA, "c"))).toBe("b");
  });

  it("devuelve null si actual es la primera", async () => {
    const { anteriorIndividual } = await escucha();
    expect(anteriorIndividual(LISTA, "a")).toBeNull();
  });

  it("devuelve null si actual ya no está en la lista", async () => {
    const { anteriorIndividual } = await escucha();
    expect(anteriorIndividual(LISTA, "quitada")).toBeNull();
  });
});

describe("escenario 2: Ana y Luis no se pisan", () => {
  it("Ana empieza en la tercera y Luis en la primera; avanzar o volver uno no cambia al otro ni la lista", async () => {
    const { inicioIndividual, siguienteIndividual, anteriorIndividual, marcarEscuchada } = await escucha();
    const lista = LISTA.map((c) => ({ ...c }));
    const copiaLista = structuredClone(lista);
    const ana = { actual: "c", escuchadas: [] as string[] };
    const luis = { actual: "a", escuchadas: [] as string[] };

    expect(idDe(inicioIndividual(lista, ana))).toBe("c");
    expect(idDe(inicioIndividual(lista, luis))).toBe("a");

    // Ana termina su canción, la marca y pasa a la siguiente; luego vuelve atrás.
    const anaDespues = marcarEscuchada(ana, "c");
    expect(idDe(siguienteIndividual(lista, "c", anaDespues.escuchadas))).toBe("d");
    expect(idDe(anteriorIndividual(lista, "d"))).toBe("c");

    // Luis sigue igual, y la lista común también.
    expect(luis).toEqual({ actual: "a", escuchadas: [] });
    expect(idDe(inicioIndividual(lista, luis))).toBe("a");
    expect(lista).toEqual(copiaLista);
  });
});

describe("no puede pasar: que la escucha de uno cambie la cola común", () => {
  it("las funciones de la lista no cambian la lista, la cola ni el estado que reciben", async () => {
    const { listaIndividual, inicioIndividual, siguienteIndividual, anteriorIndividual } = await escucha();
    const sonando = cancion("s", "playing");
    const cola = [cancion("x"), cancion("y")];
    const estado = { actual: "x", escuchadas: ["s"] };
    const copias = structuredClone({ sonando, cola, estado });

    const lista = listaIndividual(sonando, cola);
    const copiaLista = structuredClone(lista);
    inicioIndividual(lista, estado);
    siguienteIndividual(lista, "x", estado.escuchadas);
    anteriorIndividual(lista, "y");

    expect({ sonando, cola, estado }).toEqual(copias);
    expect(lista).toEqual(copiaLista);
  });

  it("listaIndividual no cambia el estado de las canciones (no las da por sonadas)", async () => {
    const { listaIndividual } = await escucha();
    const lista = listaIndividual(cancion("s", "playing"), [cancion("x"), cancion("y")]);
    expect(lista.map((c) => c.estado)).toEqual(["playing", "queued", "queued"]);
  });
});

describe("no puede pasar: que se pierdan o se gasten canciones", () => {
  it("listaIndividual tiene todas las canciones de la cola y la que suena, también las ya escuchadas", async () => {
    const { listaIndividual } = await escucha();
    const cola = ["x", "y", "z"].map((id) => cancion(id));
    expect(ids(listaIndividual(cancion("s", "playing"), cola)).sort()).toEqual(["s", "x", "y", "z"]);
  });
});

/* ---------------------------------------------------------------- pausarParaEscucha */

const AHORA = new Date("2026-12-26T22:00:00Z");
const SALA = "id-sala";
const OTRA = "id-otra";

interface Fila {
  id: string;
  room_id: string;
  status: CancionCola["estado"];
  position: number;
  started_at: string | null;
  played_at: string | null;
  skip_reason: string | null;
}

const fila = (id: string, status: Fila["status"], position: number, extra: Partial<Fila> = {}): Fila => ({
  id,
  room_id: SALA,
  status,
  position,
  started_at: null,
  played_at: null,
  skip_reason: null,
  ...extra,
});

const cumple = (f: Fila, filtros: Consulta["filtros"]) =>
  filtros.every(([col, op, v]) => {
    const valor = (f as unknown as Record<string, unknown>)[col];
    if (op === "eq") return valor === v;
    if (op === "in") return (v as unknown[]).includes(valor);
    if (op === "gte") return (valor as never) >= (v as never);
    if (op === "is") return valor === v;
    if (op === "not.is") return valor !== v;
    if (op === "not.eq") return valor !== v;
    return true;
  });

function salaSimulada(filas: Fila[]) {
  const { db, consultas } = supabaseFalso((c) => {
    if (c.tabla !== "queue_items") return null;
    if (c.operacion === "select") {
      const encontradas = filas.filter((f) => cumple(f, c.filtros)).sort((a, b) => a.position - b.position);
      const una = c.filtros.some(([col, , v]) => col === "id" || (col === "status" && v === "playing"));
      if (una) return encontradas[0] ? { ...encontradas[0] } : null;
      return encontradas.map((f) => ({ ...f }));
    }
    if (c.operacion === "update") {
      const afectadas = filas.filter((f) => cumple(f, c.filtros));
      for (const f of afectadas) Object.assign(f, c.cambios as Partial<Fila>);
      return afectadas[0] ? { ...afectadas[0] } : null;
    }
    return null;
  });
  const escrituras = () => consultas.filter((c) => c.operacion !== "select");
  return { db, escrituras };
}

const haceSegundos = (s: number) => new Date(AHORA.getTime() - s * 1000).toISOString();

describe("escenario 5 (se para la sala y vuelve donde estaba): pausarParaEscucha", () => {
  it("la canción que suena sin pausa se queda en pausa en el segundo en que va (cambiosPosicion)", async () => {
    const { pausarParaEscucha } = await escucha();
    const filas = [fila("suena", "playing", 1, { started_at: haceSegundos(95.7) }), fila("q1", "queued", 2)];
    const { db } = salaSimulada(filas);

    await pausarParaEscucha(db, SALA, AHORA);

    const esperado = cambiosPosicion(95.7, true, AHORA);
    const suena = filas.find((f) => f.id === "suena")!;
    expect(new Date(suena.started_at!).getTime()).toBe(new Date(esperado.started_at).getTime());
    expect(new Date(suena.played_at!).getTime()).toBe(new Date(esperado.played_at!).getTime());
  });

  it("la que suena sigue sonando (status playing): no se da por sonada ni saltada", async () => {
    const { pausarParaEscucha } = await escucha();
    const filas = [fila("suena", "playing", 1, { started_at: haceSegundos(30) })];
    const { db } = salaSimulada(filas);

    await pausarParaEscucha(db, SALA, AHORA);

    expect(filas[0].status).toBe("playing");
    expect(filas[0].skip_reason).toBeNull();
  });

  it("si ya estaba en pausa, no la toca (ni started_at ni played_at)", async () => {
    const { pausarParaEscucha } = await escucha();
    const pausada = fila("suena", "playing", 1, {
      started_at: haceSegundos(300),
      played_at: haceSegundos(200),
    });
    const copia = { ...pausada };
    const filas = [pausada, fila("q1", "queued", 2)];
    const { db, escrituras } = salaSimulada(filas);

    await pausarParaEscucha(db, SALA, AHORA);

    expect(pausada).toEqual(copia);
    expect(escrituras().filter((c) => c.tabla === "queue_items")).toEqual([]);
  });

  it("si no suena nada, no hace nada", async () => {
    const { pausarParaEscucha } = await escucha();
    const filas = [fila("q1", "queued", 1), fila("vieja", "played", 0, { started_at: haceSegundos(900), played_at: haceSegundos(700) })];
    const copia = structuredClone(filas);
    const { db, escrituras } = salaSimulada(filas);

    await pausarParaEscucha(db, SALA, AHORA);

    expect(filas).toEqual(copia);
    expect(escrituras()).toEqual([]);
  });

  it("no toca nada más: ni la cola, ni las ya sonadas, ni la canción que suena en otra sala", async () => {
    const { pausarParaEscucha } = await escucha();
    const filas = [
      fila("vieja", "played", 0, { started_at: haceSegundos(900), played_at: haceSegundos(700) }),
      fila("suena", "playing", 1, { started_at: haceSegundos(40) }),
      fila("q1", "queued", 2),
      fila("q2", "queued", 3),
      fila("otra-suena", "playing", 1, { room_id: OTRA, started_at: haceSegundos(10) }),
      fila("otra-q", "queued", 2, { room_id: OTRA }),
    ];
    const copia = structuredClone(filas);
    const { db, escrituras } = salaSimulada(filas);

    await pausarParaEscucha(db, SALA, AHORA);

    for (const f of filas) {
      if (f.id === "suena") continue;
      expect(f, f.id).toEqual(copia.find((c) => c.id === f.id));
    }
    // Solo cambian started_at y played_at de la que suena.
    const suena = filas.find((f) => f.id === "suena")!;
    const antes = copia.find((f) => f.id === "suena")!;
    expect({ ...suena, started_at: null, played_at: null }).toEqual({ ...antes, started_at: null, played_at: null });
    // Sin altas ni bajas, y sin escribir fuera de queue_items.
    expect(escrituras().filter((c) => c.operacion !== "update")).toEqual([]);
    expect(escrituras().filter((c) => c.tabla !== "queue_items")).toEqual([]);
  });
});

/* ---------------------------------------------------------------- servidor y migración */

describe("no puede pasar: que un invitado active o desactive la escucha (cambiarAjustes)", () => {
  it("anfitrión y administradores pueden cambiar los ajustes; un invitado no", () => {
    expect(puede("host", "cambiarAjustes")).toBe(true);
    expect(puede("admin", "cambiarAjustes")).toBe(true);
    expect(puede("guest", "cambiarAjustes")).toBe(false);
  });
});

describe("escenario 1 (desactivada por defecto): migración 0010", () => {
  const ruta = fileURLToPath(new URL("../../supabase/migrations/0010_escucha_individual.sql", import.meta.url));
  // Sin comentarios: el «Cómo deshacerlo» nombra el drop column sin ejecutarlo.
  const sql = () =>
    existsSync(ruta)
      ? readFileSync(ruta, "utf8")
          .toLowerCase()
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/--[^\n]*/g, "")
      : "";
  const columna = () =>
    sql().match(
      /alter table\s+(if exists\s+)?(only\s+)?(public\.)?rooms\b[^;]*?add\s+(column\s+)?(if not exists\s+)?solo_listening\b[^,;]*/,
    )?.[0] ?? "";

  it("existe la migración 0010_escucha_individual.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("añade rooms.solo_listening boolean not null default false", () => {
    const def = columna();
    expect(def).not.toBe("");
    expect(def).toMatch(/solo_listening\s+boolean\b/);
    expect(def).toMatch(/\bnot null\b/);
    expect(def).toMatch(/\bdefault\s+false\b/);
  });

  it("no puede pasar: que se pierdan salas o canciones (la migración no borra ni cambia datos)", () => {
    const texto = sql();
    expect(texto).not.toBe("");
    expect(texto).not.toMatch(/\bdrop\b/);
    expect(texto).not.toMatch(/\bdelete\s+from\b/);
    expect(texto).not.toMatch(/\btruncate\b/);
    expect(texto).not.toMatch(/\bupdate\s+(public\.)?\w+\s+set\b/);
  });
});
