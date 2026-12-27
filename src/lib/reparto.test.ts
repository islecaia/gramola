import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ordenDeReproduccion, ordenarPorBloques, type Estilo, type Turno } from "./estilos";
import { indiceAlAnadir, ordenPorRondas } from "./reparto";

/**
 * Encargo `gdd/encargos/repartir-turnos.md` (FR-044): repartir turnos entre quienes añaden canciones.
 */

type Cancion = { id: string; anadidaPor: string | null };

/** «A1» = 1.ª canción de A en llegar. Una id que empieza por «n» no tiene autor (null). */
function cola(...ids: string[]): Cancion[] {
  return ids.map((id) => ({ id, anadidaPor: id.startsWith("n") ? null : id[0] }));
}
const ids = (lista: readonly { id: string }[]) => lista.map((c) => c.id);
const autores = (...a: (string | null)[]) => a.map((anadidaPor) => ({ anadidaPor }));

describe("repartir-turnos, escenario 1 (al activarlo se reparte): ordenPorRondas", () => {
  it("A1, A2, A3, B1, C1 queda A1, B1, C1, A2, A3", () => {
    expect(ids(ordenPorRondas(cola("A1", "A2", "A3", "B1", "C1")))).toEqual(["A1", "B1", "C1", "A2", "A3"]);
  });

  it("dentro de cada ronda, en el orden en que estaban en la cola", () => {
    expect(ids(ordenPorRondas(cola("B1", "A1", "A2", "C1", "B2", "C2", "A3")))).toEqual([
      "B1", "A1", "C1", "A2", "B2", "C2", "A3",
    ]);
  });

  it("conserva todas las canciones, sin perder ni repetir ninguna (qué no puede pasar)", () => {
    const original = cola("A1", "A2", "B1", "A3", "C1", "B2", "n1", "C2", "n2", "A4");
    const r = ordenPorRondas(original);
    expect(r).toHaveLength(original.length);
    expect(new Set(r).size).toBe(original.length);
    for (const c of original) expect(r).toContain(c);
  });

  it("cada persona conserva el orden de sus canciones", () => {
    const original = cola("A1", "A2", "B1", "A3", "C1", "B2", "C2", "A4", "B3");
    const r = ids(ordenPorRondas(original));
    for (const p of ["A", "B", "C"]) {
      expect(r.filter((id) => id[0] === p)).toEqual(ids(original).filter((id) => id[0] === p));
    }
  });

  it("no modifica el array que recibe", () => {
    const original = cola("A1", "A2", "A3", "B1", "C1");
    const copia = [...original];
    const r = ordenPorRondas(original);
    expect(original).toEqual(copia);
    expect(r).not.toBe(original);
  });

  it("las canciones sin autor (null) cuentan cada una como una persona distinta", () => {
    expect(ids(ordenPorRondas(cola("A1", "A2", "n1", "n2", "B1")))).toEqual(["A1", "n1", "n2", "B1", "A2"]);
  });

  it("cola vacía: devuelve una cola vacía", () => {
    expect(ordenPorRondas([])).toEqual([]);
  });

  it("si ya está repartida, no cambia", () => {
    expect(ids(ordenPorRondas(cola("A1", "B1", "C1", "A2", "B2")))).toEqual(["A1", "B1", "C1", "A2", "B2"]);
  });
});

describe("repartir-turnos, escenario 2 (lo nuevo entra en su turno): indiceAlAnadir", () => {
  const ejemplo = autores("A", "B", "C", "A", "B", "A");

  it("ejemplo del encargo: con [A, B, C, A, B, A], una nueva de C va en 5", () => {
    expect(indiceAlAnadir(ejemplo, "C")).toBe(5);
  });

  it("ejemplo del encargo: con [A, B, C, A, B, A], una nueva de D va en 3", () => {
    expect(indiceAlAnadir(ejemplo, "D")).toBe(3);
  });

  it("ejemplo del encargo: con [A, B, C, A, B, A], una nueva de A va en 6 (al final)", () => {
    expect(indiceAlAnadir(ejemplo, "A")).toBe(6);
  });

  it("cola vacía: va en 0", () => {
    expect(indiceAlAnadir([], "A")).toBe(0);
  });

  it("con canciones de autor null: cada una es de la ronda 1 y la primera de alguien va detrás de ellas", () => {
    expect(indiceAlAnadir(autores(null, null, "A"), "B")).toBe(3);
    expect(indiceAlAnadir(autores("A", "A", null, "A"), "B")).toBe(3);
  });

  it("con canciones de autor null: la segunda de alguien va al final de la ronda 2", () => {
    // Rondas: A1(1), null(1), A2(2), null(1), A3(3), B1(1). B tiene 1 → ronda 2 → detrás de B1 (índice 5) → 6.
    expect(indiceAlAnadir(autores("A", null, "A", null, "A", "B"), "B")).toBe(6);
    expect(indiceAlAnadir(autores("B", null, "A", "A", "A"), "B")).toBe(4);
  });

  it("la tercera canción de una persona va al final de la ronda 3", () => {
    // Rondas: A1 B1 A2 B2 A3 A4 → B tiene 2 → ronda 3 → detrás de A3 (índice 4) → 5.
    expect(indiceAlAnadir(autores("A", "B", "A", "B", "A", "A"), "B")).toBe(5);
  });

  it("añadiendo una a una con indiceAlAnadir sale lo mismo que ordenPorRondas del orden de llegada", () => {
    const llegada = cola("A1", "A2", "A3", "B1", "C1", "B2", "A4", "D1", "C2");
    const q: Cancion[] = [];
    for (const c of llegada) q.splice(indiceAlAnadir(q, c.anadidaPor!), 0, c);
    expect(ids(q)).toEqual(ids(ordenPorRondas(llegada)));
    expect(ids(q)).toEqual(["A1", "B1", "C1", "D1", "A2", "B2", "C2", "A3", "A4"]);
  });
});

describe("repartir-turnos, escenario 3 (lo arrastrado se queda): indiceAlAnadir solo inserta", () => {
  it("en una cola arrastrada (no repartida), el índice está entre 0 y cola.length y las demás no cambian de orden", () => {
    const arrastrada = cola("B1", "A1", "A2", "A3", "C1", "B2");
    const antes = ids(arrastrada);
    for (const persona of ["A", "B", "C", "D"]) {
      const i = indiceAlAnadir(arrastrada, persona);
      expect(Number.isInteger(i)).toBe(true);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThanOrEqual(arrastrada.length);
      const nueva = [...arrastrada];
      nueva.splice(i, 0, { id: "NUEVA", anadidaPor: persona });
      expect(ids(nueva).filter((id) => id !== "NUEVA")).toEqual(antes);
    }
    expect(ids(arrastrada)).toEqual(antes);
  });

  it("no modifica la cola que recibe", () => {
    const arrastrada = cola("A1", "A2", "B1");
    const copia = [...arrastrada];
    indiceAlAnadir(arrastrada, "C");
    expect(arrastrada).toEqual(copia);
  });

  it("una canción arrastrada al final no se mueve: la nueva entra en su ronda delante de ella", () => {
    // A1 A2 B1 (B1 arrastrada detrás de A2). Rondas: A1(1) A2(2) B1(1). C es ronda 1 → detrás de B1 → 3.
    expect(indiceAlAnadir(autores("A", "A", "B"), "C")).toBe(3);
    // B1 arrastrada delante: B1 A1 A2 A3. Una 2.ª de B (ronda 2) va detrás de A2 → 3.
    expect(indiceAlAnadir(autores("B", "A", "A", "A"), "B")).toBe(3);
  });
});

describe("repartir-turnos, escenario 4 (con estilos, variedad de personas): ordenarPorBloques con repartir", () => {
  const ESTILOS: Estilo[] = [
    { id: "pop", nombre: "Pop", posicion: 0 },
    { id: "rock", nombre: "Rock", posicion: 1 },
    { id: "otros", nombre: "Otros", posicion: 2 },
  ];
  /** «pA1» = 1.ª de pop de A; «rB2» = 2.ª de rock de B. */
  function colaEstilos(...lista: string[]) {
    const estilo: Record<string, string> = { p: "pop", r: "rock", o: "otros" };
    return lista.map((id) => ({ id, estiloId: estilo[id[0]] ?? null, anadidaPor: id[1] === "n" ? null : id[1] }));
  }
  const bloques = (b: { estiloId: string; canciones: { id: string }[] }[]) => b.map((x) => [x.estiloId, ids(x.canciones)]);

  it("Pop A1, A2, B1 en bloques de 2: el primer bloque de Pop es A1 y B1", () => {
    const r = ordenarPorBloques(colaEstilos("pA1", "pA2", "pB1"), ESTILOS, 2, null, true);
    expect(bloques(r)).toEqual([
      ["pop", ["pA1", "pB1"]],
      ["pop", ["pA2"]],
    ]);
  });

  it("cada bloque coge primero una de cada persona distinta (bloques de 3 con A1, A2, A3, B1, C1)", () => {
    const r = ordenarPorBloques(colaEstilos("pA1", "pA2", "pA3", "pB1", "pC1"), ESTILOS, 3, null, true);
    expect(bloques(r)).toEqual([
      ["pop", ["pA1", "pB1", "pC1"]],
      ["pop", ["pA2", "pA3"]],
    ]);
  });

  it("con varios estilos: cada bloque reparte entre personas y los estilos se alternan como hoy", () => {
    const c = colaEstilos("pA1", "pA2", "rB1", "rB2", "pB1", "rA1");
    expect(bloques(ordenarPorBloques(c, ESTILOS, 2, null, true))).toEqual([
      ["pop", ["pA1", "pB1"]],
      ["rock", ["rB1", "rA1"]],
      ["pop", ["pA2"]],
      ["rock", ["rB2"]],
    ]);
  });

  it("con turno: el bloque en curso también se completa repartiendo entre personas", () => {
    const turno: Turno = { estiloId: "pop", enBloque: 1 };
    const c = colaEstilos("pA1", "pA2", "pB1", "rC1");
    expect(bloques(ordenarPorBloques(c, ESTILOS, 3, turno, true))).toEqual([
      ["pop", ["pA1", "pB1"]],
      ["rock", ["rC1"]],
      ["pop", ["pA2"]],
    ]);
  });

  it("con repartir no se pierde ni se repite ninguna canción y cada persona conserva su orden dentro de cada estilo", () => {
    const c = colaEstilos("pA1", "pA2", "rB1", "pA3", "rB2", "pB1", "rA1", "pC1", "rA2", "on1", "pn1");
    const plano = ordenDeReproduccion(c, ESTILOS, 2, null, true);
    expect(plano).toHaveLength(c.length);
    expect(new Set(plano).size).toBe(c.length);
    for (const cancion of c) expect(plano).toContain(cancion);
    // Los bloques alternan estilos: entre estilos distintos el orden de una persona puede cambiar; dentro de un estilo, no.
    for (const p of ["A", "B", "C"]) {
      for (const e of ["p", "r", "o"]) {
        const dePyE = (id: string) => id[1] === p && id[0] === e;
        expect(ids(plano).filter(dePyE)).toEqual(ids(c).filter(dePyE));
      }
    }
  });

  it("ordenDeReproduccion con repartir da la lista plana repartida", () => {
    expect(ids(ordenDeReproduccion(colaEstilos("pA1", "pA2", "pB1"), ESTILOS, 2, null, true))).toEqual([
      "pA1", "pB1", "pA2",
    ]);
  });

  it("no modifica la cola que recibe", () => {
    const c = colaEstilos("pA1", "pA2", "pB1", "rC1");
    const copia = [...c];
    ordenarPorBloques(c, ESTILOS, 2, null, true);
    expect(c).toEqual(copia);
  });

  describe("con repartir en false o sin el parámetro, el resultado es el de hoy", () => {
    it("Pop A1, A2, B1 en bloques de 2: A1, A2 y luego B1", () => {
      const c = colaEstilos("pA1", "pA2", "pB1");
      const hoy = [
        ["pop", ["pA1", "pA2"]],
        ["pop", ["pB1"]],
      ];
      expect(bloques(ordenarPorBloques(c, ESTILOS, 2, null))).toEqual(hoy);
      expect(bloques(ordenarPorBloques(c, ESTILOS, 2, null, false))).toEqual(hoy);
    });

    it("varios estilos: mismos bloques que hoy", () => {
      const c = colaEstilos("pA1", "pA2", "rB1", "rB2", "pB1", "rA1");
      const hoy = [
        ["pop", ["pA1", "pA2"]],
        ["rock", ["rB1", "rB2"]],
        ["pop", ["pB1"]],
        ["rock", ["rA1"]],
      ];
      expect(bloques(ordenarPorBloques(c, ESTILOS, 2, null))).toEqual(hoy);
      expect(bloques(ordenarPorBloques(c, ESTILOS, 2, null, false))).toEqual(hoy);
    });

    it("con turno: mismos bloques que hoy", () => {
      const turno: Turno = { estiloId: "pop", enBloque: 1 };
      const c = colaEstilos("pA1", "pA2", "pB1", "rC1");
      const hoy = [
        ["pop", ["pA1", "pA2"]],
        ["rock", ["rC1"]],
        ["pop", ["pB1"]],
      ];
      expect(bloques(ordenarPorBloques(c, ESTILOS, 3, turno))).toEqual(hoy);
      expect(bloques(ordenarPorBloques(c, ESTILOS, 3, turno, false))).toEqual(hoy);
    });

    it("ordenDeReproduccion con false da lo mismo que sin el parámetro", () => {
      const c = colaEstilos("pA1", "pA2", "rB1", "pB1", "rA1", "on1");
      expect(ids(ordenDeReproduccion(c, ESTILOS, 2, null, false))).toEqual(ids(ordenDeReproduccion(c, ESTILOS, 2, null)));
      expect(ids(ordenDeReproduccion(c, ESTILOS, 2, null))).toEqual(["pA1", "pA2", "rB1", "rA1", "pB1", "on1"]);
    });
  });
});

describe("repartir-turnos, escenario 5 (apagado, todo igual): migración 0014", () => {
  const ruta = fileURLToPath(new URL("../../supabase/migrations/0014_repartir_turnos.sql", import.meta.url));
  // Sin comentarios: el «Cómo deshacerlo» nombra el drop column sin ejecutarlo.
  const sql = () =>
    existsSync(ruta)
      ? readFileSync(ruta, "utf8")
          .toLowerCase()
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/--[^\n]*/g, "")
      : "";

  it("existe la migración 0014_repartir_turnos.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("añade share_turns boolean not null default false a rooms (apagado por defecto)", () => {
    expect(sql()).toMatch(
      /alter\s+table\s+(public\.)?rooms\s+add\s+column\s+(if\s+not\s+exists\s+)?share_turns\s+boolean\s+not\s+null\s+default\s+false\b/,
    );
  });

  it("no borra nada fuera de los comentarios", () => {
    expect(sql()).not.toMatch(/\bdrop\b/);
  });
});
