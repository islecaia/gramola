import { describe, expect, it } from "vitest";
import { segundoActual, type CancionCola } from "./tipos";

const INICIO = Date.parse("2026-12-16T20:00:00Z");

function cancion(cambios: Partial<CancionCola> = {}): CancionCola {
  return {
    id: "c1",
    youtubeId: "dQw4w9WgXcQ",
    titulo: "Canción",
    canal: "Canal",
    duracionS: 200,
    miniatura: "",
    anadidaPor: null,
    aliasAnadidaPor: null,
    estado: "playing",
    inicio: new Date(INICIO).toISOString(),
    pausadaEnS: null,
    estiloId: null,
    anadidaEl: new Date(INICIO).toISOString(),
    ...cambios,
  };
}

// HU4: la barra de «Sonando ahora» de todos los dispositivos sale de aquí.
describe("segundoActual", () => {
  it("cuenta desde que empezó a sonar", () => {
    expect(segundoActual(cancion(), INICIO + 42_000)).toBe(42);
  });

  it("no pasa de la duración aunque el reproductor tarde en avisar", () => {
    expect(segundoActual(cancion(), INICIO + 999_000)).toBe(200);
  });

  it("no es negativo si el reloj del móvil va un poco atrasado", () => {
    expect(segundoActual(cancion(), INICIO - 3_000)).toBe(0);
  });

  it("si el vídeo está parado, se queda fijo en ese segundo pase el tiempo que pase", () => {
    const parada = cancion({ pausadaEnS: 37 });
    expect(segundoActual(parada, INICIO + 60_000)).toBe(37);
    expect(segundoActual(parada, INICIO + 600_000)).toBe(37);
  });

  it("sin duración conocida o sin hora de inicio no se puede saber", () => {
    expect(segundoActual(cancion({ duracionS: 0 }), INICIO + 10_000)).toBeNull();
    expect(segundoActual(cancion({ inicio: null }), INICIO + 10_000)).toBeNull();
  });
});
