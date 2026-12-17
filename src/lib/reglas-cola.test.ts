import { describe, expect, it } from "vitest";
import { MENSAJE_RANGO_BLOQUEO, TEXTO_NO_ANADIBLE, motivoNoAnadible, validarMinutosBloqueo, vecinoAlMover } from "./reglas-cola";
import { BLOQUEO_MIN_MAX, DURACION_MAXIMA_S } from "./tipos";

describe("motivoNoAnadible (FR-021)", () => {
  it("hasta 10 minutos justos se puede", () => {
    expect(motivoNoAnadible(1)).toBeNull();
    expect(motivoNoAnadible(DURACION_MAXIMA_S)).toBeNull();
  });
  it("más de 10 minutos, no", () => expect(motivoNoAnadible(DURACION_MAXIMA_S + 1)).toBe("demasiado-larga"));
  it("duración 0 es un directo", () => expect(motivoNoAnadible(0)).toBe("directo"));
  it("duración desconocida (sin clave de YouTube) se deja pasar", () => expect(motivoNoAnadible(null)).toBeNull());
  it("los textos son los que ya veía la gente", () => {
    expect(TEXTO_NO_ANADIBLE["demasiado-larga"]).toEqual({ corto: "Dura más de 10 min", mensaje: "Dura más de 10 minutos: no se puede añadir." });
    expect(TEXTO_NO_ANADIBLE.directo).toEqual({ corto: "Es un directo", mensaje: "Los directos no se pueden añadir." });
  });
});

describe("validarMinutosBloqueo (FR-012)", () => {
  it("acepta enteros de 0 a 240, como número o texto", () => {
    expect(validarMinutosBloqueo(0)).toBe(0);
    expect(validarMinutosBloqueo(BLOQUEO_MIN_MAX)).toBe(BLOQUEO_MIN_MAX);
    expect(validarMinutosBloqueo("60")).toBe(60);
  });
  it("rechaza fuera de rango, decimales, vacío y basura", () => {
    for (const v of [-1, BLOQUEO_MIN_MAX + 1, 1.5, "", "  ", "abc", undefined, NaN]) expect(validarMinutosBloqueo(v)).toBeNull();
  });
  it("el mensaje dice el rango", () => expect(MENSAJE_RANGO_BLOQUEO).toBe("El bloqueo tras sonar tiene que estar entre 0 y 240 minutos."));
});

describe("vecinoAlMover (FR-017)", () => {
  const cola = [
    { id: "a", estiloId: "pop" },
    { id: "b", estiloId: "rock" },
    { id: "c", estiloId: "pop" },
  ];
  it("sin modo por estilos, con la de al lado", () => {
    expect(vecinoAlMover(cola, "b", "subir", false)).toBe("a");
    expect(vecinoAlMover(cola, "b", "bajar", false)).toBe("c");
  });
  it("con el modo por estilos, con la anterior o siguiente de su estilo", () => {
    expect(vecinoAlMover(cola, "c", "subir", true)).toBe("a");
    expect(vecinoAlMover(cola, "a", "bajar", true)).toBe("c");
    expect(vecinoAlMover(cola, "b", "subir", true)).toBeNull();
  });
  it("en los extremos o si no está, null", () => {
    expect(vecinoAlMover(cola, "a", "subir", false)).toBeNull();
    expect(vecinoAlMover(cola, "c", "bajar", false)).toBeNull();
    expect(vecinoAlMover(cola, "x", "subir", false)).toBeNull();
  });
});
