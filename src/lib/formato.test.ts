import { describe, expect, it } from "vitest";
import { formatoDuracion, formatoMinutos } from "./formato";

describe("formatoDuracion", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [225, "3:45"],
    [600, "10:00"],
    [3725, "1:02:05"],
  ])("%i s → %s", (segundos, texto) => {
    expect(formatoDuracion(segundos)).toBe(texto);
  });
});

describe("formatoMinutos (total de la cola)", () => {
  it.each([
    [0, "0 min"],
    [89, "1 min"],
    [18 * 60, "18 min"],
    [60 * 60, "1 h 0 min"],
    [95 * 60, "1 h 35 min"],
  ])("%i s → %s", (segundos, texto) => {
    expect(formatoMinutos(segundos)).toBe(texto);
  });
});
