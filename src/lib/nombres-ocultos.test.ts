import { describe, expect, it } from "vitest";
import { aCsv, type CancionExportada } from "./exportar";
import { sinNombres, textoQuienLaPuso, veNombres } from "./nombres-ocultos";
import type { Rol } from "./tipos";

const ROLES: Rol[] = ["host", "admin", "guest"];

const c = (lista: CancionExportada["lista"], id: string, extra: Partial<CancionExportada> = {}): CancionExportada => ({
  lista,
  youtubeId: id.padEnd(11, "x"),
  titulo: `Canción ${id}`,
  canal: "Canal",
  duracionS: 200,
  estilo: "Pop",
  puestaPor: "Ana",
  fecha: "2026-12-16T20:35:00Z",
  ...extra,
});

describe("Escenario 1: apagado por defecto", () => {
  for (const rol of ROLES)
    it(`con nombres sin ocultar, ${rol} ve quién puso cada canción`, () => expect(veNombres(rol, false)).toBe(true));

  it("con nombres sin ocultar, un invitado ve «Ana» en las de otros, «Alguien» si no hay alias y «Tú» en las suyas", () => {
    const ctx = { yoId: "yo", veNombres: veNombres("guest", false) };
    expect(textoQuienLaPuso("otro", "Ana", ctx)).toBe("Ana");
    expect(textoQuienLaPuso("otro", null, ctx)).toBe("Alguien");
    expect(textoQuienLaPuso("yo", "Laura", ctx)).toBe("Tú");
  });
});

describe("Escenario 2: invitado con nombres ocultos", () => {
  it("un invitado no ve nombres si están ocultos", () => expect(veNombres("guest", true)).toBe(false));

  it("las canciones de otros no dicen quién las puso (null), tenga alias o no", () => {
    const ctx = { yoId: "yo", veNombres: false };
    expect(textoQuienLaPuso("otro", "Ana", ctx)).toBeNull();
    expect(textoQuienLaPuso("otro", null, ctx)).toBeNull();
    expect(textoQuienLaPuso(null, null, ctx)).toBeNull();
  });

  it("en las suyas sigue viendo «Tú»", () => {
    expect(textoQuienLaPuso("yo", "Laura", { yoId: "yo", veNombres: false })).toBe("Tú");
    expect(textoQuienLaPuso("yo", null, { yoId: "yo", veNombres: false })).toBe("Tú");
  });

  it("una canción sin autor (anadidaPor null) no es «Tú» aunque yoId sea null", () => {
    expect(textoQuienLaPuso(null, "Ana", { yoId: null, veNombres: true })).toBe("Ana");
    expect(textoQuienLaPuso(null, null, { yoId: null, veNombres: false })).toBeNull();
  });
});

describe("Escenario 3: anfitrión y administradores lo ven todo", () => {
  it("host y admin ven nombres aunque estén ocultos", () => {
    expect(veNombres("host", true)).toBe(true);
    expect(veNombres("admin", true)).toBe(true);
  });

  for (const rol of ["host", "admin"] as const)
    it(`con nombres ocultos, ${rol} ve «Ana», «Alguien» y «Tú»`, () => {
      const ctx = { yoId: "yo", veNombres: veNombres(rol, true) };
      expect(textoQuienLaPuso("otro", "Ana", ctx)).toBe("Ana");
      expect(textoQuienLaPuso("otro", null, ctx)).toBe("Alguien");
      expect(textoQuienLaPuso("yo", "Laura", ctx)).toBe("Tú");
    });
});

describe("Escenario 4: exportar sin nombres", () => {
  const canciones = [
    c("sonando", "s", { puestaPor: "Ana" }),
    c("cola", "a", { puestaPor: "Pedro", estilo: null }),
    c("sonada", "y", { puestaPor: null, titulo: 'Con "comillas"; y punto y coma' }),
  ];

  it("sinNombres deja puestaPor a null en todas y no cambia ningún otro campo", () => {
    const r = sinNombres(canciones);
    expect(r).toHaveLength(canciones.length);
    expect(r.map((x) => x.puestaPor)).toEqual([null, null, null]);
    expect(r).toEqual(canciones.map((x) => ({ ...x, puestaPor: null })));
  });

  it("sinNombres no modifica las canciones de entrada (los de anfitrión y admins siguen con nombres)", () => {
    const copia = structuredClone(canciones);
    sinNombres(canciones);
    expect(canciones).toEqual(copia);
  });

  it("sinNombres con lista vacía devuelve lista vacía", () => expect(sinNombres([])).toEqual([]));

  it("sinNombres conserva campos extra del tipo genérico", () => {
    const r = sinNombres([{ puestaPor: "Ana", id: 7, otro: "x" }]);
    expect(r).toEqual([{ puestaPor: null, id: 7, otro: "x" }]);
  });

  it("con aCsv, la columna «Puesta por» va vacía y el resto del .csv es igual", () => {
    const con = aCsv(canciones).split("\r\n");
    const sin = aCsv(sinNombres(canciones)).split("\r\n");
    expect(sin[0]).toBe(con[0]);
    expect(sin).toHaveLength(con.length);
    const COL = con[0].split(";").indexOf("Puesta por");
    expect(COL).toBe(5);
    // Cada fila (la última termina en "" por el CRLF final) es la misma que la original con «Puesta por» vacía.
    for (let i = 1; i < con.length - 1; i++) {
      const original = canciones[i - 1];
      const esperada = aCsv([{ ...original, puestaPor: null }]).split("\r\n")[1];
      expect(sin[i]).toBe(esperada);
    }
    expect(sin[1].split(";")[COL]).toBe("");
    expect(sin[2].split(";")[COL]).toBe("");
    expect(con[1].split(";")[COL]).toBe("Ana");
    expect(con[2].split(";")[COL]).toBe("Pedro");
  });
});

describe("Escenario 5: pantalla grande y cambio en directo", () => {
  it("la pantalla grande (sin yoId y sin ver nombres) no enseña «la puso…»", () => {
    const ctx = { yoId: null, veNombres: false };
    expect(textoQuienLaPuso("otro", "Ana", ctx)).toBeNull();
    expect(textoQuienLaPuso("host-id", "Laura", ctx)).toBeNull();
    expect(textoQuienLaPuso(null, null, ctx)).toBeNull();
  });

  it("al desactivar, el mismo cálculo vuelve a enseñar el nombre", () => {
    expect(textoQuienLaPuso("otro", "Ana", { yoId: null, veNombres: veNombres("host", false) })).toBe("Ana");
  });
});

describe("Qué no puede pasar", () => {
  it("un invitado no gana ver nombres por desactivar o activar: solo depende de rol y ajuste", () => {
    expect(veNombres("guest", true)).toBe(false);
    expect(veNombres("guest", false)).toBe(true);
  });

  it("no se cambia quién puso cada canción: textoQuienLaPuso y sinNombres no tocan sus argumentos", () => {
    const ctx = Object.freeze({ yoId: "yo", veNombres: false });
    expect(() => textoQuienLaPuso("otro", "Ana", ctx)).not.toThrow();
    const entrada = Object.freeze([Object.freeze(c("cola", "a"))]);
    expect(() => sinNombres(entrada as unknown as CancionExportada[])).not.toThrow();
    expect(entrada[0].puestaPor).toBe("Ana");
  });
});
