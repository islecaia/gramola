import { describe, expect, it } from "vitest";
import type { EstadoCancion } from "./tipos";

/**
 * Encargo `gdd/encargos/ranking.md` (FR-051). Lógica pura en `src/lib/ranking.ts`:
 * TOP_TELE, MEDALLAS, calcularRanking y rankingEnTele.
 * Se carga dentro de cada test para que, mientras no exista, fallen solo estos.
 */
const ranking = async () => {
  const m = await import("./ranking");
  return m;
};

type Cancion = { anadidaPor: string | null; estado: EstadoCancion; anadidaEl: string };
type Persona = { id: string; alias: string; fuera: boolean };

const c = (anadidaPor: string | null, estado: EstadoCancion, minuto: number): Cancion => ({
  anadidaPor,
  estado,
  anadidaEl: new Date(Date.UTC(2026, 11, 28, 22, minuto)).toISOString(),
});

const ANA: Persona = { id: "p-ana", alias: "Ana", fuera: false };
const LUIS: Persona = { id: "p-luis", alias: "Luis", fuera: false };
const MARTA: Persona = { id: "p-marta", alias: "Marta", fuera: false };

describe("Escenario 1: cuenta bien", () => {
  it("Ana con una sonada, una saltada, una en cola y una quitada sale con 3; Gramola (null) no sale", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [
      c("p-ana", "played", 1),
      c("p-ana", "skipped", 2),
      c("p-ana", "queued", 3),
      c("p-ana", "removed", 4),
      c(null, "played", 5),
      c(null, "queued", 6),
    ];
    expect(calcularRanking(canciones, [ANA])).toEqual([{ id: "p-ana", alias: "Ana", canciones: 3 }]);
  });

  it("cuentan los cuatro estados: en cola, sonando, sonada y saltada", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [
      c("p-ana", "queued", 1),
      c("p-ana", "playing", 2),
      c("p-ana", "played", 3),
      c("p-ana", "skipped", 4),
    ];
    expect(calcularRanking(canciones, [ANA])).toEqual([{ id: "p-ana", alias: "Ana", canciones: 4 }]);
  });

  it("no puede pasar: que cuenten las quitadas (removed)", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [c("p-ana", "played", 1), c("p-luis", "removed", 2), c("p-luis", "removed", 3)];
    expect(calcularRanking(canciones, [ANA, LUIS])).toEqual([{ id: "p-ana", alias: "Ana", canciones: 1 }]);
  });

  it("no puede pasar: que cuenten las de Gramola (added_by null)", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [c(null, "played", 1), c(null, "playing", 2), c(null, "queued", 3)];
    expect(calcularRanking(canciones, [ANA])).toEqual([]);
  });

  it("una persona que está fuera de la sala no sale aunque tenga canciones", async () => {
    const { calcularRanking } = await ranking();
    const fuera: Persona = { id: "p-luis", alias: "Luis", fuera: true };
    const canciones = [c("p-luis", "played", 1), c("p-luis", "queued", 2), c("p-ana", "played", 3)];
    expect(calcularRanking(canciones, [ANA, fuera])).toEqual([{ id: "p-ana", alias: "Ana", canciones: 1 }]);
  });

  it("una persona que no está en la lista de personas no sale", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [c("p-desconocida", "played", 1), c("p-desconocida", "played", 2), c("p-ana", "queued", 3)];
    expect(calcularRanking(canciones, [ANA])).toEqual([{ id: "p-ana", alias: "Ana", canciones: 1 }]);
  });

  it("quien tiene 0 canciones no sale (ni quien solo tiene quitadas)", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [c("p-ana", "played", 1), c("p-marta", "removed", 2)];
    expect(calcularRanking(canciones, [ANA, LUIS, MARTA])).toEqual([{ id: "p-ana", alias: "Ana", canciones: 1 }]);
  });

  it("sin canciones, la lista está vacía", async () => {
    const { calcularRanking } = await ranking();
    expect(calcularRanking([], [ANA, LUIS])).toEqual([]);
  });

  it("cada entrada lleva solo id, alias y canciones, con el alias de la lista de personas", async () => {
    const { calcularRanking } = await ranking();
    const [primera] = calcularRanking([c("p-ana", "played", 1)], [ANA]);
    expect(Object.keys(primera).sort()).toEqual(["alias", "canciones", "id"]);
    expect(primera.alias).toBe("Ana");
  });
});

describe("Escenario 2: orden y empates", () => {
  it("de más a menos canciones", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [
      c("p-ana", "played", 1),
      c("p-luis", "played", 2),
      c("p-luis", "played", 3),
      c("p-marta", "queued", 4),
      c("p-marta", "queued", 5),
      c("p-marta", "queued", 6),
    ];
    expect(calcularRanking(canciones, [ANA, LUIS, MARTA])).toEqual([
      { id: "p-marta", alias: "Marta", canciones: 3 },
      { id: "p-luis", alias: "Luis", canciones: 2 },
      { id: "p-ana", alias: "Ana", canciones: 1 },
    ]);
  });

  it("Ana y Luis con 2 cada uno: Luis añadió antes su segunda, Luis va primero", async () => {
    const { calcularRanking } = await ranking();
    // Ana añade la primera antes que nadie, pero Luis llega antes a 2.
    const canciones = [
      c("p-ana", "played", 1),
      c("p-luis", "played", 2),
      c("p-luis", "played", 3),
      c("p-ana", "queued", 4),
    ];
    expect(calcularRanking(canciones, [ANA, LUIS])).toEqual([
      { id: "p-luis", alias: "Luis", canciones: 2 },
      { id: "p-ana", alias: "Ana", canciones: 2 },
    ]);
  });

  it("el desempate mira la fecha (anadidaEl), no el orden en que llegan las canciones", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [
      c("p-ana", "queued", 4),
      c("p-luis", "played", 3),
      c("p-ana", "played", 1),
      c("p-luis", "played", 2),
    ];
    expect(calcularRanking(canciones, [ANA, LUIS]).map((r) => r.id)).toEqual(["p-luis", "p-ana"]);
  });

  it("si llegaron a la vez a esa cifra, se ordena por alias", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [
      c("p-luis", "played", 1),
      c("p-ana", "played", 2),
      c("p-luis", "played", 5),
      c("p-ana", "played", 5),
    ];
    expect(calcularRanking(canciones, [LUIS, ANA]).map((r) => r.alias)).toEqual(["Ana", "Luis"]);
  });

  it("no modifica las listas de entrada", async () => {
    const { calcularRanking } = await ranking();
    const canciones = [
      c("p-ana", "queued", 4),
      c(null, "played", 1),
      c("p-luis", "removed", 2),
      c("p-luis", "played", 3),
    ];
    const personas = [LUIS, ANA, { id: "p-marta", alias: "Marta", fuera: true }];
    const copiaCanciones = structuredClone(canciones);
    const copiaPersonas = structuredClone(personas);
    calcularRanking(Object.freeze(canciones.map((x) => Object.freeze({ ...x }))), Object.freeze(personas.map((p) => Object.freeze({ ...p }))));
    calcularRanking(canciones, personas);
    expect(canciones).toEqual(copiaCanciones);
    expect(personas).toEqual(copiaPersonas);
  });
});

describe("Escenario 3: top 3 en la tele", () => {
  it("TOP_TELE es 3", async () => {
    const { TOP_TELE } = await ranking();
    expect(TOP_TELE).toBe(3);
  });

  it("MEDALLAS son 🥇🥈🥉, una por puesto del top", async () => {
    const { MEDALLAS, TOP_TELE } = await ranking();
    expect([...MEDALLAS]).toEqual(["🥇", "🥈", "🥉"]);
    expect(MEDALLAS.length).toBe(TOP_TELE);
  });
});

describe("Escenario 4: se puede apagar (rankingEnTele)", () => {
  const casos: [boolean, boolean, boolean, boolean][] = [
    // mostrarFranja, mostrarRanking, nombresOcultos, esperado
    [true, true, false, true],
    [true, true, true, false],
    [true, false, false, false],
    [true, false, true, false],
    [false, true, false, false],
    [false, true, true, false],
    [false, false, false, false],
    [false, false, true, false],
  ];

  for (const [mostrarFranja, mostrarRanking, nombresOcultos, esperado] of casos) {
    it(`franja ${mostrarFranja}, ranking ${mostrarRanking}, nombres ocultos ${nombresOcultos} → ${esperado}`, async () => {
      const { rankingEnTele } = await ranking();
      expect(rankingEnTele({ mostrarFranja, mostrarRanking, nombresOcultos })).toBe(esperado);
    });
  }

  it("no puede pasar: que salgan nombres en la tele con «Nombres ocultos» activo", async () => {
    const { rankingEnTele } = await ranking();
    expect(rankingEnTele({ mostrarFranja: true, mostrarRanking: true, nombresOcultos: true })).toBe(false);
  });
});
