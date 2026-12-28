import { describe, expect, it } from "vitest";
import { puede, type Accion } from "./permisos";

/**
 * Encargo `gdd/encargos/vaciar.md` (FR-048). Lógica pura en `src/lib/vaciar.ts`:
 * PeticionVaciar, validarVaciado, textoConfirmarVaciado e historialVisible.
 * Se carga dentro de cada test para que, mientras no exista, fallen solo estos.
 */
const vaciar = async () => {
  const m = await import("./vaciar");
  return m;
};

const BLOQUEO = "Seguirán sin poder repetirse mientras dure el bloqueo.";

describe("Escenario 1: vaciar la cola", () => {
  it("validarVaciado({ lista: \"cola\" }) da { lista: \"cola\", estiloId: null }", async () => {
    const { validarVaciado } = await vaciar();
    expect(validarVaciado({ lista: "cola" })).toEqual({ lista: "cola", estiloId: null });
  });

  it("confirmación en plural: «¿Quitar las N canciones de la cola?»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: null }, 5)).toBe("¿Quitar las 5 canciones de la cola?");
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: null }, 2)).toBe("¿Quitar las 2 canciones de la cola?");
  });

  it("confirmación en singular: «¿Quitar la canción de la cola?»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: null }, 1)).toBe("¿Quitar la canción de la cola?");
  });

  it("la cola entera no menciona ningún estilo aunque se pase un nombre", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: null }, 3, "Rock")).toBe("¿Quitar las 3 canciones de la cola?");
  });
});

describe("Escenario 2: vaciar un bloque", () => {
  it("validarVaciado con estiloId de texto devuelve ese estilo", async () => {
    const { validarVaciado } = await vaciar();
    expect(validarVaciado({ lista: "cola", estiloId: "rock-1" })).toEqual({ lista: "cola", estiloId: "rock-1" });
  });

  it("confirmación en plural con el nombre del estilo: «¿Quitar las N canciones de «Rock»?»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: "rock-1" }, 4, "Rock")).toBe("¿Quitar las 4 canciones de «Rock»?");
  });

  it("confirmación en singular con el nombre del estilo: «¿Quitar la canción de «Rock»?»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: "rock-1" }, 1, "Rock")).toBe("¿Quitar la canción de «Rock»?");
  });

  it("si el estilo no tiene nombre (null u omitido), sale «Otros»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: "x" }, 3, null)).toBe("¿Quitar las 3 canciones de «Otros»?");
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: "x" }, 3)).toBe("¿Quitar las 3 canciones de «Otros»?");
    expect(textoConfirmarVaciado({ lista: "cola", estiloId: "x" }, 1, null)).toBe("¿Quitar la canción de «Otros»?");
  });
});

type Fila = { id: string; cuando: string };
const fila = (id: string, cuando: string): Fila => ({ id, cuando });

describe("Escenario 3: historial vacío, bloqueo intacto", () => {
  const historial: Fila[] = [
    fila("a", "2026-12-28T20:00:00.000Z"),
    fila("b", "2026-12-28T21:00:00.000Z"),
    fila("c", "2026-12-28T22:00:00.000Z"),
  ];

  it("validarVaciado({ lista: \"historial\" }) da { lista: \"historial\" }", async () => {
    const { validarVaciado } = await vaciar();
    expect(validarVaciado({ lista: "historial" })).toEqual({ lista: "historial" });
  });

  it("historialVisible sin marca devuelve todo, en el mismo orden", async () => {
    const { historialVisible } = await vaciar();
    expect(historialVisible(historial, null).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("historialVisible con marca devuelve solo las posteriores, en el mismo orden", async () => {
    const { historialVisible } = await vaciar();
    expect(historialVisible(historial, "2026-12-28T20:30:00.000Z").map((x) => x.id)).toEqual(["b", "c"]);
    expect(historialVisible(historial, "2026-12-28T23:00:00.000Z")).toEqual([]);
  });

  it("historialVisible mantiene el orden recibido aunque no venga ordenado por fecha", async () => {
    const { historialVisible } = await vaciar();
    const desordenado = [
      fila("c", "2026-12-28T22:00:00.000Z"),
      fila("a", "2026-12-28T20:00:00.000Z"),
      fila("b", "2026-12-28T21:00:00.000Z"),
      fila("d", "2026-12-28T21:30:00.000Z"),
    ];
    expect(historialVisible(desordenado, "2026-12-28T20:30:00.000Z").map((x) => x.id)).toEqual(["c", "b", "d"]);
  });

  it("historialVisible: igualdad estricta, la que sonó justo en la marca no se ve", async () => {
    const { historialVisible } = await vaciar();
    expect(historialVisible(historial, "2026-12-28T21:00:00.000Z").map((x) => x.id)).toEqual(["c"]);
  });

  it("historialVisible compara instantes, no textos (misma hora en otra zona horaria)", async () => {
    const { historialVisible } = await vaciar();
    // 22:00+01:00 es 21:00Z: la b cae justo en la marca y no se ve.
    expect(historialVisible(historial, "2026-12-28T22:00:00+01:00").map((x) => x.id)).toEqual(["c"]);
  });

  it("historialVisible: si la fecha de una canción no se puede leer, esa canción se enseña", async () => {
    const { historialVisible } = await vaciar();
    const conRara = [fila("a", "2026-12-28T20:00:00.000Z"), fila("rara", "no es una fecha"), fila("c", "2026-12-28T22:00:00.000Z")];
    expect(historialVisible(conRara, "2026-12-28T21:00:00.000Z").map((x) => x.id)).toEqual(["rara", "c"]);
  });

  it("historialVisible no modifica la lista de entrada y conserva los objetos", async () => {
    const { historialVisible } = await vaciar();
    const copia = historial.map((x) => ({ ...x }));
    const r = historialVisible(historial, "2026-12-28T20:30:00.000Z");
    expect(historial).toEqual(copia);
    expect(historial).toHaveLength(3);
    expect(r).not.toBe(historial);
    expect(r[0]).toBe(historial[1]);
  });

  it("historialVisible sin marca devuelve una lista nueva con todo (no la misma referencia mutable)", async () => {
    const { historialVisible } = await vaciar();
    const r = historialVisible(historial, null);
    expect(r).toEqual(historial);
    r.pop();
    expect(historial).toHaveLength(3);
  });

  it("confirmación en plural: «¿Vaciar «Ya han sonado» (N canciones)? Seguirán sin poder repetirse…»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "historial" }, 12)).toBe(`¿Vaciar «Ya han sonado» (12 canciones)? ${BLOQUEO}`);
  });

  it("confirmación en singular: «¿Vaciar «Ya han sonado» (1 canción)? …»", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "historial" }, 1)).toBe(`¿Vaciar «Ya han sonado» (1 canción)? ${BLOQUEO}`);
  });
});

describe("Escenario 4: solo anfitrión y administradores", () => {
  it("puede(rol, \"vaciarListas\") es true para host y admin, y false para guest", () => {
    const accion = "vaciarListas" as Accion;
    expect(puede("host", accion)).toBe(true);
    expect(puede("admin", accion)).toBe(true);
    expect(puede("guest", accion)).toBe(false);
  });
});

describe("Escenario 5: peticiones raras", () => {
  const raros: [string, unknown][] = [
    ["null", null],
    ["undefined", undefined],
    ["un texto", "cola"],
    ["un número", 3],
    ["un array", [{ lista: "cola" }]],
    ["{}", {}],
    ["otra lista", { lista: "fotos" }],
    ["lista que no es texto", { lista: 1 }],
    ["estiloId vacío", { lista: "cola", estiloId: "" }],
    ["estiloId número", { lista: "cola", estiloId: 7 }],
    ["estiloId objeto", { lista: "cola", estiloId: { id: "rock" } }],
    ["estiloId booleano", { lista: "cola", estiloId: true }],
    ["historial con estiloId", { lista: "historial", estiloId: "rock-1" }],
  ];
  for (const [nombre, cuerpo] of raros)
    it(`validarVaciado devuelve null con ${nombre}`, async () => {
      const { validarVaciado } = await vaciar();
      expect(validarVaciado(cuerpo)).toBeNull();
    });
});

describe("Qué no puede pasar", () => {
  it("que vaciar un bloque quite canciones de otro estilo: la petición conserva exactamente el estilo pedido", async () => {
    const { validarVaciado } = await vaciar();
    const r = validarVaciado({ lista: "cola", estiloId: "pop-2" });
    expect(r).toEqual({ lista: "cola", estiloId: "pop-2" });
  });

  it("que vaciar el historial desbloquee canciones: historialVisible no altera la lista entera que usa el bloqueo", async () => {
    const { historialVisible } = await vaciar();
    const entero = [fila("a", "2026-12-28T20:00:00.000Z"), fila("b", "2026-12-28T21:00:00.000Z")];
    historialVisible(entero, "2026-12-28T23:00:00.000Z");
    expect(entero.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("que un invitado vacíe nada: guest no tiene vaciarListas", () => {
    expect(puede("guest", "vaciarListas" as Accion)).toBe(false);
  });

  it("la confirmación del historial avisa de que el bloqueo sigue", async () => {
    const { textoConfirmarVaciado } = await vaciar();
    expect(textoConfirmarVaciado({ lista: "historial" }, 3)).toContain(BLOQUEO);
  });
});
