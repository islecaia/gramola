import { describe, expect, it } from "vitest";
import {
  MENSAJE_RANGO_BLOQUEO,
  textoNoAnadible,
  motivoNoAnadible,
  validarDuracionMaxima,
  posicionEntre,
  posicionesReordenadas,
  validarMinutosBloqueo,
  vecinasAlSoltar,
} from "./reglas-cola";
import { BLOQUEO_MIN_MAX } from "./tipos";

const DURACION_MAXIMA_S = 600;

describe("duración máxima por sala (FR-021)", () => {
  it("con otro límite o sin límite", () => {
    expect(motivoNoAnadible(25 * 60, 30)).toBeNull();
    expect(motivoNoAnadible(31 * 60, 30)).toBe("demasiado-larga");
    expect(motivoNoAnadible(5 * 3600, null)).toBeNull();
  });
  it("sin límite, los directos siguen sin entrar", () => expect(motivoNoAnadible(0, null)).toBe("directo"));
  it("validarDuracionMaxima: 1 a 180 o null", () => {
    expect(validarDuracionMaxima(1)).toBe(1);
    expect(validarDuracionMaxima("180")).toBe(180);
    expect(validarDuracionMaxima(null)).toBeNull();
    expect(validarDuracionMaxima(0)).toBeUndefined();
    expect(validarDuracionMaxima(181)).toBeUndefined();
    expect(validarDuracionMaxima(2.5)).toBeUndefined();
    expect(validarDuracionMaxima("")).toBeUndefined();
    expect(validarDuracionMaxima(undefined)).toBeUndefined();
  });
});

describe("motivoNoAnadible (FR-021)", () => {
  it("hasta 10 minutos justos se puede", () => {
    expect(motivoNoAnadible(1)).toBeNull();
    expect(motivoNoAnadible(DURACION_MAXIMA_S)).toBeNull();
  });
  it("más de 10 minutos, no", () => expect(motivoNoAnadible(DURACION_MAXIMA_S + 1)).toBe("demasiado-larga"));
  it("duración 0 es un directo", () => expect(motivoNoAnadible(0)).toBe("directo"));
  it("duración desconocida (sin clave de YouTube) se deja pasar", () => expect(motivoNoAnadible(null)).toBeNull());
  it("los textos son los que ya veía la gente", () => {
    expect(textoNoAnadible("demasiado-larga")).toEqual({ corto: "Dura más de 10 min", mensaje: "Dura más de 10 minutos: en esta sala no se puede añadir." });
    expect(textoNoAnadible("demasiado-larga", 25).corto).toBe("Dura más de 25 min");
    expect(textoNoAnadible("directo")).toEqual({ corto: "Es un directo", mensaje: "Los directos no se pueden añadir." });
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

describe("vecinasAlSoltar (FR-017)", () => {
  it("en medio, entre las dos de al lado", () =>
    expect(vecinasAlSoltar(["a", "b", "c", "d"], ["a", "d", "b", "c"], "d")).toEqual({ despuesDe: "a", antesDe: "b" }));
  it("al principio y al final de toda la cola", () => {
    expect(vecinasAlSoltar(["a", "b", "c"], ["c", "a", "b"], "c")).toEqual({ despuesDe: null, antesDe: "a" });
    expect(vecinasAlSoltar(["a", "b", "c"], ["b", "c", "a"], "a")).toEqual({ despuesDe: "c", antesDe: null });
  });
  it("en un bloque de su estilo: en los bordes mira las de su estilo de antes y después del bloque", () => {
    // Pop: p1 p2 | p3 p4 | p5 (bloques de 2). Se arrastra p4 al principio de su bloque.
    const pop = ["p1", "p2", "p3", "p4", "p5"];
    expect(vecinasAlSoltar(pop, ["p4", "p3"], "p4")).toEqual({ despuesDe: "p2", antesDe: "p3" });
    expect(vecinasAlSoltar(pop, ["p4", "p3"], "p3")).toEqual({ despuesDe: "p4", antesDe: "p5" });
  });
});

describe("posicionEntre", () => {
  it("a mitad entre las dos", () => expect(posicionEntre(10, 20)).toBe(15));
  it("en los extremos, un punto más allá", () => {
    expect(posicionEntre(10, null)).toBe(11);
    expect(posicionEntre(null, 10)).toBe(9);
  });
  it("sin vecinas, nada", () => expect(posicionEntre(null, null)).toBeNull());
});

describe("posicionesReordenadas (arrastrar grupos)", () => {
  const actuales = [
    { id: "a", position: 10 },
    { id: "b", position: 20 },
    { id: "c", position: 35 },
  ];
  it("reparte las position de ahora en el orden nuevo", () => {
    expect([...posicionesReordenadas(["c", "a", "b"], actuales)!]).toEqual([
      ["c", 10],
      ["a", 20],
      ["b", 35],
    ]);
  });
  it("si falta, sobra o se repite alguna, la cola ha cambiado", () => {
    expect(posicionesReordenadas(["a", "b"], actuales)).toBeNull();
    expect(posicionesReordenadas(["a", "b", "x"], actuales)).toBeNull();
    expect(posicionesReordenadas(["a", "a", "b"], actuales)).toBeNull();
    expect(posicionesReordenadas("a,b,c", actuales)).toBeNull();
  });
});
