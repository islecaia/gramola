import { describe, expect, it } from "vitest";
import { esCodigoValido, generarCodigo, generarToken, hashToken, limpiarTexto, normalizarCodigo } from "./sala";

describe("códigos de sala (HU1, HU2)", () => {
  it("genera 6 letras mayúsculas sin I ni O, que se confunden al leerlas", () => {
    for (let i = 0; i < 200; i++) {
      const codigo = generarCodigo();
      expect(codigo).toMatch(/^[A-HJ-NP-Z]{6}$/);
      expect(esCodigoValido(codigo)).toBe(true);
    }
  });

  it("acepta el código escrito en minúsculas o con espacios", () => {
    expect(normalizarCodigo("  kbukbb ")).toBe("KBUKBB");
  });

  it.each(["ABC12", "ABCDEFG", "abcdef", "", "ABC-EF"])("rechaza %j", (codigo) => {
    expect(esCodigoValido(codigo)).toBe(false);
  });
});

describe("tokens anónimos (FR-003)", () => {
  it("son aleatorios y largos", () => {
    const a = generarToken();
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(generarToken()).not.toBe(a);
  });

  it("se guardan como hash: siempre el mismo para el mismo token y nunca el token", () => {
    const token = generarToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
  });
});

describe("limpiarTexto (alias y nombre de sala)", () => {
  it("recorta y junta los espacios repetidos", () => {
    expect(limpiarTexto("  Ana   María  ", 30)).toBe("Ana María");
  });

  it("corta al máximo", () => {
    expect(limpiarTexto("x".repeat(50), 27)).toHaveLength(27);
  });

  it.each([undefined, null, 42, {}, "   "])("devuelve vacío con %j", (valor) => {
    expect(limpiarTexto(valor, 30)).toBe("");
  });
});
