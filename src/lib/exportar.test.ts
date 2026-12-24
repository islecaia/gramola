import { describe, expect, it } from "vitest";
import type { Estilo } from "./estilos";
import { aCsv, aJson, cancionesDeParte, fechaExcel, leerCopia, nombreArchivo, planImportacion, type CancionExportada } from "./exportar";

const c = (lista: CancionExportada["lista"], id: string, extra: Partial<CancionExportada> = {}): CancionExportada => ({
  lista,
  youtubeId: id.padEnd(11, "x"),
  titulo: `Canción ${id}`,
  canal: "Canal",
  duracionS: 200,
  estilo: "Pop",
  puestaPor: "Pedro",
  fecha: "2026-12-16T20:35:00Z",
  ...extra,
});

describe("cancionesDeParte (orden de la sala)", () => {
  const todas = { sonando: c("sonando", "s"), cola: [c("cola", "c1"), c("cola", "c2")], sonadas: [c("sonada", "y1")] };
  it("todo: la que suena, la cola en orden y las que ya sonaron", () =>
    expect(cancionesDeParte("todo", todas).map((x) => x.titulo)).toEqual(["Canción s", "Canción c1", "Canción c2", "Canción y1"]));
  it("solo la cola (con la que suena) o solo las que sonaron", () => {
    expect(cancionesDeParte("cola", todas)).toHaveLength(3);
    expect(cancionesDeParte("sonadas", todas).map((x) => x.lista)).toEqual(["sonada"]);
  });
});

describe("aCsv (Excel)", () => {
  const csv = aCsv([c("cola", "a", { titulo: 'Luis Fonsi - "Despacito"; remix', canal: "LuisFonsiVEVO", estilo: null, puestaPor: null })]);
  it("UTF-8 con BOM, punto y coma, CRLF y cabecera", () => {
    expect(csv.startsWith("\uFEFFLista;Título;Artista o canal;Enlace;Estilo;Puesta por;Fecha\r\n")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
  });
  it("escapa comillas y punto y coma; sin estilo, «Otros»; fecha en hora de Madrid", () =>
    expect(csv.split("\r\n")[1]).toBe(
      'Cola;"Luis Fonsi - ""Despacito""; remix";LuisFonsiVEVO;https://www.youtube.com/watch?v=axxxxxxxxxx;Otros;;16/12/2026 21:35',
    ));
  it("un texto que empieza por = no se toma como fórmula", () => expect(aCsv([c("cola", "b", { titulo: "=SUMA(1)" })])).toContain(";'=SUMA(1);"));
});

describe("fechas y nombre de archivo", () => {
  it("hora de Madrid en verano e invierno", () => {
    expect(fechaExcel("2026-07-01T22:30:00Z")).toBe("02/07/2026 00:30");
    expect(fechaExcel("2026-12-24T06:05:00Z")).toBe("24/12/2026 07:05");
    expect(fechaExcel(null)).toBe("");
  });
  it("gramola-CODIGO-fecha", () => expect(nombreArchivo("ABCDEF", new Date("2026-12-24T06:00:00Z"), "csv")).toBe("gramola-ABCDEF-2026-12-24.csv"));
});

describe("leerCopia", () => {
  it("lee lo que exporta aJson", () => {
    const json = aJson({ codigo: "ABCDEF", nombre: "Cumple" }, [c("cola", "a"), c("sonada", "b")], new Date());
    const r = leerCopia(JSON.parse(json));
    expect(r.ok && r.canciones.map((x) => x.lista)).toEqual(["cola", "sonada"]);
  });
  it("cuenta las canciones que no se entienden y rechaza lo que no es una copia", () => {
    const r = leerCopia({ gramola: 1, canciones: [{ lista: "cola", youtubeId: "corto", titulo: "x", duracionS: 1 }, c("cola", "a")] });
    expect(r.ok && r.malas).toBe(1);
    expect(leerCopia({ hola: 1 }).ok).toBe(false);
    expect(leerCopia(null).ok).toBe(false);
  });
});

describe("planImportacion (reglas de siempre)", () => {
  const estilos: Estilo[] = [
    { id: "pop", nombre: "Pop", posicion: 0 },
    { id: "lat", nombre: "Latino", posicion: 1, excluido: true },
    { id: "otros", nombre: "Otros", posicion: 2 },
  ];
  const base = { yaEnCola: new Set<string>(), bloqueos: new Map(), estilos, reserva: estilos[2] };
  const imp = (id: string, extra: Partial<CancionExportada> = {}) => {
    const x = c("cola", id, extra);
    return { lista: x.lista, youtubeId: x.youtubeId, titulo: x.titulo, canal: x.canal, duracionS: x.duracionS, estilo: x.estilo };
  };

  it("entran en el orden del archivo; el estilo se busca por nombre (sin tildes ni mayúsculas) o va a «Otros»", () => {
    const p = planImportacion([imp("a", { estilo: "POP" }), imp("b", { estilo: "Reggae" }), imp("c", { estilo: null })], base);
    expect(p.anadir.map((x) => x.estiloId)).toEqual(["pop", "otros", "otros"]);
    expect(p.saltadas).toEqual([]);
  });
  it("se saltan las que ya están, las repetidas, las largas, las bloqueadas y las de estilos no admitidos", () => {
    const p = planImportacion(
      [imp("a"), imp("a"), imp("b"), imp("c", { duracionS: 601 }), imp("d"), imp("e", { estilo: "latino" })],
      { ...base, yaEnCola: new Set(["b".padEnd(11, "x")]), bloqueos: new Map([["d".padEnd(11, "x"), { definitivo: true }]]) },
    );
    expect(p.anadir.map((x) => x.titulo)).toEqual(["Canción a"]);
    expect(p.saltadas.map((x) => x.motivo)).toEqual([
      "repetida en el archivo",
      "ya está en la cola",
      "dura más de 10 minutos",
      "ya sonó y sigue bloqueada",
      "en esta sala no se admite Latino",
    ]);
  });
});
