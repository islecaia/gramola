import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { MARCA_REPETIR, marcarRepetir, pasarALaSiguiente, ponerYa } from "./reproductor";

/**
 * Encargo `gdd/encargos/repetir.md`, escenarios 6-9: 🔁 «Repetir una vez» con una marca en la que suena
 * (`skip_reason = 'repetir'`), sin SQL.
 *
 * El cliente falso simula una tabla `queue_items` en memoria: los select y update aplican de verdad sus filtros
 * sobre las filas, y un update a «playing» no entra si ya suena otra en la sala (índice «una sonando por sala»).
 * Las lecturas de `rooms`/`styles` devuelven null (modo por estilos apagado) y las escrituras en `rooms`/`participants`
 * se aceptan sin más. Se comprueba el estado final, no el orden de las llamadas.
 *
 * Firmas esperadas (en `src/lib/reproductor.ts`):
 *   export const MARCA_REPETIR = "repetir";
 *   export async function marcarRepetir(db, salaId, cancionId, repetir: boolean): Promise<boolean | undefined>
 *     => true si cambió la que suena, false si no hay tal fila (no suena, otra sala), undefined si la base de datos falla.
 */

const AHORA = new Date("2026-12-29T22:00:00Z");
const MARCA = AHORA.toISOString();
const DESPUES = new Date("2026-12-29T22:04:00Z");
const MARCA_DESPUES = DESPUES.toISOString();
const EMPEZO = "2026-12-29T21:57:30.000Z";
const PAUSA = "2026-12-29T21:59:00.000Z";

interface Fila {
  id: string;
  room_id: string;
  status: "queued" | "playing" | "played" | "skipped" | "removed";
  position: number;
  added_by: string;
  style_id: string | null;
  started_at: string | null;
  played_at: string | null;
  skip_reason: string | null;
}

const fila = (id: string, status: Fila["status"], position: number, room_id = "sala", extra: Partial<Fila> = {}): Fila => ({
  id,
  room_id,
  status,
  position,
  added_by: "p-" + id,
  style_id: null,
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
    if (op === "is") return valor === v;
    if (op === "not.is") return valor !== v;
    return true;
  });

function sala(filas: Fila[]) {
  const { db, consultas } = supabaseFalso((c) => {
    if (c.tabla !== "queue_items") return null;
    if (c.operacion === "select") {
      const encontradas = filas.filter((f) => cumple(f, c.filtros)).sort((a, b) => a.position - b.position);
      const porId = c.filtros.some(([col]) => col === "id");
      const soloSonando = c.filtros.some(([col, , v]) => col === "status" && v === "playing");
      if (porId || soloSonando) return encontradas[0] ? { ...encontradas[0] } : null;
      return encontradas.map((f) => ({ ...f }));
    }
    if (c.operacion === "update") {
      const cambios = c.cambios as Partial<Fila>;
      const afectadas = filas.filter((f) => cumple(f, c.filtros));
      if (cambios.status === "playing") {
        const ocupada = afectadas.some((a) =>
          filas.some((f) => f.room_id === a.room_id && f.status === "playing" && f.id !== a.id),
        );
        if (ocupada) return null;
      }
      for (const f of afectadas) Object.assign(f, cambios);
      return afectadas[0] ? { ...afectadas[0] } : null;
    }
    return null;
  });
  const estado = (id: string) => filas.find((f) => f.id === id)!;
  const sonando = () => filas.filter((f) => f.room_id === "sala" && f.status === "playing").map((f) => f.id);
  const escrituras = () => consultas.filter((c) => c.tabla === "queue_items" && c.operacion !== "select");
  return { db, consultas, estado, sonando, escrituras };
}

/** Cliente que responde con error de base de datos a todo. */
function dbConError() {
  const fallo = () => Promise.resolve({ data: null, error: { code: "XX000", message: "fallo" } });
  const q: Record<string, unknown> = {};
  for (const m of ["select", "update", "insert", "delete", "eq", "in", "gte", "is", "not", "order", "limit"]) q[m] = () => q;
  q.single = fallo;
  q.maybeSingle = fallo;
  q.then = (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => fallo().then(ok, ko);
  return { from: () => q } as unknown as SupabaseClient;
}

const foto = (f: Fila) => ({ ...f });
const cambiadas = (filas: Fila[], antes: Fila[]) =>
  filas.filter((f, i) => JSON.stringify(f) !== JSON.stringify(antes[i])).map((f) => f.id);

describe("MARCA_REPETIR", () => {
  it("vale «repetir» (el dato que se guarda en skip_reason)", () => {
    expect(MARCA_REPETIR).toBe("repetir");
  });
});

describe("marcarRepetir (encargo repetir, escenario 6: 🔁 «Repetir una vez»)", () => {
  it("Escenario 6: poner la marca en la que suena deja skip_reason = «repetir» y devuelve true", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO }), fila("B", "queued", 1)]);

    expect(await marcarRepetir(s.db, "sala", "A", true)).toBe(true);

    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: EMPEZO, played_at: null, skip_reason: "repetir" });
  });

  it("Escenario 6 «puedo quitarlo»: quitar la marca deja skip_reason = null y devuelve true", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" })]);

    expect(await marcarRepetir(s.db, "sala", "A", false)).toBe(true);

    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: EMPEZO, skip_reason: null });
  });

  it("Escenario 6: la marca no quita la pausa ni mueve la barra (no toca started_at ni played_at)", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, played_at: PAUSA })]);
    const antes = foto(s.estado("A"));

    await marcarRepetir(s.db, "sala", "A", true);

    expect(s.estado("A")).toEqual({ ...antes, skip_reason: "repetir" });
  });

  describe("Qué no puede pasar «que se marque una de otra sala o que no está sonando»: no cambia nada y devuelve false", () => {
    const casos: [string, Fila][] = [
      ["está en cola", fila("C", "queued", 1)],
      ["ya sonó", fila("C", "played", -1, "sala", { started_at: EMPEZO, played_at: PAUSA })],
      ["se saltó", fila("C", "skipped", -1, "sala", { started_at: EMPEZO, played_at: PAUSA, skip_reason: "manual" })],
      ["suena en otra sala", fila("C", "playing", 0, "otra-sala", { started_at: EMPEZO })],
    ];
    for (const [nombre, elegida] of casos) {
      for (const repetir of [true, false]) {
        it(`si la canción ${nombre} (repetir = ${repetir})`, async () => {
          const filas = [fila("A", "playing", 0, "sala", { started_at: EMPEZO }), fila("B", "queued", 2), elegida];
          const antes = filas.map(foto);
          const s = sala(filas);

          expect(await marcarRepetir(s.db, "sala", "C", repetir)).toBe(false);

          expect(filas).toEqual(antes);
        });
      }
    }

    it("si la canción no existe", async () => {
      const filas = [fila("A", "playing", 0, "sala", { started_at: EMPEZO })];
      const antes = filas.map(foto);
      const s = sala(filas);

      expect(await marcarRepetir(s.db, "sala", "Z", true)).toBe(false);
      expect(filas).toEqual(antes);
    });

    it("toda escritura en queue_items va filtrada por id, sala y «playing»", async () => {
      const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO })]);
      await marcarRepetir(s.db, "sala", "A", true);
      expect(s.escrituras().length).toBeGreaterThan(0);
      for (const c of s.escrituras()) {
        expect(c.filtros).toEqual(
          expect.arrayContaining([
            ["id", "eq", "A"],
            ["room_id", "eq", "sala"],
            ["status", "eq", "playing"],
          ]),
        );
      }
    });
  });

  it("devuelve undefined si la base de datos da error", async () => {
    expect(await marcarRepetir(dbConError(), "sala", "A", true)).toBeUndefined();
  });

  describe("Qué no puede pasar: que cambie la cola, el orden o el ranking, o que cuente como sonada o saltada", () => {
    it("solo cambia la que suena, y solo skip_reason", async () => {
      const filas = [
        fila("A", "playing", 0, "sala", { started_at: EMPEZO }),
        fila("B", "queued", 1),
        fila("C", "queued", 2),
        fila("V", "played", -1, "sala", { started_at: EMPEZO, played_at: PAUSA }),
        fila("X", "queued", 0, "otra-sala"),
        fila("Y", "playing", 1, "otra-sala", { started_at: EMPEZO }),
      ];
      const antes = filas.map(foto);
      const s = sala(filas);

      await marcarRepetir(s.db, "sala", "A", true);

      expect(cambiadas(filas, antes)).toEqual(["A"]);
      expect(filas).toHaveLength(antes.length);
      expect(s.estado("A")).toEqual({ ...antes[0], skip_reason: "repetir" });
    });

    it("no escribe status, position, started_at, played_at ni added_by, ni inserta filas", async () => {
      for (const repetir of [true, false]) {
        const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: repetir ? null : "repetir" })]);
        await marcarRepetir(s.db, "sala", "A", repetir);
        for (const c of s.escrituras()) {
          expect(c.operacion).toBe("update");
          const claves = Object.keys(c.cambios as object);
          for (const prohibida of ["status", "position", "started_at", "played_at", "added_by"]) expect(claves).not.toContain(prohibida);
        }
      }
    });
  });
});

describe("pasarALaSiguiente con la marca 🔁 (encargo repetir, escenario 7)", () => {
  it("Escenario 7: con la marca, al acabar vuelve a empezar (started_at = ahora, played_at = null, sin marca, sigue sonando) y devuelve su id", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" }), fila("B", "queued", 1)]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, AHORA)).toBe("A");

    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: MARCA, played_at: null, skip_reason: null });
    expect(s.sonando()).toEqual(["A"]);
  });

  it("Escenario 7 «la cola no cambia»: las que esperan siguen igual y solo cambia la que suena", async () => {
    const filas = [
      fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" }),
      fila("B", "queued", 1),
      fila("C", "queued", 2),
      fila("V", "played", -1, "sala", { started_at: EMPEZO, played_at: PAUSA }),
      fila("X", "queued", 0, "otra-sala"),
      fila("Y", "playing", 1, "otra-sala", { started_at: EMPEZO }),
    ];
    const antes = filas.map(foto);
    const s = sala(filas);

    await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, AHORA);

    expect(cambiadas(filas, antes)).toEqual(["A"]);
    expect(filas).toHaveLength(antes.length);
    expect(s.estado("A")).toEqual({ ...antes[0], started_at: MARCA, played_at: null, skip_reason: null });
  });

  it("Escenario 7: la marca también se respeta si estaba en pausa (vuelve a empezar y sigue sonando)", async () => {
    const s = sala([
      fila("A", "playing", 0, "sala", { started_at: EMPEZO, played_at: PAUSA, skip_reason: "repetir" }),
      fila("B", "queued", 1),
    ]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, AHORA)).toBe("A");
    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: MARCA, played_at: null, skip_reason: null });
  });

  it("Escenario 7 «cuando acaba otra vez, pasa a la siguiente y queda como sonada»", async () => {
    const s = sala([
      fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" }),
      fila("B", "queued", 1),
      fila("C", "queued", 2),
    ]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, AHORA)).toBe("A");
    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, DESPUES)).toBe("B");

    expect(s.estado("A")).toMatchObject({ status: "played", played_at: MARCA_DESPUES, skip_reason: null });
    expect(s.estado("B")).toMatchObject({ status: "playing", started_at: MARCA_DESPUES });
    expect(s.estado("C").status).toBe("queued");
    expect(s.sonando()).toEqual(["B"]);
  });

  it("Escenario 7: se repite una sola vez aunque la cola esté vacía; la segunda vez se cierra y no suena nada", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" })]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, AHORA)).toBe("A");
    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, DESPUES)).toBeNull();

    expect(s.estado("A")).toMatchObject({ status: "played", played_at: MARCA_DESPUES });
    expect(s.sonando()).toEqual([]);
  });

  it("Escenario 7: un aviso de fin con la marca de otra canción que ya no suena no repite nada", async () => {
    const s = sala([
      fila("V", "played", -1, "sala", { started_at: EMPEZO, played_at: PAUSA, skip_reason: "repetir" }),
      fila("A", "playing", 0, "sala", { started_at: EMPEZO }),
      fila("B", "queued", 1),
    ]);
    const antesV = foto(s.estado("V"));

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "V" }, AHORA)).toBe("A");

    expect(s.estado("V")).toEqual(antesV);
    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: EMPEZO });
    expect(s.estado("B").status).toBe("queued");
  });

  it("Qué no puede pasar «otra sala»: la marca de una que suena en otra sala no se toca", async () => {
    const filas = [
      fila("Y", "playing", 0, "otra-sala", { started_at: EMPEZO, skip_reason: "repetir" }),
      fila("B", "queued", 1),
    ];
    const antesY = foto(filas[0]);
    const s = sala(filas);

    await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "Y" }, AHORA);

    expect(s.estado("Y")).toEqual(antesY);
  });

  it("Caso base sin marca: se cierra como sonada y empieza la siguiente (como hoy)", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO }), fila("B", "queued", 1)]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A" }, AHORA)).toBe("B");

    expect(s.estado("A")).toMatchObject({ status: "played", played_at: MARCA, skip_reason: null });
    expect(s.estado("B")).toMatchObject({ status: "playing", started_at: MARCA });
  });

  it("Caso base sin marca, con motivo: se salta como hoy", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO }), fila("B", "queued", 1)]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A", motivo: "manual" }, AHORA)).toBe("B");

    expect(s.estado("A")).toMatchObject({ status: "skipped", played_at: MARCA, skip_reason: "manual" });
    expect(s.estado("B").status).toBe("playing");
  });
});

describe("La marca no retiene la canción al saltarla (encargo repetir, escenario 8)", () => {
  it("Escenario 8 «alguien salta la canción»: con motivo se salta como siempre (skipped, skip_reason = motivo) y empieza la siguiente", async () => {
    const s = sala([
      fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" }),
      fila("B", "queued", 1),
      fila("C", "queued", 2),
    ]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A", motivo: "manual" }, AHORA)).toBe("B");

    expect(s.estado("A")).toMatchObject({ status: "skipped", played_at: MARCA, skip_reason: "manual" });
    expect(s.estado("B")).toMatchObject({ status: "playing", started_at: MARCA });
    expect(s.estado("C").status).toBe("queued");
    expect(s.sonando()).toEqual(["B"]);
  });

  it("Escenario 8: con otro motivo (vídeo no disponible) también se salta y queda ese motivo", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" }), fila("B", "queued", 1)]);

    expect(await pasarALaSiguiente(s.db, "sala", "p1", { terminada: "A", motivo: "no disponible" }, AHORA)).toBe("B");

    expect(s.estado("A")).toMatchObject({ status: "skipped", skip_reason: "no disponible" });
  });

  it("Escenario 8 «pone otra ya»: con la marca puesta, la que suena queda saltada con motivo manual y empieza la elegida", async () => {
    const s = sala([
      fila("A", "playing", 0, "sala", { started_at: EMPEZO, skip_reason: "repetir" }),
      fila("B", "queued", 1),
      fila("C", "queued", 2),
    ]);
    const antesB = foto(s.estado("B"));

    expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBe("C");

    expect(s.estado("A")).toMatchObject({ status: "skipped", played_at: MARCA, skip_reason: "manual" });
    expect(s.estado("C")).toMatchObject({ status: "playing", started_at: MARCA, skip_reason: null });
    expect(s.estado("B")).toEqual(antesB);
    expect(s.sonando()).toEqual(["C"]);
  });
});
