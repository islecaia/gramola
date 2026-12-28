import { describe, expect, it } from "vitest";
import { CLAVE_PESTANA, NOMBRE_PESTANA, pestanaInicial, pestanasVisibles } from "./pestanas-gestion";

describe("Escenario 1: tres pestañas ordenadas", () => {
  it("el anfitrión (puede gestionar) ve Personas, Sala y Lista, en ese orden", () => {
    expect(pestanasVisibles(true)).toEqual(["personas", "sala", "lista"]);
  });

  it("los nombres que se muestran son «Personas», «Sala» y «Lista»", () => {
    expect(NOMBRE_PESTANA).toEqual({ personas: "Personas", sala: "Sala", lista: "Lista" });
  });

  it("ya no existe la pestaña «estilos»: su contenido pasa a Lista", () => {
    expect(Object.keys(NOMBRE_PESTANA)).not.toContain("estilos");
    expect(pestanasVisibles(true)).not.toContain("estilos");
    expect(pestanasVisibles(false)).not.toContain("estilos");
  });
});

describe("Escenario 2: recuerda la pestaña", () => {
  it("la clave de localStorage es «gramola-pestana-gestion»", () => {
    expect(CLAVE_PESTANA).toBe("gramola-pestana-gestion");
  });

  it("si el anfitrión dejó abierta Lista, se abre en Lista", () => {
    expect(pestanaInicial("lista", true)).toBe("lista");
  });

  for (const p of ["personas", "sala", "lista"] as const)
    it(`con permiso, la pestaña guardada «${p}» se respeta`, () => expect(pestanaInicial(p, true)).toBe(p));

  for (const p of ["personas", "lista"] as const)
    it(`sin permiso, la pestaña guardada visible «${p}» se respeta`, () => expect(pestanaInicial(p, false)).toBe(p));

  it("la primera vez (nada guardado, null) se abre en Personas", () => {
    expect(pestanaInicial(null, true)).toBe("personas");
    expect(pestanaInicial(null, false)).toBe("personas");
  });

  it("con la pestaña antigua «estilos» guardada se abre en Personas", () => {
    expect(pestanaInicial("estilos", true)).toBe("personas");
    expect(pestanaInicial("estilos", false)).toBe("personas");
  });

  for (const raro of ["ajustes", "", "Lista", " lista", "undefined", "{}"])
    it(`con un valor desconocido guardado (${JSON.stringify(raro)}) se abre en Personas`, () => {
      expect(pestanaInicial(raro, true)).toBe("personas");
      expect(pestanaInicial(raro, false)).toBe("personas");
    });
});

describe("Escenario 3: invitados", () => {
  it("un invitado (sin permiso) ve Personas y Lista, y no ve Sala", () => {
    expect(pestanasVisibles(false)).toEqual(["personas", "lista"]);
    expect(pestanasVisibles(false)).not.toContain("sala");
  });

  it("si un invitado tiene «sala» guardada (p. ej. fue anfitrión en ese dispositivo), se abre en Personas", () => {
    expect(pestanaInicial("sala", false)).toBe("personas");
  });

  it("la pestaña inicial siempre es una de las visibles para ese permiso", () => {
    for (const permiso of [true, false])
      for (const g of [null, "personas", "sala", "lista", "estilos", "x"])
        expect(pestanasVisibles(permiso)).toContain(pestanaInicial(g, permiso));
  });
});

describe("Qué no puede pasar: localStorage no disponible (modo privado)", () => {
  it("sin valor leído (null, como cuando localStorage falla) se abre en Personas sin lanzar error", () => {
    expect(() => pestanaInicial(null, true)).not.toThrow();
    expect(pestanaInicial(null, true)).toBe("personas");
  });
});

describe("Qué no puede pasar: nadie ve una pestaña que antes no veía", () => {
  it("cada pestaña visible tiene nombre y la lista no se repite", () => {
    for (const permiso of [true, false]) {
      const v = pestanasVisibles(permiso);
      expect(new Set(v).size).toBe(v.length);
      for (const p of v) expect(NOMBRE_PESTANA[p]).toBeTruthy();
    }
  });

  it("las pestañas del invitado son un subconjunto de las del anfitrión", () => {
    const host = pestanasVisibles(true);
    for (const p of pestanasVisibles(false)) expect(host).toContain(p);
  });
});
