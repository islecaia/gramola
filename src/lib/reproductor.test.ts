import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { cambiosPosicion, mensajeOcupado, pasarALaSiguiente, situacionReproductor } from "./reproductor";
import { REPRODUCTOR_CADUCA_MS } from "./tipos";

const AHORA = new Date("2026-12-17T21:00:00Z");
const hace = (ms: number) => new Date(AHORA.getTime() - ms).toISOString();

describe("situacionReproductor (FR-022)", () => {
  const estado = (dispositivo: string | null, vistoHaceMs: number | null) => ({
    player_participant_id: dispositivo ? "p1" : null,
    player_device_id: dispositivo,
    player_seen_at: vistoHaceMs === null ? null : hace(vistoHaceMs),
  });
  it("sin reproductor, nadie está activo", () =>
    expect(situacionReproductor(estado(null, null), "mio", AHORA)).toEqual({ soyYo: false, activo: false }));
  it("otro dispositivo con latido reciente está activo", () =>
    expect(situacionReproductor(estado("otro", 1000), "mio", AHORA)).toEqual({ soyYo: false, activo: true }));
  it("si su último latido caducó, ya no cuenta", () =>
    expect(situacionReproductor(estado("otro", REPRODUCTOR_CADUCA_MS), "mio", AHORA).activo).toBe(false));
  it("reconoce a este mismo dispositivo", () => expect(situacionReproductor(estado("mio", 0), "mio", AHORA).soyYo).toBe(true));
});

describe("mensajeOcupado", () => {
  it("al anfitrión no le dice que solo él puede pasarlo", () =>
    expect(mensajeOcupado("Ana", true)).toBe("Ya hay un reproductor activo en el dispositivo de Ana."));
  it("a un admin le explica quién puede, aunque no se sepa el alias", () =>
    expect(mensajeOcupado(null, false)).toBe("Ya hay un reproductor activo. Solo el anfitrión puede pasarlo a este dispositivo."));
});

describe("cambiosPosicion", () => {
  it("en pausa marca played_at y fija started_at en el segundo del vídeo", () =>
    expect(cambiosPosicion(90.7, true, AHORA)).toEqual({ started_at: hace(90_000), played_at: AHORA.toISOString() }));
  it("al reanudar played_at vuelve a null", () => expect(cambiosPosicion(5, false, AHORA).played_at).toBeNull());
});

describe("pasarALaSiguiente (FR-008, FR-009)", () => {
  const conCola = (cola: string[], sonando: string | null = null) => {
    const responder = (c: Consulta) => {
      if (c.tabla !== "queue_items") return null;
      const estado = c.filtros.find(([col]) => col === "status")?.[2];
      if (c.operacion === "select" && estado === "playing") return sonando ? { id: sonando } : null;
      if (c.operacion === "select" && estado === "queued") return cola.map((id) => ({ id, style_id: null }));
      if (c.operacion === "update" && (c.cambios as { status?: string }).status === "playing") return { id: cola[0] };
      return null;
    };
    return supabaseFalso(responder);
  };

  it("cierra la terminada como sonada y empieza la primera de la cola", async () => {
    const { db, consultas } = conCola(["c2", "c3"]);
    expect(await pasarALaSiguiente(db, "sala", "p1", { terminada: "c1" }, AHORA)).toBe("c2");
    expect(consultas[0].cambios).toEqual({ status: "played", played_at: AHORA.toISOString() });
    expect(consultas[0].filtros).toContainEqual(["status", "eq", "playing"]);
  });

  it("con motivo la marca como saltada", async () => {
    const { db, consultas } = conCola([]);
    expect(await pasarALaSiguiente(db, "sala", "p1", { terminada: "c1", motivo: "manual" }, AHORA)).toBeNull();
    expect(consultas[0].cambios).toMatchObject({ status: "skipped", skip_reason: "manual" });
  });

  it("si otra petición ya puso una a sonar, devuelve esa sin tocar la cola", async () => {
    const { db, consultas } = conCola(["c2"], "c9");
    expect(await pasarALaSiguiente(db, "sala", "p1", {}, AHORA)).toBe("c9");
    expect(consultas.some((c) => c.operacion === "update")).toBe(false);
  });

  it("si nunca consigue empezar una, devuelve undefined tras 3 intentos", async () => {
    const { db, consultas } = supabaseFalso((c) =>
      c.operacion === "select" && c.filtros.some(([, , v]) => v === "queued") ? [{ id: "c2", style_id: null }] : null,
    );
    expect(await pasarALaSiguiente(db, "sala", "p1", {}, AHORA)).toBeUndefined();
    expect(consultas.filter((c) => c.operacion === "update")).toHaveLength(3);
  });
});

describe("pasarALaSiguiente con el modo por estilos (FR-028)", () => {
  it("empieza la primera del bloque que toca, no la primera en llegar", async () => {
    const { db, consultas } = supabaseFalso((c) => {
      const estado = c.filtros.find(([col]) => col === "status")?.[2];
      if (c.tabla === "rooms" && c.operacion === "select") return { style_mode: true, block_size: 2 };
      if (c.tabla === "styles") return [
        { id: "pop", name: "Pop", position: 0 },
        { id: "rock", name: "Rock", position: 1 },
        { id: "otros", name: "Otros", position: 2 },
      ];
      if (c.tabla !== "queue_items") return null;
      if (c.operacion === "update" && (c.cambios as { status?: string }).status === "playing") return { id: "r1" };
      if (c.operacion !== "select") return null;
      if (estado === "queued") return [{ id: "p3", style_id: "pop" }, { id: "r1", style_id: "rock" }];
      if (estado === "playing") return null;
      // Ya sonaron dos de pop seguidas: bloque de pop completo, toca rock.
      return [{ style_id: "pop" }, { style_id: "pop" }, { style_id: "rock" }];
    });
    expect(await pasarALaSiguiente(db, "sala", "p1", {}, AHORA)).toBe("r1");
    const empezar = consultas.find((c) => c.operacion === "update" && (c.cambios as { status?: string }).status === "playing");
    expect(empezar?.filtros).toContainEqual(["id", "eq", "r1"]);
  });
});
