import { describe, expect, it } from "vitest";
import { motivoErrorYT } from "./youtube-iframe";

// FR-009: si un vídeo no se puede reproducir, se salta y se avisa del motivo.
describe("motivoErrorYT", () => {
  it.each([
    [100, "El vídeo ya no existe o es privado"],
    [101, "Su autor no deja reproducirlo fuera de YouTube"],
    [150, "Su autor no deja reproducirlo fuera de YouTube"],
    [2, "El enlace del vídeo no es válido"],
    [5, "YouTube no pudo reproducirlo"],
  ])("código %i", (codigo, motivo) => {
    expect(motivoErrorYT(codigo)).toBe(motivo);
  });
});
