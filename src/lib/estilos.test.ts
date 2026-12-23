import { describe, expect, it } from "vitest";
import {
  MENSAJE_RANGO_BLOQUE,
  estiloReserva,
  rotacionTrasMoverGrupos,
  ordenDeReproduccion,
  ordenarPorBloques,
  turnoActual,
  validarListaEstilos,
  validarTamanoBloque,
  type Estilo,
} from "./estilos";

const ESTILOS: Estilo[] = [
  { id: "pop", nombre: "Pop", posicion: 0 },
  { id: "rock", nombre: "Rock", posicion: 1 },
  { id: "lat", nombre: "Latino", posicion: 2 },
  { id: "elec", nombre: "Electrónica", posicion: 3 },
  { id: "otros", nombre: "Otros", posicion: 4 },
];

/** Canciones de prueba: «p1» es la 1.ª de pop, etc. En el orden en que se añadieron. */
function cola(...ids: string[]) {
  const estilo: Record<string, string> = { p: "pop", r: "rock", l: "lat", e: "elec", o: "otros" };
  return ids.map((id) => ({ id, estiloId: estilo[id[0]] ?? null }));
}
const ids = (lista: { id: string }[]) => lista.map((c) => c.id);

describe("ordenarPorBloques (FR-028)", () => {
  it("test independiente de HU9: 15 canciones mezcladas, bloques de 5 → 5 pop, 5 rock, 5 latino", () => {
    const mezcla = cola("l1", "p1", "r1", "p2", "l2", "r2", "p3", "r3", "l3", "p4", "r4", "l4", "p5", "l5", "r5");
    const bloques = ordenarPorBloques(mezcla, ESTILOS, 5, null);
    expect(bloques.map((b) => [b.estiloId, ids(b.canciones)])).toEqual([
      ["pop", ["p1", "p2", "p3", "p4", "p5"]],
      ["rock", ["r1", "r2", "r3", "r4", "r5"]],
      ["lat", ["l1", "l2", "l3", "l4", "l5"]],
    ]);
  });

  it("escenario 3: tras el último estilo vuelve a empezar por el primero con las que quedan", () => {
    const orden = ordenDeReproduccion(cola("p1", "p2", "p3", "r1", "l1", "l2"), ESTILOS, 2, null);
    expect(ids(orden)).toEqual(["p1", "p2", "r1", "l1", "l2", "p3"]);
  });

  it("escenario 4: si a un estilo le quedan menos que el bloque, suenan las que tenga y se pasa al siguiente", () => {
    const bloques = ordenarPorBloques(cola("p1", "r1", "r2", "r3"), ESTILOS, 3, null);
    expect(bloques.map((b) => ids(b.canciones))).toEqual([["p1"], ["r1", "r2", "r3"]]);
  });

  it("escenario 5: los estilos sin canciones se saltan", () => {
    const bloques = ordenarPorBloques(cola("e1", "p1"), ESTILOS, 5, null);
    expect(bloques.map((b) => b.estiloId)).toEqual(["pop", "elec"]);
  });

  it("si solo queda un estilo, sus bloques van seguidos", () => {
    const bloques = ordenarPorBloques(cola("p1", "p2", "p3"), ESTILOS, 2, null);
    expect(bloques.map((b) => [b.estiloId, ids(b.canciones)])).toEqual([
      ["pop", ["p1", "p2"]],
      ["pop", ["p3"]],
    ]);
  });

  it("las canciones sin estilo o con un estilo borrado van a «Otros»", () => {
    const sueltas = [{ id: "x", estiloId: null }, { id: "y", estiloId: "borrado" }, ...cola("p1")];
    const bloques = ordenarPorBloques(sueltas, ESTILOS, 5, null);
    expect(bloques.map((b) => [b.estiloId, ids(b.canciones)])).toEqual([
      ["pop", ["p1"]],
      ["otros", ["x", "y"]],
    ]);
  });

  it("respeta el orden de rotación de la sala, no el de la lista", () => {
    const alReves = ESTILOS.map((e, i) => ({ ...e, posicion: ESTILOS.length - 1 - i }));
    expect(ids(ordenDeReproduccion(cola("p1", "r1", "o1"), alReves, 5, null))).toEqual(["o1", "r1", "p1"]);
  });

  it("con un bloque a medias, primero lo completa y sigue por el estilo siguiente", () => {
    const orden = ordenDeReproduccion(cola("p1", "p2", "p3", "r1", "l1"), ESTILOS, 3, { estiloId: "pop", enBloque: 2 });
    expect(ids(orden)).toEqual(["p1", "r1", "l1", "p2", "p3"]);
  });

  it("con el bloque completo, empieza por el estilo siguiente", () => {
    const orden = ordenDeReproduccion(cola("p1", "r1", "l1"), ESTILOS, 3, { estiloId: "rock", enBloque: 0 });
    expect(ids(orden)).toEqual(["l1", "p1", "r1"]);
  });

  it("si el bloque a medias ya no tiene canciones, pasa al siguiente", () => {
    const orden = ordenDeReproduccion(cola("r1", "l1"), ESTILOS, 3, { estiloId: "pop", enBloque: 1 });
    expect(ids(orden)).toEqual(["r1", "l1"]);
  });

  it("si el estilo del turno ya no existe, empieza por el primero", () => {
    expect(ids(ordenDeReproduccion(cola("r1", "p1"), ESTILOS, 3, { estiloId: "borrado", enBloque: 1 }))).toEqual(["p1", "r1"]);
  });

  it("cola vacía, sin bloques", () => expect(ordenarPorBloques([], ESTILOS, 5, null)).toEqual([]));
});

describe("turnoActual", () => {
  it("cuenta las seguidas del mismo estilo desde la más reciente", () => {
    expect(turnoActual(cola("p9", "p8", "r1", "p1"), ESTILOS, 5)).toEqual({ estiloId: "pop", enBloque: 2 });
  });
  it("un bloque justo completo da 0 (toca el siguiente estilo)", () => {
    expect(turnoActual(cola("r3", "r2", "r1", "p1"), ESTILOS, 3)).toEqual({ estiloId: "rock", enBloque: 0 });
  });
  it("dos bloques seguidos del mismo estilo (los demás estaban vacíos)", () => {
    expect(turnoActual(cola("p4", "p3", "p2", "p1"), ESTILOS, 3)).toEqual({ estiloId: "pop", enBloque: 1 });
  });
  it("sin historial, o lo último es de antes de activar el modo (sin estilo): empieza de cero", () => {
    expect(turnoActual([], ESTILOS, 5)).toBeNull();
    expect(turnoActual([{ estiloId: null }, ...cola("p1")], ESTILOS, 5)).toBeNull();
  });
  it("una sin estilo corta el bloque", () => {
    expect(turnoActual([...cola("p2"), { estiloId: null }, ...cola("p1")], ESTILOS, 5)).toEqual({ estiloId: "pop", enBloque: 1 });
  });

  it("simulación: con 15 canciones y bloques de 5 suena pop, rock, latino y vuelve a pop", () => {
    let pendientes = cola("l1", "p1", "r1", "p2", "l2", "r2", "p3", "r3", "l3", "p4", "r4", "l4", "p5", "l5", "r5", "p6");
    const sonadas: { id: string; estiloId: string | null }[] = [];
    while (pendientes.length) {
      const turno = turnoActual(sonadas, ESTILOS, 5);
      const siguiente = ordenDeReproduccion(pendientes, ESTILOS, 5, turno)[0];
      sonadas.unshift(siguiente);
      pendientes = pendientes.filter((c) => c !== siguiente);
    }
    expect(ids([...sonadas].reverse())).toEqual([
      "p1", "p2", "p3", "p4", "p5", "r1", "r2", "r3", "r4", "r5", "l1", "l2", "l3", "l4", "l5", "p6",
    ]);
  });
});

describe("validarTamanoBloque (FR-027)", () => {
  it("acepta de 1 a 20", () => {
    expect(validarTamanoBloque(1)).toBe(1);
    expect(validarTamanoBloque("20")).toBe(20);
  });
  it("rechaza fuera de rango y basura", () => {
    for (const v of [0, 21, 2.5, "", "x", null, undefined]) expect(validarTamanoBloque(v)).toBeNull();
  });
  it("el mensaje dice el rango", () => expect(MENSAJE_RANGO_BLOQUE).toBe("Las canciones por bloque tienen que estar entre 1 y 20."));
});

describe("validarListaEstilos (FR-026)", () => {
  it("limpia nombres y conserva ids y orden", () => {
    expect(validarListaEstilos([{ id: "a", nombre: "  Pop  " }, { nombre: "Indie  rock" }, { nombre: "Otros" }])).toEqual({
      ok: true,
      estilos: [
        { id: "a", nombre: "Pop" },
        { id: null, nombre: "Indie rock" },
        { id: null, nombre: "Otros" },
      ],
    });
  });
  it("«Otros» es obligatorio", () => expect(validarListaEstilos([{ nombre: "Pop" }]).ok).toBe(false));
  it("sin repetidos (sin mirar tildes ni mayúsculas)", () =>
    expect(validarListaEstilos([{ nombre: "Electrónica" }, { nombre: "electronica" }, { nombre: "Otros" }]).ok).toBe(false));
  it("sin nombres vacíos ni lista vacía", () => {
    expect(validarListaEstilos([{ nombre: " " }, { nombre: "Otros" }]).ok).toBe(false);
    expect(validarListaEstilos([]).ok).toBe(false);
    expect(validarListaEstilos("Pop").ok).toBe(false);
  });
});

describe("estiloReserva", () => {
  it("es «Otros»", () => expect(estiloReserva(ESTILOS)?.id).toBe("otros"));
  it("o el último si no hay «Otros»", () => expect(estiloReserva(ESTILOS.slice(0, 3))?.id).toBe("lat"));
});

describe("rotacionTrasMoverGrupos (arrastrar grupos en la cola)", () => {
  const ids = (l: Estilo[]) => l.map((e) => e.id);
  it("sin turno, la rotación es el orden visible y después los vacíos", () => {
    expect(ids(rotacionTrasMoverGrupos(ESTILOS, ["rock", "pop", "elec"], null))).toEqual(["rock", "pop", "elec", "lat", "otros"]);
  });
  it("con turno, su estilo va detrás de los movidos para que la cola empiece por el primero", () => {
    expect(ids(rotacionTrasMoverGrupos(ESTILOS, ["elec", "pop"], "rock"))).toEqual(["elec", "pop", "rock", "lat", "otros"]);
  });
  it("lo que se ve en la cola es lo que se soltó", () => {
    const c = cola("p1", "r1", "l1", "e1", "r2");
    for (const [visible, turno] of [
      [["lat", "elec", "pop"], { estiloId: "rock", enBloque: 1 }],
      [["elec", "lat", "pop", "rock"], { estiloId: "rock", enBloque: 0 }],
      [["rock", "elec", "pop", "lat"], null],
    ] as const) {
      const rotacion = rotacionTrasMoverGrupos(ESTILOS, visible, turno?.estiloId ?? null);
      const bloques = ordenarPorBloques(c, rotacion, 1, turno).map((b) => b.estiloId);
      const sinTurno = turno?.enBloque ? bloques.slice(1) : bloques;
      expect(sinTurno.slice(0, visible.length)).toEqual(visible);
    }
  });
  it("renumera las posiciones", () =>
    expect(rotacionTrasMoverGrupos(ESTILOS, ["rock"], null).map((e) => e.posicion)).toEqual([0, 1, 2, 3, 4]));
});
