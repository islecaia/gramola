import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { ponerYa } from "./reproductor";

/**
 * Encargo `gdd/encargos/poner-ya.md` (FR-038): «Poner ya» cualquier canción de «A continuación».
 *
 * El cliente falso simula una tabla `queue_items` en memoria: los select y update aplican de verdad
 * sus filtros `eq`/`in` sobre las filas, y un update a «playing» no entra si ya suena otra en la sala
 * (como el índice «una sonando por sala»). Así se comprueba el estado final, no el orden de las llamadas.
 * Supuesto: la lectura de una canción concreta (filtro por `id`) se hace con maybeSingle/single.
 */

const AHORA = new Date("2026-12-26T22:00:00Z");
const MARCA = AHORA.toISOString();

interface Fila {
  id: string;
  room_id: string;
  status: "queued" | "playing" | "played" | "skipped" | "removed";
  position: number;
  style_id: string | null;
  started_at: string | null;
  played_at: string | null;
  skip_reason: string | null;
}

const fila = (id: string, status: Fila["status"], position: number, room_id = "sala"): Fila => ({
  id,
  room_id,
  status,
  position,
  style_id: null,
  started_at: null,
  played_at: null,
  skip_reason: null,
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

/**
 * Sala simulada. `antesDeEmpezar(id, filas)` se llama justo antes de cada update que intenta poner
 * una canción a sonar: sirve para simular otra petición que se adelanta.
 */
function sala(filas: Fila[], antesDeEmpezar?: (id: unknown, filas: Fila[]) => void) {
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
      if (cambios.status === "playing") {
        const id = c.filtros.find(([col]) => col === "id")?.[2];
        antesDeEmpezar?.(id, filas);
      }
      const afectadas = filas.filter((f) => cumple(f, c.filtros));
      if (cambios.status === "playing") {
        // Índice «una sonando por sala»: si ya suena otra en esa sala, el update falla.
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
  const updates = () => consultas.filter((c) => c.tabla === "queue_items" && c.operacion === "update");
  return { db, consultas, estado, sonando, updates };
}

/** Copia del estado relevante de una fila, para comprobar que no cambió. */
const foto = (f: Fila) => ({ ...f });

describe("ponerYa (FR-038, encargo poner-ya)", () => {
  it("Escenario 1 «Con una sonando»: A queda saltada (manual, played_at), C empieza y B y D siguen en la cola en su orden", async () => {
    const s = sala([fila("A", "playing", 0), fila("B", "queued", 1), fila("C", "queued", 2), fila("D", "queued", 3)]);
    const antesB = foto(s.estado("B"));
    const antesD = foto(s.estado("D"));

    expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBe("C");

    expect(s.estado("A")).toMatchObject({ status: "skipped", skip_reason: "manual", played_at: MARCA });
    expect(s.estado("C")).toMatchObject({ status: "playing", started_at: MARCA });
    expect(s.estado("B")).toEqual(antesB);
    expect(s.estado("D")).toEqual(antesD);
    expect(s.sonando()).toEqual(["C"]);
  });

  it("Escenario 1: la que sonaba se marca con { status: skipped, played_at, skip_reason: manual } filtrando por sala y «playing», no por la elegida", async () => {
    const s = sala([fila("A", "playing", 0), fila("B", "queued", 1), fila("C", "queued", 2)]);
    await ponerYa(s.db, "sala", "p1", "C", AHORA);

    const salto = s.updates().find((c) => (c.cambios as { status?: string }).status === "skipped");
    expect(salto).toBeDefined();
    expect(salto!.cambios).toEqual({ status: "skipped", played_at: MARCA, skip_reason: "manual" });
    expect(salto!.filtros).toContainEqual(["room_id", "eq", "sala"]);
    expect(salto!.filtros).toContainEqual(["status", "eq", "playing"]);
    expect(salto!.filtros).not.toContainEqual(["id", "eq", "C"]);
  });

  it("Escenario 1: la elegida solo se pone a sonar si sigue «en cola» (update filtrado por id y status queued)", async () => {
    const s = sala([fila("A", "playing", 0), fila("C", "queued", 1)]);
    await ponerYa(s.db, "sala", "p1", "C", AHORA);

    const inicio = s.updates().find((c) => (c.cambios as { status?: string }).status === "playing");
    expect(inicio).toBeDefined();
    expect(inicio!.cambios).toMatchObject({ status: "playing", started_at: MARCA });
    expect(inicio!.filtros).toContainEqual(["id", "eq", "C"]);
    expect(inicio!.filtros).toContainEqual(["status", "eq", "queued"]);
  });

  it("Escenario 2 «Sin ninguna sonando»: empieza C y no se marca nada como saltado", async () => {
    const s = sala([fila("B", "queued", 0), fila("C", "queued", 1)]);
    const antesB = foto(s.estado("B"));

    expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBe("C");

    expect(s.estado("C")).toMatchObject({ status: "playing", started_at: MARCA });
    expect(s.estado("C").skip_reason).toBeNull();
    expect(s.estado("B")).toEqual(antesB);
    expect(s.sonando()).toEqual(["C"]);
  });

  describe("Escenario 3 «Canción que ya no está en la cola»: devuelve null sin escrituras y la que suena sigue", () => {
    const casos: [string, Fila][] = [
      ["ya sonó", fila("C", "played", 2)],
      ["se quitó", fila("C", "removed", 2)],
      ["ya se saltó", fila("C", "skipped", 2)],
      ["es de otra sala", fila("C", "queued", 2, "otra-sala")],
    ];
    for (const [nombre, elegida] of casos) {
      it(`si la elegida ${nombre}`, async () => {
        const s = sala([fila("A", "playing", 0), fila("B", "queued", 1), elegida]);
        const antes = [foto(s.estado("A")), foto(s.estado("B")), foto(elegida)];

        expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBeNull();

        expect(s.consultas.filter((c) => c.operacion !== "select")).toHaveLength(0);
        expect([s.estado("A"), s.estado("B"), elegida]).toEqual(antes);
      });
    }

    it("si la canción no existe", async () => {
      const s = sala([fila("A", "playing", 0), fila("B", "queued", 1)]);
      expect(await ponerYa(s.db, "sala", "p1", "Z", AHORA)).toBeNull();
      expect(s.consultas.filter((c) => c.operacion !== "select")).toHaveLength(0);
      expect(s.estado("A").status).toBe("playing");
    });

    it("la comprobación busca la canción por id, en esa sala y «en cola»", async () => {
      const s = sala([fila("A", "playing", 0), fila("C", "played", 1)]);
      await ponerYa(s.db, "sala", "p1", "C", AHORA);
      const lectura = s.consultas.find(
        (c) => c.tabla === "queue_items" && c.operacion === "select" && c.filtros.some(([col]) => col === "id"),
      );
      expect(lectura).toBeDefined();
      expect(lectura!.filtros).toEqual(
        expect.arrayContaining([
          ["id", "eq", "C"],
          ["room_id", "eq", "sala"],
          ["status", "eq", "queued"],
        ]),
      );
    });
  });

  describe("Escenario 4 «La música no se para»: si la elegida no se puede poner, suena la siguiente de la cola", () => {
    it("si otra petición quitó la elegida justo antes, empieza la primera de la cola (B) y D sigue en cola", async () => {
      const s = sala(
        [fila("A", "playing", 0), fila("B", "queued", 1), fila("C", "queued", 2), fila("D", "queued", 3)],
        (id, filas) => {
          if (id === "C") filas.find((f) => f.id === "C")!.status = "removed";
        },
      );

      expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBe("B");

      expect(s.estado("A")).toMatchObject({ status: "skipped", skip_reason: "manual" });
      expect(s.estado("B")).toMatchObject({ status: "playing", started_at: MARCA });
      expect(s.estado("C").status).toBe("removed");
      expect(s.estado("D").status).toBe("queued");
      expect(s.sonando()).toEqual(["B"]);
    });

    it("si otra petición ya puso otra a sonar, devuelve la que suena sin empezar otra", async () => {
      const s = sala([fila("A", "playing", 0), fila("B", "queued", 1), fila("C", "queued", 2)], (id, filas) => {
        if (id === "C") {
          filas.find((f) => f.id === "C")!.status = "skipped";
          filas.find((f) => f.id === "B")!.status = "playing";
        }
      });

      expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBe("B");
      expect(s.sonando()).toEqual(["B"]);
    });

    it("si la cola se quedó vacía, devuelve null (como «siguiente»)", async () => {
      const s = sala([fila("A", "playing", 0), fila("C", "queued", 1)], (id, filas) => {
        if (id === "C") filas.find((f) => f.id === "C")!.status = "removed";
      });
      expect(await ponerYa(s.db, "sala", "p1", "C", AHORA)).toBeNull();
      expect(s.estado("A").status).toBe("skipped");
    });

    it("si nunca consigue empezar ninguna, devuelve undefined (no se pudo)", async () => {
      // Cada intento de empezar una falla (otra petición siempre se adelanta) y nunca se ve ninguna sonando.
      const { db } = supabaseFalso((c) => {
        if (c.tabla !== "queue_items") return null;
        if (c.operacion === "select" && c.filtros.some(([col]) => col === "id")) return { id: "C" };
        if (c.operacion === "select" && c.filtros.some(([, , v]) => v === "playing")) return null;
        if (c.operacion === "select") return [{ id: "B", style_id: null }];
        return null;
      });
      expect(await ponerYa(db, "sala", "p1", "C", AHORA)).toBeUndefined();
    });
  });

  describe("Qué no puede pasar", () => {
    it("que suenen dos canciones a la vez: al terminar solo suena una en la sala", async () => {
      const s = sala([fila("A", "playing", 0), fila("B", "queued", 1), fila("C", "queued", 2)]);
      await ponerYa(s.db, "sala", "p1", "C", AHORA);
      expect(s.sonando()).toHaveLength(1);
    });

    it("que se pierda o se duplique una canción: solo cambian la que sonaba y la elegida", async () => {
      const filas = [
        fila("A", "playing", 0),
        fila("B", "queued", 1),
        fila("C", "queued", 2),
        fila("D", "queued", 3),
        fila("V", "played", -1),
        fila("X", "queued", 0, "otra-sala"),
        fila("Y", "playing", 1, "otra-sala"),
      ];
      const antes = filas.map(foto);
      const s = sala(filas);
      await ponerYa(s.db, "sala", "p1", "C", AHORA);

      const cambiadas = filas.filter((f, i) => JSON.stringify(f) !== JSON.stringify(antes[i])).map((f) => f.id);
      expect(cambiadas.sort()).toEqual(["A", "C"]);
      expect(filas).toHaveLength(antes.length);
    });

    it("que se pierda o se duplique una canción: todo update que pone «playing» va filtrado por un id concreto", async () => {
      const s = sala([fila("A", "playing", 0), fila("B", "queued", 1), fila("C", "queued", 2), fila("D", "queued", 3)]);
      await ponerYa(s.db, "sala", "p1", "C", AHORA);
      const inicios = s.updates().filter((c) => (c.cambios as { status?: string }).status === "playing");
      expect(inicios.length).toBeGreaterThan(0);
      for (const c of inicios) expect(c.filtros.some(([col, op]) => col === "id" && op === "eq")).toBe(true);
    });

    it("que cambie el bloqueo tras sonar: la que sonaba queda «saltada con motivo manual», nunca «sonada»", async () => {
      const s = sala([fila("A", "playing", 0), fila("C", "queued", 1)]);
      await ponerYa(s.db, "sala", "p1", "C", AHORA);
      expect(s.estado("A").status).toBe("skipped");
      expect(s.estado("A").skip_reason).toBe("manual");
      expect(s.updates().some((c) => (c.cambios as { status?: string }).status === "played")).toBe(false);
    });

    it("que la elegida se marque como saltada (con o sin otra sonando)", async () => {
      for (const filas of [
        [fila("A", "playing", 0), fila("C", "queued", 1)],
        [fila("B", "queued", 0), fila("C", "queued", 1)],
      ]) {
        const s = sala(filas);
        await ponerYa(s.db, "sala", "p1", "C", AHORA);
        expect(s.estado("C").status).not.toBe("skipped");
        expect(s.estado("C").skip_reason).toBeNull();
      }
    });
  });
});
