import { describe, expect, it } from "vitest";
import {
  estaFuera,
  expulsionVigente,
  finExpulsion,
  textoExpulsion,
  validarDuracionExpulsion,
} from "./expulsion";

const AHORA = Date.parse("2026-12-23T21:00:00Z");
const enMin = (min: number) => new Date(AHORA + min * 60_000).toISOString();

describe("validarDuracionExpulsion (FR-032)", () => {
  it("15 min, 1 hora o sin límite", () => {
    expect(validarDuracionExpulsion(15)).toEqual({ ok: true, minutos: 15 });
    expect(validarDuracionExpulsion(60)).toEqual({ ok: true, minutos: 60 });
    expect(validarDuracionExpulsion(null)).toEqual({ ok: true, minutos: null });
  });
  it("cualquier otra cosa no vale", () => {
    for (const v of [0, 30, -15, "15", undefined])
      expect(validarDuracionExpulsion(v).ok).toBe(false);
  });
});

describe("finExpulsion", () => {
  it("suma los minutos; sin límite no tiene fin", () => {
    expect(finExpulsion(AHORA, 15)).toBe(enMin(15));
    expect(finExpulsion(AHORA, null)).toBeNull();
  });
});

describe("expulsionVigente", () => {
  it("sin expulsar, nada", () =>
    expect(
      expulsionVigente({ expelled_at: null, expelled_until: null }, AHORA),
    ).toBeNull());
  it("temporal y sin acabar: hasta cuándo", () =>
    expect(
      expulsionVigente(
        { expelled_at: enMin(-5), expelled_until: enMin(10) },
        AHORA,
      ),
    ).toEqual({ hasta: enMin(10) }));
  it("temporal y ya acabada: puede volver", () =>
    expect(
      expulsionVigente(
        { expelled_at: enMin(-20), expelled_until: enMin(-5) },
        AHORA,
      ),
    ).toBeNull());
  it("sin límite: siempre", () =>
    expect(
      expulsionVigente(
        { expelled_at: enMin(-600), expelled_until: null },
        AHORA,
      ),
    ).toEqual({ hasta: null }));
});

describe("textoExpulsion", () => {
  it("sin límite", () =>
    expect(textoExpulsion(null, AHORA)).toBe("Un administrador te ha sacado de esta sala."));
  it("temporal: los minutos que faltan, redondeando hacia arriba", () => {
    expect(textoExpulsion(enMin(44.2), AHORA)).toBe(
      "Un administrador te ha sacado de esta sala. Podrás volver a entrar en 45 minutos.",
    );
    expect(textoExpulsion(enMin(0.3), AHORA)).toBe(
      "Un administrador te ha sacado de esta sala. Podrás volver a entrar en 1 minuto.",
    );
  });
});

describe("estaFuera", () => {
  it("fuera mientras dure; dentro al acabar o sin expulsar", () => {
    expect(
      estaFuera({ expulsadoEl: enMin(-1), expulsadoHasta: null }, AHORA),
    ).toBe(true);
    expect(
      estaFuera({ expulsadoEl: enMin(-20), expulsadoHasta: enMin(-1) }, AHORA),
    ).toBe(false);
    expect(estaFuera({ expulsadoEl: null, expulsadoHasta: null }, AHORA)).toBe(
      false,
    );
  });
});
