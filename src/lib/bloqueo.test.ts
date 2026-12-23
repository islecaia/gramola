import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { bloqueosTrasSonar, calcularBloqueos, etiquetaBloqueo, mensajeBloqueo } from "./bloqueo";

const AHORA = Date.parse("2026-12-16T21:00:00Z");
const haceMin = (min: number) => new Date(AHORA - min * 60_000).toISOString();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

/** Sala con su modo de bloqueo y las canciones que ya sonaron (las que devolvería la consulta). */
function sala(modo: "minutes" | "permanent", minutos: number, sonadas: { youtube_id: string; played_at: string }[]) {
  return supabaseFalso((c: Consulta) =>
    c.tabla === "rooms" ? { cooldown_mode: modo, cooldown_minutes: minutos } : sonadas,
  );
}

// HU5 / FR-011 / FR-012: bloqueo de una canción después de sonar.
describe("bloqueosTrasSonar", () => {
  it("por tiempo: dice cuántos minutos faltan, redondeando hacia arriba", async () => {
    const { db } = sala("minutes", 60, [{ youtube_id: "aaaaaaaaaaa", played_at: haceMin(18.5) }]);
    const bloqueos = await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa", "bbbbbbbbbbb"]);
    expect(bloqueos.get("aaaaaaaaaaa")).toEqual({ definitivo: false, minutosRestantes: 42 });
    expect(bloqueos.has("bbbbbbbbbbb")).toBe(false);
  });

  it("por tiempo: solo busca las que sonaron dentro del plazo y solo las sonadas, no las saltadas", async () => {
    const { db, consultas } = sala("minutes", 60, []);
    await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa"]);
    const cola = consultas.find((c) => c.tabla === "queue_items")!;
    expect(cola.filtros).toContainEqual(["status", "eq", "played"]);
    expect(cola.filtros).toContainEqual(["played_at", "gte", haceMin(60)]);
  });

  it("si sonó dos veces, manda la más reciente", async () => {
    const { db } = sala("minutes", 60, [
      { youtube_id: "aaaaaaaaaaa", played_at: haceMin(50) },
      { youtube_id: "aaaaaaaaaaa", played_at: haceMin(5) },
    ]);
    expect((await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa"])).get("aaaaaaaaaaa")).toEqual({
      definitivo: false,
      minutosRestantes: 55,
    });
  });

  it("nunca dice «disponible en 0 min» en el último minuto", async () => {
    const { db } = sala("minutes", 60, [{ youtube_id: "aaaaaaaaaaa", played_at: haceMin(59.9) }]);
    expect((await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa"])).get("aaaaaaaaaaa")).toEqual({
      definitivo: false,
      minutosRestantes: 1,
    });
  });

  it("definitivo: una canción que sonó no vuelve, sin límite de tiempo", async () => {
    const { db, consultas } = sala("permanent", 60, [{ youtube_id: "aaaaaaaaaaa", played_at: haceMin(600) }]);
    expect((await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa"])).get("aaaaaaaaaaa")).toEqual({ definitivo: true });
    expect(consultas.find((c) => c.tabla === "queue_items")!.filtros.some(([col]) => col === "played_at")).toBe(false);
  });

  it("con 0 minutos no hay bloqueo y ni siquiera consulta la cola", async () => {
    const { db, consultas } = sala("minutes", 0, [{ youtube_id: "aaaaaaaaaaa", played_at: haceMin(1) }]);
    expect((await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa"])).size).toBe(0);
    expect(consultas.some((c) => c.tabla === "queue_items")).toBe(false);
  });

  it("si le pasan los ajustes de la sala (ya pedidos), no los vuelve a consultar", async () => {
    const { db, consultas } = sala("minutes", 60, [{ youtube_id: "aaaaaaaaaaa", played_at: haceMin(18.5) }]);
    const ajustes = Promise.resolve({ cooldown_mode: "minutes", cooldown_minutes: 60 });
    expect((await bloqueosTrasSonar(db, "sala", ["aaaaaaaaaaa"], ajustes)).get("aaaaaaaaaaa")).toEqual({
      definitivo: false,
      minutosRestantes: 42,
    });
    expect(consultas.map((c) => c.tabla)).toEqual(["queue_items"]);
  });

  it("sin vídeos que comprobar no consulta nada", async () => {
    const { db, consultas } = sala("minutes", 60, []);
    expect((await bloqueosTrasSonar(db, "sala", [])).size).toBe(0);
    expect(consultas).toHaveLength(0);
  });
});

describe("textos del bloqueo", () => {
  it("mensaje al intentar añadirla (HU5 escenario 2)", () => {
    expect(mensajeBloqueo({ definitivo: false, minutosRestantes: 42 })).toBe("Ya sonó, podrás volver a ponerla en 42 min.");
    expect(mensajeBloqueo({ definitivo: false, minutosRestantes: 90 })).toBe("Ya sonó, podrás volver a ponerla en 1 h 30 min.");
    expect(mensajeBloqueo({ definitivo: true })).toBe("Ya sonó en esta sala y no se puede volver a poner.");
  });

  it("etiqueta en el buscador, como en el diseño (HU5 escenario 4)", () => {
    expect(etiquetaBloqueo({ definitivo: false, minutosRestantes: 42 })).toBe("Ya sonó · disponible en 42 min");
    expect(etiquetaBloqueo({ definitivo: false, minutosRestantes: 120 })).toBe("Ya sonó · disponible en 2 h");
    expect(etiquetaBloqueo({ definitivo: true })).toBe("Ya sonó en esta sala");
  });
});

describe("calcularBloqueos (la regla pura, también para «Otra vez», FR-033)", () => {
  const AHORA = Date.parse("2026-12-23T21:00:00Z");
  const hace = (min: number) => new Date(AHORA - min * 60_000).toISOString();
  const minutos = { cooldown_mode: "minutes", cooldown_minutes: 60 };

  it("bloqueada mientras no pasen los minutos; libre después", () => {
    const b = calcularBloqueos(minutos, [{ youtubeId: "a", cuando: hace(18) }, { youtubeId: "b", cuando: hace(75) }], AHORA);
    expect(b.get("a")).toEqual({ definitivo: false, minutosRestantes: 42 });
    expect(b.has("b")).toBe(false);
  });
  it("si sonó varias veces, cuenta la última", () => {
    const b = calcularBloqueos(minutos, [{ youtubeId: "a", cuando: hace(50) }, { youtubeId: "a", cuando: hace(5) }], AHORA);
    expect(b.get("a")).toEqual({ definitivo: false, minutosRestantes: 55 });
  });
  it("definitivo: siempre bloqueada; con 0 minutos, nunca", () => {
    expect(calcularBloqueos({ cooldown_mode: "permanent", cooldown_minutes: null }, [{ youtubeId: "a", cuando: hace(600) }], AHORA).get("a")).toEqual({ definitivo: true });
    expect(calcularBloqueos({ cooldown_mode: "minutes", cooldown_minutes: 0 }, [{ youtubeId: "a", cuando: hace(1) }], AHORA).size).toBe(0);
  });
});
