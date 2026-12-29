import { describe, expect, it } from "vitest";

/**
 * Encargo `gdd/encargos/tus-salas.md` (FR-054): cambiar de sala y «Tus salas» en la portada.
 *
 * Interfaz que fija el encargo (`src/lib/tus-salas.ts`):
 * - PREFIJO_SESION = "gramola:sala:"
 * - salasRecordadas(entradas)  (entradas: readonly (readonly [clave: string, valor: string | null])[])
 *   → SalaRecordada[] = { codigo: string; nombre: string; alias: string; guardadaEl: string | null }[]
 *
 * Las entradas son pares [clave, valor] como los que da localStorage. Una sesión guardada es el JSON de
 * SesionSala: { token, participante: { id, alias, rol }, sala?: { nombre, ... }, guardadaEl?: ISO }.
 *
 * Se importa `./tus-salas` dentro de cada test para que, mientras no exista, cada test falle por eso.
 */
const tusSalas = () => import("./tus-salas");

type Entrada = readonly [string, string | null];

const sesion = (
  alias: string,
  opciones: { nombre?: string; guardadaEl?: string; sinSala?: boolean } = {},
) =>
  JSON.stringify({
    token: `token-${alias}`,
    participante: { id: `id-${alias}`, alias, rol: "guest" },
    ...(opciones.sinSala ? {} : { sala: { codigo: "X", nombre: opciones.nombre ?? `Sala de ${alias}` } }),
    ...(opciones.guardadaEl ? { guardadaEl: opciones.guardadaEl } : {}),
  });

const LUNES = "2026-12-28T20:00:00.000Z";
const MARTES = "2026-12-29T20:00:00.000Z";
const MIERCOLES = "2026-12-30T20:00:00.000Z";

const codigos = (lista: { codigo: string }[]) => lista.map((s) => s.codigo);

describe("PREFIJO_SESION", () => {
  it("escenario 1 (lista las salas guardadas): es el mismo prefijo con el que se guardan las sesiones", async () => {
    const { PREFIJO_SESION } = await tusSalas();
    expect(PREFIJO_SESION).toBe("gramola:sala:");
  });
});

describe("escenario 1 (lista las salas guardadas): salasRecordadas", () => {
  it("con dos sesiones y otras claves (gramola:alias, gramola:expulsion:X), salen solo las dos salas con nombre, código y alias", async () => {
    const { salasRecordadas } = await tusSalas();
    const entradas: Entrada[] = [
      ["gramola:alias", "Lola"],
      ["gramola:sala:ABC123", sesion("Lola", { nombre: "Fiesta de fin de año", guardadaEl: MARTES })],
      ["gramola:expulsion:XYZ999", JSON.stringify({ hasta: null })],
      ["gramola:sala:QWE456", sesion("Pepe", { nombre: "Cumple", guardadaEl: LUNES })],
      ["gramola:escucha:ABC123", JSON.stringify({ actual: null, escuchadas: [] })],
      ["gramola:dispositivo", "d-1"],
    ];
    const lista = salasRecordadas(entradas);
    expect(lista).toHaveLength(2);
    expect(lista).toContainEqual({ codigo: "ABC123", nombre: "Fiesta de fin de año", alias: "Lola", guardadaEl: MARTES });
    expect(lista).toContainEqual({ codigo: "QWE456", nombre: "Cumple", alias: "Pepe", guardadaEl: LUNES });
  });

  it("el código es lo que va detrás del prefijo", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([["gramola:sala:K7P2QZ", sesion("Ana", { guardadaEl: LUNES })]]);
    expect(codigos(lista)).toEqual(["K7P2QZ"]);
  });

  it("ignora las claves que no empiezan por el prefijo, aunque su valor parezca una sesión", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["otra:gramola:sala:AAA111", sesion("Ana")],
      ["gramola:salas:BBB222", sesion("Ana")],
      ["gramola:alias", sesion("Ana")],
      ["gramola:expulsion:CCC333", sesion("Ana")],
    ]);
    expect(lista).toEqual([]);
  });

  it("ignora los valores null", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:AAA111", null],
      ["gramola:sala:BBB222", sesion("Ana", { guardadaEl: LUNES })],
    ]);
    expect(codigos(lista)).toEqual(["BBB222"]);
  });

  it("ignora los valores que no son JSON (JSON roto) sin lanzar", async () => {
    const { salasRecordadas } = await tusSalas();
    const entradas: Entrada[] = [
      ["gramola:sala:AAA111", "{roto"],
      ["gramola:sala:BBB222", "no es json"],
      ["gramola:sala:CCC333", ""],
      ["gramola:sala:DDD444", sesion("Ana", { guardadaEl: LUNES })],
    ];
    expect(() => salasRecordadas(entradas)).not.toThrow();
    expect(codigos(salasRecordadas(entradas))).toEqual(["DDD444"]);
  });

  it("ignora los JSON que no son un objeto de sesión (número, texto, lista, null)", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:AAA111", "42"],
      ["gramola:sala:BBB222", '"texto"'],
      ["gramola:sala:CCC333", "[]"],
      ["gramola:sala:DDD444", "null"],
      ["gramola:sala:EEE555", sesion("Ana", { guardadaEl: LUNES })],
    ]);
    expect(codigos(lista)).toEqual(["EEE555"]);
  });

  it("ignora las sesiones sin token", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:AAA111", JSON.stringify({ participante: { id: "1", alias: "Ana", rol: "guest" } })],
      ["gramola:sala:BBB222", sesion("Luis", { guardadaEl: LUNES })],
    ]);
    expect(codigos(lista)).toEqual(["BBB222"]);
  });

  it("ignora las sesiones sin participante o sin participante.alias", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:AAA111", JSON.stringify({ token: "t" })],
      ["gramola:sala:BBB222", JSON.stringify({ token: "t", participante: { id: "1", rol: "guest" } })],
      ["gramola:sala:CCC333", JSON.stringify({ token: "t", participante: null })],
      ["gramola:sala:DDD444", sesion("Luis", { guardadaEl: LUNES })],
    ]);
    expect(codigos(lista)).toEqual(["DDD444"]);
  });

  it("sin sala guardada, el nombre es el código", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([["gramola:sala:ABC123", sesion("Lola", { sinSala: true, guardadaEl: LUNES })]]);
    expect(lista).toEqual([{ codigo: "ABC123", nombre: "ABC123", alias: "Lola", guardadaEl: LUNES }]);
  });

  it("con sala pero sin sala.nombre, el nombre es el código", async () => {
    const { salasRecordadas } = await tusSalas();
    const valor = JSON.stringify({
      token: "t",
      participante: { id: "1", alias: "Lola", rol: "guest" },
      sala: { codigo: "ABC123" },
    });
    const [sala] = salasRecordadas([["gramola:sala:ABC123", valor]]);
    expect(sala.nombre).toBe("ABC123");
  });

  it("una sesión antigua sin guardadaEl sigue saliendo, con guardadaEl null", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([["gramola:sala:ABC123", sesion("Lola", { nombre: "Fiesta" })]]);
    expect(lista).toEqual([{ codigo: "ABC123", nombre: "Fiesta", alias: "Lola", guardadaEl: null }]);
  });

  it("qué no puede pasar (ningún dato nuevo): cada sala solo lleva código, nombre, alias y guardadaEl, nunca el token", async () => {
    const { salasRecordadas } = await tusSalas();
    const [sala] = salasRecordadas([["gramola:sala:ABC123", sesion("Lola", { nombre: "Fiesta", guardadaEl: LUNES })]]);
    expect(Object.keys(sala).sort()).toEqual(["alias", "codigo", "guardadaEl", "nombre"]);
    expect(JSON.stringify(sala)).not.toContain("token-Lola");
  });

  it("sin entradas, lista vacía", async () => {
    const { salasRecordadas } = await tusSalas();
    expect(salasRecordadas([])).toEqual([]);
  });

  it("no modifica la entrada", async () => {
    const { salasRecordadas } = await tusSalas();
    const entradas: Entrada[] = [
      ["gramola:sala:AAA111", sesion("Ana", { guardadaEl: LUNES })],
      ["gramola:alias", "Ana"],
      ["gramola:sala:BBB222", sesion("Luis", { guardadaEl: MARTES })],
      ["gramola:sala:CCC333", null],
    ];
    const copia = JSON.parse(JSON.stringify(entradas));
    Object.freeze(entradas);
    entradas.forEach((e) => Object.freeze(e));
    salasRecordadas(entradas);
    expect(entradas).toEqual(copia);
  });
});

describe("escenario 2 (la más reciente primero): orden de salasRecordadas", () => {
  it("si entré en A el lunes y en B el martes, B va antes", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:AAAAAA", sesion("Ana", { guardadaEl: LUNES })],
      ["gramola:sala:BBBBBB", sesion("Ana", { guardadaEl: MARTES })],
    ]);
    expect(codigos(lista)).toEqual(["BBBBBB", "AAAAAA"]);
  });

  it("ordena de guardadaEl más reciente a más antigua, sea cual sea el orden de entrada", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:MARTES", sesion("Ana", { guardadaEl: MARTES })],
      ["gramola:sala:LUNESX", sesion("Ana", { guardadaEl: LUNES })],
      ["gramola:sala:MIERCO", sesion("Ana", { guardadaEl: MIERCOLES })],
    ]);
    expect(codigos(lista)).toEqual(["MIERCO", "MARTES", "LUNESX"]);
  });

  it("compara por fecha, no por texto: dentro del mismo día manda la hora", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:PRONTO", sesion("Ana", { guardadaEl: "2026-12-29T09:05:00.000Z" })],
      ["gramola:sala:TARDEX", sesion("Ana", { guardadaEl: "2026-12-29T21:30:00.000Z" })],
    ]);
    expect(codigos(lista)).toEqual(["TARDEX", "PRONTO"]);
  });

  it("las que no tienen fecha van al final", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:SINFEC", sesion("Ana")],
      ["gramola:sala:LUNESX", sesion("Ana", { guardadaEl: LUNES })],
      ["gramola:sala:MARTES", sesion("Ana", { guardadaEl: MARTES })],
    ]);
    expect(codigos(lista)).toEqual(["MARTES", "LUNESX", "SINFEC"]);
  });

  it("las que no tienen fecha van ordenadas por código entre ellas", async () => {
    const { salasRecordadas } = await tusSalas();
    const lista = salasRecordadas([
      ["gramola:sala:ZZZ999", sesion("Ana")],
      ["gramola:sala:AAA111", sesion("Ana")],
      ["gramola:sala:MMM555", sesion("Ana", { guardadaEl: LUNES })],
      ["gramola:sala:KKK333", sesion("Ana")],
    ]);
    expect(codigos(lista)).toEqual(["MMM555", "AAA111", "KKK333", "ZZZ999"]);
  });
});
