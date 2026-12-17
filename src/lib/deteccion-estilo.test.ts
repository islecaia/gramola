import { describe, expect, it } from "vitest";
import { artistaYCancion, limpiarCanal, limpiarTitulo, mapearGenero, terminoBusqueda } from "./deteccion-estilo";
import type { Estilo } from "./estilos";

const ESTILOS: Estilo[] = ["Pop", "Rock", "Latino", "Electrónica", "Otros"].map((nombre, posicion) => ({
  id: nombre.toLowerCase(),
  nombre,
  posicion,
}));

describe("limpiarTitulo", () => {
  it("quita lo que añade YouTube", () => {
    expect(limpiarTitulo("Bad Bunny - Tití Me Preguntó (Official Video)")).toBe("Bad Bunny - Tití Me Preguntó");
    expect(limpiarTitulo("Despacito [Lyrics]")).toBe("Despacito");
    expect(limpiarTitulo("Shakira - Hips Don't Lie (Letra) | Shakira Oficial")).toBe("Shakira - Hips Don't Lie");
    expect(limpiarTitulo("Calvin Harris - Summer Official Music Video HD")).toBe("Calvin Harris - Summer");
    expect(limpiarTitulo("Song 2 (Remastered 2012) 🔥🔥")).toBe("Song 2");
  });
  it("quita los artistas invitados", () => {
    expect(limpiarTitulo("Rosalía ft. J Balvin - Con Altura")).toBe("Rosalía - Con Altura");
    expect(limpiarTitulo("Daddy Yankee - Gasolina feat. Glory")).toBe("Daddy Yankee - Gasolina");
  });
  it("deja en paz los títulos limpios", () => expect(limpiarTitulo("Corazón con Alas")).toBe("Corazón con Alas"));
});

describe("limpiarCanal", () => {
  it("saca el artista del canal", () => {
    expect(limpiarCanal("Bad Bunny - Topic")).toBe("Bad Bunny");
    expect(limpiarCanal("ShakiraVEVO")).toBe("Shakira");
    expect(limpiarCanal("Estopa Oficial")).toBe("Estopa");
  });
});

describe("artistaYCancion y terminoBusqueda", () => {
  it("con guion: artista y canción del título", () => {
    expect(artistaYCancion("Queen – Bohemian Rhapsody (Official Video Remastered)", "Queen Official")).toEqual({
      artista: "Queen",
      cancion: "Bohemian Rhapsody",
    });
  });
  it("sin guion: el artista sale del canal", () => {
    expect(artistaYCancion("Tití Me Preguntó (Video Oficial)", "Bad Bunny - Topic")).toEqual({
      artista: "Bad Bunny",
      cancion: "Tití Me Preguntó",
    });
    expect(terminoBusqueda("Tití Me Preguntó (Video Oficial)", "Bad Bunny - Topic")).toBe("Bad Bunny Tití Me Preguntó");
  });
  it("no repite el artista", () => expect(terminoBusqueda("Shakira Waka Waka", "Shakira")).toBe("Shakira Waka Waka"));
});

describe("mapearGenero (géneros de iTunes → estilos de la sala)", () => {
  const casos: [string, string | null][] = [
    ["Pop", "pop"],
    ["Rock", "rock"],
    ["Alternative", "rock"],
    ["Alternativa", "rock"],
    ["Hard Rock", "rock"],
    ["Metal", "rock"],
    ["Latin", "latino"],
    ["Latina", "latino"],
    ["Música latina", "latino"],
    ["Urbano latino", "latino"],
    ["Pop latino", "latino"],
    ["Latin Pop", "latino"],
    ["Reggaeton", "latino"],
    ["Salsa y tropical", "latino"],
    ["Electronic", "electrónica"],
    ["Electrónica", "electrónica"],
    ["Dance", "electrónica"],
    ["House", "electrónica"],
    ["Hip-Hop/Rap", null],
    ["Banda sonora", null],
    ["", null],
  ];
  for (const [genero, esperado] of casos)
    it(`«${genero}» → ${esperado ?? "ninguno (Otros)"}`, () => expect(mapearGenero(genero, ESTILOS)?.id ?? null).toBe(esperado));

  it("si la sala tiene el estilo, lo usa (Hip-Hop/Rap → Rap)", () => {
    const conRap = [...ESTILOS, { id: "rap", nombre: "Rap", posicion: 5 }];
    expect(mapearGenero("Hip-Hop/Rap", conRap)?.id).toBe("rap");
  });
  it("estilos personalizados por nombre", () => {
    const propios: Estilo[] = [
      { id: "ind", nombre: "Indie", posicion: 0 },
      { id: "fl", nombre: "Flamenco", posicion: 1 },
      { id: "o", nombre: "Otros", posicion: 2 },
    ];
    expect(mapearGenero("Indie Pop", propios)?.id).toBe("ind");
    expect(mapearGenero("Flamenco", propios)?.id).toBe("fl");
    expect(mapearGenero("Jazz", propios)).toBeNull();
  });
  it("la respuesta de Claude (un nombre de la lista) se mapea tal cual", () => expect(mapearGenero("Otros", ESTILOS)?.id).toBe("otros"));
});
