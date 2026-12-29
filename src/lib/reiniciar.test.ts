import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { reiniciarCancion } from "./reproductor";

/**
 * Encargo `gdd/encargos/repetir.md`: ↺ «Desde el principio» vuelve a poner la canción que suena en el segundo 0.
 *
 * El cliente falso simula una tabla `queue_items` en memoria: los select y update aplican de verdad sus filtros
 * sobre las filas. Así se comprueba el estado final, no el orden de las llamadas.
 * Firma esperada: reiniciarCancion(db, salaId, cancionId, ahora) => true si reinició, false si no había nada
 * que reiniciar, undefined si la base de datos falla.
 */

const AHORA = new Date("2026-12-29T22:00:00Z");
const MARCA = AHORA.toISOString();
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
    const encontradas = filas.filter((f) => cumple(f, c.filtros));
    if (c.operacion === "select") return encontradas[0] ? { ...encontradas[0] } : null;
    if (c.operacion === "update") {
      for (const f of encontradas) Object.assign(f, c.cambios as Partial<Fila>);
      return encontradas[0] ? { ...encontradas[0] } : null;
    }
    return null;
  });
  const estado = (id: string) => filas.find((f) => f.id === id)!;
  const escrituras = () => consultas.filter((c) => c.tabla === "queue_items" && c.operacion !== "select");
  return { db, consultas, estado, escrituras };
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

describe("reiniciarCancion (encargo repetir: ↺ «Desde el principio»)", () => {
  it("Escenario 1: la que suena vuelve a empezar (started_at = ahora, sin pausa) y devuelve true", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO }), fila("B", "queued", 1)]);

    expect(await reiniciarCancion(s.db, "sala", "A", AHORA)).toBe(true);

    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: MARCA, played_at: null });
  });

  it("Escenario 2: estaba en pausa (played_at puesto): vuelve al principio y sigue sonando (played_at = null)", async () => {
    const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO, played_at: PAUSA })]);

    expect(await reiniciarCancion(s.db, "sala", "A", AHORA)).toBe(true);

    expect(s.estado("A")).toMatchObject({ status: "playing", started_at: MARCA, played_at: null });
  });

  describe("Escenario 5 «ya no es la que suena» y «no se reinicia una de otra sala o que no suena»: no cambia nada y devuelve false", () => {
    const casos: [string, Fila][] = [
      ["está en cola", fila("C", "queued", 1, "sala", { started_at: null })],
      ["ya sonó", fila("C", "played", -1, "sala", { started_at: EMPEZO, played_at: PAUSA })],
      ["se saltó", fila("C", "skipped", -1, "sala", { started_at: EMPEZO, played_at: PAUSA, skip_reason: "manual" })],
      ["suena en otra sala", fila("C", "playing", 0, "otra-sala", { started_at: EMPEZO })],
    ];
    for (const [nombre, elegida] of casos) {
      it(`si la canción ${nombre}`, async () => {
        const filas = [fila("A", "playing", 0, "sala", { started_at: EMPEZO }), fila("B", "queued", 2), elegida];
        const antes = filas.map(foto);
        const s = sala(filas);

        expect(await reiniciarCancion(s.db, "sala", "C", AHORA)).toBe(false);

        expect(filas).toEqual(antes);
      });
    }

    it("si la canción no existe", async () => {
      const filas = [fila("A", "playing", 0, "sala", { started_at: EMPEZO })];
      const antes = filas.map(foto);
      const s = sala(filas);

      expect(await reiniciarCancion(s.db, "sala", "Z", AHORA)).toBe(false);
      expect(filas).toEqual(antes);
    });

    it("toda escritura en queue_items va filtrada por id, sala y «playing»", async () => {
      const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO })]);
      await reiniciarCancion(s.db, "sala", "A", AHORA);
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
    expect(await reiniciarCancion(dbConError(), "sala", "A", AHORA)).toBeUndefined();
  });

  describe("Qué no puede pasar: que cambie la cola, el orden o el ranking, o que cuente como sonada o saltada", () => {
    it("solo cambia la que suena, y solo started_at y played_at", async () => {
      const filas = [
        fila("A", "playing", 0, "sala", { started_at: EMPEZO, played_at: PAUSA }),
        fila("B", "queued", 1),
        fila("C", "queued", 2),
        fila("V", "played", -1, "sala", { started_at: EMPEZO, played_at: PAUSA }),
        fila("X", "queued", 0, "otra-sala"),
        fila("Y", "playing", 1, "otra-sala", { started_at: EMPEZO }),
      ];
      const antes = filas.map(foto);
      const s = sala(filas);

      await reiniciarCancion(s.db, "sala", "A", AHORA);

      const cambiadas = filas.filter((f, i) => JSON.stringify(f) !== JSON.stringify(antes[i])).map((f) => f.id);
      expect(cambiadas).toEqual(["A"]);
      expect(filas).toHaveLength(antes.length);
      expect(s.estado("A")).toEqual({ ...antes[0], started_at: MARCA, played_at: null });
    });

    it("no escribe status, position, added_by ni skip_reason", async () => {
      const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO })]);
      await reiniciarCancion(s.db, "sala", "A", AHORA);
      for (const c of s.escrituras()) {
        expect(c.operacion).toBe("update");
        const claves = Object.keys(c.cambios as object);
        for (const prohibida of ["status", "position", "added_by", "skip_reason"]) expect(claves).not.toContain(prohibida);
      }
    });

    it("la canción reiniciada no queda como sonada ni saltada", async () => {
      const s = sala([fila("A", "playing", 0, "sala", { started_at: EMPEZO })]);
      await reiniciarCancion(s.db, "sala", "A", AHORA);
      expect(s.estado("A").status).toBe("playing");
      expect(s.estado("A").skip_reason).toBeNull();
    });
  });
});
