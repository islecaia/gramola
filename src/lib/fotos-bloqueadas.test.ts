import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fotosBloqueadasPara, mensajeFotosBloqueadas, validarFotosDesde } from "./fotos";
import { puede } from "./permisos";
import type { Rol } from "./tipos";

/**
 * Encargo `gdd/encargos/fotos-bloqueadas.md` (FR-043): fotos bloqueadas para los invitados hasta una fecha.
 */

const DESDE = "2026-12-31T21:00:00.000Z"; // jueves 31 de diciembre, 22:00 en Madrid
const HORA = Date.parse(DESDE);
const ANTES = HORA - 60_000;
const MUCHO_ANTES = HORA - 3 * 24 * 60 * 60 * 1000;
const DESPUES = HORA + 60_000;
const ROLES: Rol[] = ["host", "admin", "guest"];

describe("fotos-bloqueadas, escenario 1 (el invitado espera)", () => {
  it("fotosBloqueadasPara('guest', desde, antes) es true", () => {
    expect(fotosBloqueadasPara("guest", DESDE, ANTES)).toBe(true);
    expect(fotosBloqueadasPara("guest", DESDE, MUCHO_ANTES)).toBe(true);
  });

  it("mensajeFotosBloqueadas da el texto del ejemplo del encargo (viernes 1 de enero, 22:00, Europe/Madrid)", () => {
    expect(mensajeFotosBloqueadas("2027-01-01T21:00:00Z", "Europe/Madrid")).toBe(
      "Podréis subir fotos a partir del viernes 1 de enero a las 22:00",
    );
  });

  it("mensajeFotosBloqueadas: jueves 31 de diciembre a las 22:00 en Europe/Madrid", () => {
    expect(mensajeFotosBloqueadas("2026-12-31T21:00:00Z", "Europe/Madrid")).toBe(
      "Podréis subir fotos a partir del jueves 31 de diciembre a las 22:00",
    );
  });

  it("mensajeFotosBloqueadas: la hora lleva dos cifras en horas y minutos (09:05)", () => {
    expect(mensajeFotosBloqueadas("2027-01-01T08:05:00Z", "Europe/Madrid")).toBe(
      "Podréis subir fotos a partir del viernes 1 de enero a las 09:05",
    );
  });

  it("mensajeFotosBloqueadas: respeta el horario de verano de la zona (jueves 15 de julio a las 20:30)", () => {
    expect(mensajeFotosBloqueadas("2027-07-15T18:30:00Z", "Europe/Madrid")).toBe(
      "Podréis subir fotos a partir del jueves 15 de julio a las 20:30",
    );
  });

  it("mensajeFotosBloqueadas: usa la zona indicada (la misma hora en UTC da 21:00)", () => {
    expect(mensajeFotosBloqueadas("2026-12-31T21:00:00Z", "UTC")).toBe(
      "Podréis subir fotos a partir del jueves 31 de diciembre a las 21:00",
    );
  });

  it("mensajeFotosBloqueadas sin zona (la del dispositivo) da un texto con el mismo formato", () => {
    expect(mensajeFotosBloqueadas(DESDE)).toMatch(
      /^Podréis subir fotos a partir del (lunes|martes|miércoles|jueves|viernes|sábado|domingo) \d{1,2} de [a-z]+ a las \d{2}:\d{2}$/,
    );
  });
});

describe("fotos-bloqueadas, escenario 2 (el anfitrión y los administradores no esperan)", () => {
  it("fotosBloqueadasPara es false para host y admin antes de la hora", () => {
    expect(fotosBloqueadasPara("host", DESDE, ANTES)).toBe(false);
    expect(fotosBloqueadasPara("admin", DESDE, ANTES)).toBe(false);
    expect(fotosBloqueadasPara("host", DESDE, MUCHO_ANTES)).toBe(false);
    expect(fotosBloqueadasPara("admin", DESDE, MUCHO_ANTES)).toBe(false);
  });

  it("puede(rol, 'subirFotosSiempre') es true solo para host y admin", () => {
    expect(puede("host", "subirFotosSiempre")).toBe(true);
    expect(puede("admin", "subirFotosSiempre")).toBe(true);
    expect(puede("guest", "subirFotosSiempre")).toBe(false);
  });

  it("no puede pasar: que se bloquee al anfitrión o a los administradores (en ningún momento)", () => {
    for (const ahora of [MUCHO_ANTES, ANTES, HORA, DESPUES]) {
      expect(fotosBloqueadasPara("host", DESDE, ahora)).toBe(false);
      expect(fotosBloqueadasPara("admin", DESDE, ahora)).toBe(false);
    }
  });
});

describe("fotos-bloqueadas, escenario 3 (llega la hora)", () => {
  it("fotosBloqueadasPara('guest', desde, ahora) es false justo en la hora", () => {
    expect(fotosBloqueadasPara("guest", DESDE, HORA)).toBe(false);
  });

  it("fotosBloqueadasPara('guest', desde, ahora) es false después de la hora", () => {
    expect(fotosBloqueadasPara("guest", DESDE, DESPUES)).toBe(false);
    expect(fotosBloqueadasPara("guest", DESDE, HORA + 5 * 24 * 60 * 60 * 1000)).toBe(false);
  });

  it("acepta la fecha con desfase horario además de en UTC", () => {
    expect(fotosBloqueadasPara("guest", "2026-12-31T22:00:00+01:00", ANTES)).toBe(true);
    expect(fotosBloqueadasPara("guest", "2026-12-31T22:00:00+01:00", HORA)).toBe(false);
  });
});

describe("fotos-bloqueadas, escenario 4 (sin fecha no cambia nada)", () => {
  it("fotosBloqueadasPara es false con desde null, para todos los roles", () => {
    for (const rol of ROLES) expect(fotosBloqueadasPara(rol, null, ANTES)).toBe(false);
  });

  it("fotosBloqueadasPara es false con desde vacío, para todos los roles", () => {
    for (const rol of ROLES) expect(fotosBloqueadasPara(rol, "", ANTES)).toBe(false);
  });

  it("fotosBloqueadasPara es false con desde no válido, para todos los roles", () => {
    for (const rol of ROLES) {
      expect(fotosBloqueadasPara(rol, "no es una fecha", ANTES)).toBe(false);
      expect(fotosBloqueadasPara(rol, "2026-13-45T99:00:00Z", 0)).toBe(false);
    }
  });

  it("validarFotosDesde devuelve null con null y con cadena vacía", () => {
    expect(validarFotosDesde(null)).toBeNull();
    expect(validarFotosDesde("")).toBeNull();
  });

  it("validarFotosDesde devuelve la fecha en ISO (toISOString) con una fecha válida", () => {
    expect(validarFotosDesde("2026-12-31T21:00:00Z")).toBe("2026-12-31T21:00:00.000Z");
    expect(validarFotosDesde("2026-12-31T22:00:00+01:00")).toBe("2026-12-31T21:00:00.000Z");
    expect(validarFotosDesde(DESDE)).toBe(DESDE);
  });

  it("validarFotosDesde devuelve undefined con un número", () => {
    expect(validarFotosDesde(HORA)).toBeUndefined();
    expect(validarFotosDesde(0)).toBeUndefined();
  });

  it("validarFotosDesde devuelve undefined con un texto que no es fecha", () => {
    expect(validarFotosDesde("mañana")).toBeUndefined();
    expect(validarFotosDesde("2026-13-45T99:00:00Z")).toBeUndefined();
  });

  it("validarFotosDesde devuelve undefined con un objeto (y con otros tipos)", () => {
    expect(validarFotosDesde({ fecha: DESDE })).toBeUndefined();
    expect(validarFotosDesde(new Date(HORA))).toBeUndefined();
    expect(validarFotosDesde([DESDE])).toBeUndefined();
    expect(validarFotosDesde(true)).toBeUndefined();
    expect(validarFotosDesde(undefined)).toBeUndefined();
  });
});

describe("fotos-bloqueadas, escenario 5 (el servidor no se fía del navegador): migración 0013", () => {
  const ruta = fileURLToPath(new URL("../../supabase/migrations/0013_fotos_bloqueadas.sql", import.meta.url));
  // Sin comentarios: el «Cómo deshacerlo» nombra el drop column sin ejecutarlo.
  const sql = () =>
    existsSync(ruta)
      ? readFileSync(ruta, "utf8")
          .toLowerCase()
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/--[^\n]*/g, "")
      : "";

  it("existe la migración 0013_fotos_bloqueadas.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("añade photos_from timestamptz a rooms", () => {
    expect(sql()).toMatch(
      /alter\s+table\s+(public\.)?rooms\s+add\s+column\s+(if\s+not\s+exists\s+)?photos_from\s+timestamptz\b/,
    );
  });

  it("la columna admite null (vacío = sin bloqueo) y no borra nada", () => {
    expect(sql()).not.toMatch(/photos_from\s+timestamptz\s+not\s+null/);
    expect(sql()).not.toMatch(/\bdrop\b/);
  });
});
