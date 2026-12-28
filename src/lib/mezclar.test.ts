import { describe, expect, it } from "vitest";
import { puede, type Accion } from "./permisos";

/**
 * Encargo `gdd/encargos/mezclar.md` (FR-049). Lógica pura en `src/lib/mezclar.ts`:
 * mezclarCola(cola, porEstilo, azar) y textoConfirmarMezcla(n, repartirActivo).
 * Se carga dentro de cada test para que, mientras no exista, fallen solo estos.
 */
const mezclar = async () => {
  const m = await import("./mezclar");
  return m;
};

type Cancion = { id: string; estiloId: string | null; movidaAMano: boolean };

/** Azar determinista (mulberry32): mismo número, misma secuencia; valores en [0, 1). */
const azarCon = (semilla: number) => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const SEMILLAS = [1, 2, 3, 7, 42, 99, 123, 2024, 31337, 65535];

const cancion = (id: string, estiloId: string | null = null, movidaAMano = false): Cancion => ({ id, estiloId, movidaAMano });

/** 10 canciones sin estilo ni movidas. */
const diez = (): Cancion[] => Array.from({ length: 10 }, (_, i) => cancion(`c${i}`));

/** Cola con bloques de estilo, una sin estilo y huecos alternos. */
const conEstilos = (): Cancion[] => [
  cancion("r1", "rock"),
  cancion("r2", "rock"),
  cancion("r3", "rock"),
  cancion("p1", "pop"),
  cancion("p2", "pop"),
  cancion("n1", null),
  cancion("r4", "rock"),
  cancion("n2", null),
  cancion("p3", "pop"),
  cancion("n3", null),
  cancion("p4", "pop"),
  cancion("r5", "rock"),
];

const ids = (cola: readonly Cancion[]) => cola.map((c) => c.id);
const estilos = (cola: readonly Cancion[]) => cola.map((c) => c.estiloId);

describe("Escenario 1: se mezcla", () => {
  it("el resultado es una permutación de la entrada (mismas canciones, mismos objetos, sin duplicados)", async () => {
    const { mezclarCola } = await mezclar();
    for (const s of SEMILLAS) {
      const cola = diez();
      const r = mezclarCola(cola, false, azarCon(s));
      expect(r).toHaveLength(cola.length);
      expect([...ids(r)].sort()).toEqual([...ids(cola)].sort());
      for (const c of r) expect(cola).toContain(c);
    }
  });

  it("con el mismo azar sale el mismo orden (determinista)", async () => {
    const { mezclarCola } = await mezclar();
    for (const s of SEMILLAS) {
      expect(ids(mezclarCola(diez(), false, azarCon(s)))).toEqual(ids(mezclarCola(diez(), false, azarCon(s))));
    }
  });

  it("con azares distintos salen órdenes distintos (el azar cuenta)", async () => {
    const { mezclarCola } = await mezclar();
    const ordenes = new Set(SEMILLAS.map((s) => ids(mezclarCola(diez(), false, azarCon(s))).join(",")));
    expect(ordenes.size).toBeGreaterThan(1);
  });

  it("con 10 canciones el orden cambia respecto al de entrada", async () => {
    const { mezclarCola } = await mezclar();
    const original = ids(diez()).join(",");
    const distintos = SEMILLAS.filter((s) => ids(mezclarCola(diez(), false, azarCon(s))).join(",") !== original);
    expect(distintos.length).toBeGreaterThan(0);
  });

  it("no modifica la entrada (ni el array ni las canciones)", async () => {
    const { mezclarCola } = await mezclar();
    const cola = conEstilos();
    cola[4] = { ...cola[4], movidaAMano: true };
    const copia = structuredClone(cola);
    const congelada = Object.freeze(cola.map((c) => Object.freeze(c)));
    for (const porEstilo of [false, true]) {
      const r = mezclarCola(congelada, porEstilo, azarCon(5));
      expect(r).toHaveLength(cola.length);
    }
    expect(cola).toEqual(copia);
  });

  it("cola vacía da una cola vacía", async () => {
    const { mezclarCola } = await mezclar();
    expect(mezclarCola([] as Cancion[], false, azarCon(1))).toEqual([]);
    expect(mezclarCola([] as Cancion[], true, azarCon(1))).toEqual([]);
  });

  it("una sola canción se queda igual", async () => {
    const { mezclarCola } = await mezclar();
    const una = [cancion("solo", "rock")];
    expect(ids(mezclarCola(una, false, azarCon(1)))).toEqual(["solo"]);
    expect(ids(mezclarCola(una, true, azarCon(1)))).toEqual(["solo"]);
  });
});

describe("Escenario 2: lo movido a mano se queda (y no puede pasar que se mueva una arrastrada)", () => {
  it("cada canción con movidaAMano conserva su índice con cualquier azar", async () => {
    const { mezclarCola } = await mezclar();
    const cola = diez().map((c, i) => (i === 2 || i === 5 || i === 9 ? { ...c, movidaAMano: true } : c));
    for (const s of SEMILLAS) {
      const r = mezclarCola(cola, false, azarCon(s));
      expect(r[2].id).toBe("c2");
      expect(r[5].id).toBe("c5");
      expect(r[9].id).toBe("c9");
      expect([...ids(r)].sort()).toEqual([...ids(cola)].sort());
    }
  });

  it("también con azares extremos (siempre 0 y casi 1)", async () => {
    const { mezclarCola } = await mezclar();
    const cola = diez().map((c, i) => (i === 0 || i === 3 ? { ...c, movidaAMano: true } : c));
    for (const azar of [() => 0, () => 0.999999]) {
      const r = mezclarCola(cola, false, azar);
      expect(r[0].id).toBe("c0");
      expect(r[3].id).toBe("c3");
      expect([...ids(r)].sort()).toEqual([...ids(cola)].sort());
    }
  });

  it("las no movidas se siguen mezclando entre los huecos libres", async () => {
    const { mezclarCola } = await mezclar();
    const cola = diez().map((c, i) => (i === 3 ? { ...c, movidaAMano: true } : c));
    const original = ids(cola).join(",");
    const distintos = SEMILLAS.filter((s) => ids(mezclarCola(cola, false, azarCon(s))).join(",") !== original);
    expect(distintos.length).toBeGreaterThan(0);
  });

  it("si todas están movidas a mano, el orden no cambia", async () => {
    const { mezclarCola } = await mezclar();
    const cola = diez().map((c) => ({ ...c, movidaAMano: true }));
    for (const s of SEMILLAS) {
      expect(ids(mezclarCola(cola, false, azarCon(s)))).toEqual(ids(cola));
      expect(ids(mezclarCola(cola, true, azarCon(s)))).toEqual(ids(cola));
    }
  });
});

describe("Escenario 3: bloques intactos con «Agrupar por estilo» (y no puede pasar que una cambie de bloque o de estilo)", () => {
  it("con porEstilo la secuencia de estiloId es la misma antes y después, también con null", async () => {
    const { mezclarCola } = await mezclar();
    const cola = conEstilos();
    for (const s of SEMILLAS) {
      const r = mezclarCola(cola, true, azarCon(s));
      expect(estilos(r)).toEqual(estilos(cola));
      expect([...ids(r)].sort()).toEqual([...ids(cola)].sort());
    }
  });

  it("con porEstilo y canciones movidas a mano: misma secuencia de estilos y las movidas en su índice", async () => {
    const { mezclarCola } = await mezclar();
    const cola = conEstilos().map((c, i) => (i === 1 || i === 5 || i === 8 ? { ...c, movidaAMano: true } : c));
    for (const s of SEMILLAS) {
      const r = mezclarCola(cola, true, azarCon(s));
      expect(estilos(r)).toEqual(estilos(cola));
      expect(r[1].id).toBe("r2");
      expect(r[5].id).toBe("n1");
      expect(r[8].id).toBe("p3");
    }
  });

  it("con porEstilo sí cambia qué canción de cada estilo va en cada hueco", async () => {
    const { mezclarCola } = await mezclar();
    const cola = conEstilos();
    const original = ids(cola).join(",");
    const distintos = SEMILLAS.filter((s) => ids(mezclarCola(cola, true, azarCon(s))).join(",") !== original);
    expect(distintos.length).toBeGreaterThan(0);
  });

  it("sin porEstilo, un hueco puede recibir una canción de otro estilo", async () => {
    const { mezclarCola } = await mezclar();
    const cola = conEstilos();
    const original = JSON.stringify(estilos(cola));
    const cambian = SEMILLAS.filter((s) => JSON.stringify(estilos(mezclarCola(cola, false, azarCon(s)))) !== original);
    expect(cambian.length).toBeGreaterThan(0);
  });
});

describe("Escenario 4: reparto apagado — texto de confirmación", () => {
  it("sin reparto: «¿Mezclar las N canciones pendientes?»", async () => {
    const { textoConfirmarMezcla } = await mezclar();
    expect(textoConfirmarMezcla(10, false)).toBe("¿Mezclar las 10 canciones pendientes?");
    expect(textoConfirmarMezcla(2, false)).toBe("¿Mezclar las 2 canciones pendientes?");
  });

  it("con «Repartir turnos» activo añade « Se desactivará «Repartir turnos».»", async () => {
    const { textoConfirmarMezcla } = await mezclar();
    expect(textoConfirmarMezcla(10, true)).toBe("¿Mezclar las 10 canciones pendientes? Se desactivará «Repartir turnos».");
    expect(textoConfirmarMezcla(3, true)).toBe("¿Mezclar las 3 canciones pendientes? Se desactivará «Repartir turnos».");
  });
});

describe("Escenario 5: solo anfitrión y administradores (y no puede pasar que un invitado mezcle)", () => {
  it("puede(rol, \"mezclarCola\") es true para host y admin, y false para guest", () => {
    const accion = "mezclarCola" as Accion;
    expect(puede("host", accion)).toBe(true);
    expect(puede("admin", accion)).toBe(true);
    expect(puede("guest", accion)).toBe(false);
  });
});
