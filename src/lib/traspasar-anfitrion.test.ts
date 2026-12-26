import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Encargo `gdd/encargos/traspasar-anfitrion.md` (FR-042), escenario 4 («Siempre un solo anfitrión»):
 * la migración 0012 crea `public.traspasar_anfitrion(p_sala uuid, p_antiguo uuid, p_nuevo uuid) returns boolean`,
 * que dentro de una sola función pasa primero al antiguo a `admin` y después al nuevo a `host`,
 * y solo la puede llamar el servidor.
 */

const ruta = fileURLToPath(new URL("../../supabase/migrations/0012_traspasar_anfitrion.sql", import.meta.url));
// Sin comentarios: el «Cómo deshacerlo» nombra el drop function sin ejecutarlo.
const sql = () =>
  existsSync(ruta)
    ? readFileSync(ruta, "utf8")
        .toLowerCase()
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/--[^\n]*/g, "")
    : "";

/** Cuerpo de la función (entre los `$$` o `$etiqueta$` que siguen a su `create function`). */
const cuerpo = () => {
  const texto = sql();
  const inicio = texto.search(/create\s+(or\s+replace\s+)?function\s+(public\.)?traspasar_anfitrion\b/);
  if (inicio < 0) return "";
  const resto = texto.slice(inicio);
  const m = resto.match(/(\$[a-z_]*\$)([\s\S]*?)\1/);
  return m?.[2] ?? "";
};

describe("traspasar-anfitrion, escenario 4 (siempre un solo anfitrión): migración 0012", () => {
  it("existe la migración 0012_traspasar_anfitrion.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("crea public.traspasar_anfitrion(p_sala uuid, p_antiguo uuid, p_nuevo uuid) que devuelve boolean", () => {
    expect(sql()).toMatch(
      /create\s+(or\s+replace\s+)?function\s+public\.traspasar_anfitrion\s*\(\s*p_sala\s+uuid\s*,\s*p_antiguo\s+uuid\s*,\s*p_nuevo\s+uuid\s*\)\s*returns\s+boolean\b/,
    );
  });

  it("dentro de la función, primero el antiguo pasa a admin y después el nuevo pasa a host", () => {
    const c = cuerpo();
    expect(c).not.toBe("");
    const aAdmin = c.search(/update\s+(public\.)?participants\s+set\s+role\s*=\s*'admin'/);
    const aHost = c.search(/update\s+(public\.)?participants\s+set\s+role\s*=\s*'host'/);
    expect(aAdmin, "update a 'admin' dentro de la función").toBeGreaterThanOrEqual(0);
    expect(aHost, "update a 'host' dentro de la función").toBeGreaterThanOrEqual(0);
    expect(aAdmin).toBeLessThan(aHost);
  });

  it("el antiguo es p_antiguo y el nuevo es p_nuevo, los dos de la sala p_sala", () => {
    const c = cuerpo();
    const aAdmin = c.match(/update\s+(public\.)?participants\s+set\s+role\s*=\s*'admin'[\s\S]*?;/)?.[0] ?? "";
    const aHost = c.match(/update\s+(public\.)?participants\s+set\s+role\s*=\s*'host'[\s\S]*?;/)?.[0] ?? "";
    expect(aAdmin).toMatch(/\bp_antiguo\b/);
    expect(aAdmin).toMatch(/\bp_sala\b/);
    expect(aHost).toMatch(/\bp_nuevo\b/);
    expect(aHost).toMatch(/\bp_sala\b/);
  });

  it("el nuevo solo pasa a host si no está expulsado", () => {
    const aHost = cuerpo().match(/update\s+(public\.)?participants\s+set\s+role\s*=\s*'host'[\s\S]*?;/)?.[0] ?? "";
    expect(aHost).toMatch(/\bexpelled_at\b/);
  });

  it("si el nuevo no vale, lanza un error para deshacer también el primer cambio (nunca cero anfitriones)", () => {
    const c = cuerpo();
    const aHost = c.search(/update\s+(public\.)?participants\s+set\s+role\s*=\s*'host'/);
    expect(aHost).toBeGreaterThanOrEqual(0);
    expect(c.slice(aHost)).toMatch(/\braise\s+exception\b/);
  });

  it("solo la llama el servidor: quita el permiso de ejecutarla a anon y a authenticated", () => {
    const revocas = sql().match(/revoke[^;]*on\s+function\s+(public\.)?traspasar_anfitrion\b[^;]*;/g) ?? [];
    const de = revocas.join(" ");
    expect(de).toMatch(/from[^;]*\banon\b/);
    expect(de).toMatch(/from[^;]*\bauthenticated\b/);
    expect(sql()).not.toMatch(/grant[^;]*on\s+function\s+(public\.)?traspasar_anfitrion\b[^;]*to[^;]*\b(anon|authenticated|public)\b/);
  });

  it("no toca el índice participants_one_host_idx (un solo anfitrión por sala)", () => {
    expect(sql()).not.toMatch(/\b(drop|alter)\s+index\b[^;]*participants_one_host_idx/);
  });

  it("no puede pasar: que se rompa lo que ya hay (no borra ni cambia tablas)", () => {
    const texto = sql();
    expect(texto).not.toBe("");
    expect(texto).not.toMatch(/\bdrop\s+table\b/);
    expect(texto).not.toMatch(/\bdelete\s+from\b/);
    expect(texto).not.toMatch(/\btruncate\b/);
    expect(texto).not.toMatch(/\balter\s+table\b/);
  });
});
