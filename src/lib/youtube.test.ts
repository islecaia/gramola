import { describe, expect, it } from "vitest";
import { extraerIdYoutube, segundosDesdeISO } from "./youtube";

// FR-005: se puede añadir una canción pegando su enlace de YouTube, en cualquiera de sus formas.
describe("extraerIdYoutube", () => {
  const ID = "dQw4w9WgXcQ";

  it.each([
    ["identificador suelto", ID],
    ["watch", `https://www.youtube.com/watch?v=${ID}`],
    ["watch con más parámetros", `https://www.youtube.com/watch?list=PL123&v=${ID}&t=42s`],
    ["sin https ni www", `youtube.com/watch?v=${ID}`],
    ["móvil", `https://m.youtube.com/watch?v=${ID}`],
    ["YouTube Music", `https://music.youtube.com/watch?v=${ID}`],
    ["youtu.be", `https://youtu.be/${ID}`],
    ["youtu.be con tiempo", `https://youtu.be/${ID}?t=30`],
    ["shorts", `https://www.youtube.com/shorts/${ID}`],
    ["embed", `https://www.youtube.com/embed/${ID}`],
    ["live", `https://www.youtube.com/live/${ID}`],
    ["youtube-nocookie", `https://www.youtube-nocookie.com/embed/${ID}`],
    ["con espacios alrededor", `  https://youtu.be/${ID}  `],
  ])("reconoce %s", (_caso, texto) => {
    expect(extraerIdYoutube(texto)).toBe(ID);
  });

  it.each([
    ["texto de búsqueda", "bad bunny titi me pregunto"],
    ["otro dominio", `https://vimeo.com/watch?v=${ID}`],
    ["dominio que imita a YouTube", `https://youtube.com.example.org/watch?v=${ID}`],
    ["id demasiado corto", "https://youtu.be/abc"],
    ["canal sin vídeo", "https://www.youtube.com/@artista"],
    ["vacío", ""],
  ])("no confunde %s con un vídeo", (_caso, texto) => {
    expect(extraerIdYoutube(texto)).toBeNull();
  });
});

describe("segundosDesdeISO", () => {
  it.each([
    ["PT3M45S", 225],
    ["PT1H2M5S", 3725],
    ["PT45S", 45],
    ["PT10M", 600],
    ["P1DT2S", 86402],
    // Los directos de YouTube vienen como P0D: duración 0, y la cola los rechaza.
    ["P0D", 0],
  ])("%s son %i s", (iso, segundos) => {
    expect(segundosDesdeISO(iso)).toBe(segundos);
  });

  it("devuelve 0 si el formato no es válido", () => {
    expect(segundosDesdeISO("3:45")).toBe(0);
  });
});
