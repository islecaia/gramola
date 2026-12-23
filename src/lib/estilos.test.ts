import { describe, expect, it } from "vitest";
import {
  MENSAJE_RANGO_BLOQUE,
  estiloReserva,
  colaTrasMoverGrupos,
  ordenDeReproduccion,
  ordenarPorBloques,
  turnoActual,
  avisoEstiloNoAdmitido,
  estilosQueSalenDeLaCola,
  validarListaEstilos,
  validarTamanoBloque,
  type Estilo,
  type Turno,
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
  it("test independiente de HU9: 15 canciones mezcladas, bloques de 5 → un bloque por estilo, en el orden en que llegaron", () => {
    const mezcla = cola("l1", "p1", "r1", "p2", "l2", "r2", "p3", "r3", "l3", "p4", "r4", "l4", "p5", "l5", "r5");
    const bloques = ordenarPorBloques(mezcla, ESTILOS, 5, null);
    expect(bloques.map((b) => [b.estiloId, ids(b.canciones)])).toEqual([
      ["lat", ["l1", "l2", "l3", "l4", "l5"]],
      ["pop", ["p1", "p2", "p3", "p4", "p5"]],
      ["rock", ["r1", "r2", "r3", "r4", "r5"]],
    ]);
  });

  it("escenario 3: tras un bloque pasa al estilo de la siguiente canción de la cola que sea de otro estilo", () => {
    const orden = ordenDeReproduccion(cola("p1", "p2", "p3", "r1", "l1", "l2"), ESTILOS, 2, null);
    expect(ids(orden)).toEqual(["p1", "p2", "r1", "p3", "l1", "l2"]);
  });

  it("escenario 4: si a un estilo le quedan menos que el bloque, suenan las que tenga y se pasa a otro", () => {
    const bloques = ordenarPorBloques(cola("p1", "r1", "r2", "r3"), ESTILOS, 3, null);
    expect(bloques.map((b) => ids(b.canciones))).toEqual([["p1"], ["r1", "r2", "r3"]]);
  });

  it("escenario 5: los estilos sin canciones no aparecen", () => {
    const bloques = ordenarPorBloques(cola("e1", "p1"), ESTILOS, 5, null);
    expect(bloques.map((b) => b.estiloId)).toEqual(["elec", "pop"]);
  });

  it("si solo queda un estilo, sus bloques van seguidos", () => {
    const bloques = ordenarPorBloques(cola("p1", "p2", "p3"), ESTILOS, 2, null);
    expect(bloques.map((b) => [b.estiloId, ids(b.canciones)])).toEqual([
      ["pop", ["p1", "p2"]],
      ["pop", ["p3"]],
    ]);
  });

  it("las canciones sin estilo o con un estilo borrado cuentan como «Otros»", () => {
    const sueltas = [{ id: "x", estiloId: null }, { id: "y", estiloId: "borrado" }, ...cola("p1")];
    const bloques = ordenarPorBloques(sueltas, ESTILOS, 5, null);
    expect(bloques.map((b) => [b.estiloId, ids(b.canciones)])).toEqual([
      ["otros", ["x", "y"]],
      ["pop", ["p1"]],
    ]);
  });

  it("el orden de la lista de estilos de la sala no cambia lo que suena", () => {
    const alReves = ESTILOS.map((e, i) => ({ ...e, posicion: ESTILOS.length - 1 - i }));
    expect(ids(ordenDeReproduccion(cola("p1", "r1", "o1"), alReves, 5, null))).toEqual(["p1", "r1", "o1"]);
  });

  it("con un bloque a medias, primero lo completa y sigue por la siguiente de otro estilo", () => {
    const orden = ordenDeReproduccion(cola("p1", "p2", "p3", "r1", "l1"), ESTILOS, 3, { estiloId: "pop", enBloque: 2 });
    expect(ids(orden)).toEqual(["p1", "r1", "p2", "p3", "l1"]);
  });

  it("con el bloque completo, empieza por la primera de otro estilo", () => {
    const orden = ordenDeReproduccion(cola("r1", "p1", "l1"), ESTILOS, 3, { estiloId: "rock", enBloque: 0 });
    expect(ids(orden)).toEqual(["p1", "r1", "l1"]);
  });

  it("con el bloque completo y solo canciones de ese estilo, sigue con ellas", () => {
    expect(ids(ordenDeReproduccion(cola("r1", "r2"), ESTILOS, 3, { estiloId: "rock", enBloque: 0 }))).toEqual(["r1", "r2"]);
  });

  it("si el bloque a medias ya no tiene canciones, pasa a la siguiente de otro estilo", () => {
    const orden = ordenDeReproduccion(cola("r1", "l1"), ESTILOS, 3, { estiloId: "pop", enBloque: 1 });
    expect(ids(orden)).toEqual(["r1", "l1"]);
  });

  it("si el estilo del turno ya no existe, empieza por la primera de la cola", () => {
    expect(ids(ordenDeReproduccion(cola("r1", "p1"), ESTILOS, 3, { estiloId: "borrado", enBloque: 1 }))).toEqual(["r1", "p1"]);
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

  it("simulación: con 16 canciones y bloques de 5 suena latino, pop, rock (por orden de llegada) y vuelve a pop", () => {
    let pendientes = cola("l1", "p1", "r1", "p2", "l2", "r2", "p3", "r3", "l3", "p4", "r4", "l4", "p5", "l5", "r5", "p6");
    const sonadas: { id: string; estiloId: string | null }[] = [];
    while (pendientes.length) {
      const turno = turnoActual(sonadas, ESTILOS, 5);
      const siguiente = ordenDeReproduccion(pendientes, ESTILOS, 5, turno)[0];
      sonadas.unshift(siguiente);
      pendientes = pendientes.filter((c) => c !== siguiente);
    }
    expect(ids([...sonadas].reverse())).toEqual([
      "l1", "l2", "l3", "l4", "l5", "p1", "p2", "p3", "p4", "p5", "r1", "r2", "r3", "r4", "r5", "p6",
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
        { id: "a", nombre: "Pop", excluido: false },
        { id: null, nombre: "Indie rock", excluido: false },
        { id: null, nombre: "Otros", excluido: false },
      ],
    });
  });
  it("«Otros» es obligatorio", () => expect(validarListaEstilos([{ nombre: "Pop" }]).ok).toBe(false));
  it("guarda qué estilos no se admiten (FR-031)", () => {
    const r = validarListaEstilos([{ nombre: "Reggaetón", excluido: true }, { nombre: "Otros", excluido: "sí" }]);
    expect(r.ok && r.estilos.map((e) => e.excluido)).toEqual([true, false]);
  });
  it("«Otros» no se puede marcar como no admitido", () =>
    expect(validarListaEstilos([{ nombre: "Pop" }, { nombre: "Otros", excluido: true }]).ok).toBe(false));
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

describe("colaTrasMoverGrupos (arrastrar grupos en la cola)", () => {
  const c = cola("p1", "r1", "l1", "p2", "e1", "r2", "p3");
  const estilosDe = (lista: { estiloId: string | null }[], turno: Turno | null) =>
    ordenarPorBloques(lista, ESTILOS, 2, turno).map((b) => b.estiloId);

  it("guardando la cola nueva, los grupos salen en el orden soltado", () => {
    const bloques = ordenarPorBloques(c, ESTILOS, 2, null);
    expect(bloques.map((b) => b.estiloId)).toEqual(["pop", "rock", "lat", "elec", "pop"]);
    // Se arrastra Electrónica (índice 3) al principio.
    const nueva = colaTrasMoverGrupos(bloques, [3, 0, 1, 2], false);
    expect(ids(nueva)).toEqual(["e1", "p1", "p2", "r1", "r2", "l1", "p3"]);
    expect(estilosDe(nueva, null)).toEqual(["elec", "pop", "rock", "lat", "pop"]);
  });

  it("el bloque a medias del turno se queda delante", () => {
    const turno = { estiloId: "rock", enBloque: 1 };
    const bloques = ordenarPorBloques(c, ESTILOS, 2, turno);
    expect(bloques.map((b) => b.estiloId)).toEqual(["rock", "pop", "lat", "elec", "rock", "pop"]);
    const nueva = colaTrasMoverGrupos(bloques, [2, 1, 3], true);
    expect(estilosDe(nueva, turno).slice(0, 4)).toEqual(["rock", "lat", "pop", "elec"]);
  });
});

describe("avisoEstiloNoAdmitido (FR-031)", () => {
  it("si el estilo no se admite, dice cuál", () =>
    expect(avisoEstiloNoAdmitido({ id: "r", nombre: "Reggaetón", posicion: 0, excluido: true })).toBe("En esta sala no se admite Reggaetón."));
  it("si se admite o no hay estilo, nada", () => {
    expect(avisoEstiloNoAdmitido({ id: "p", nombre: "Pop", posicion: 0 })).toBeNull();
    expect(avisoEstiloNoAdmitido(null)).toBeNull();
  });
});

describe("estilosQueSalenDeLaCola (aviso antes de guardar, FR-031)", () => {
  const lista = ESTILOS.map((e) => ({ id: e.id as string | null, nombre: e.nombre, excluido: e.id === "elec" || e.id === "rock" }));
  it("avisa de los que se acaban de marcar y tienen canciones esperando", () =>
    expect(estilosQueSalenDeLaCola(lista, ESTILOS, cola("e1", "p1"))).toEqual([{ id: "elec", nombre: "Electrónica" }]));
  it("no avisa de los que ya estaban marcados", () => {
    const yaMarcado = ESTILOS.map((e) => (e.id === "elec" ? { ...e, excluido: true } : e));
    expect(estilosQueSalenDeLaCola(lista, yaMarcado, cola("e1"))).toEqual([]);
  });
});
