import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabaseFalso } from "@/test/supabase-falso";
import { abrirSala, autenticar, buscarSalaActiva, leerCuerpo } from "./api";
import { CADUCIDAD_SALA_MS } from "./tipos";

const AHORA = Date.parse("2026-12-16T21:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

const filaSala = (ultimaActividadMs: number) => ({
  id: "id-sala",
  code: "KBUKBB",
  name: "Fiesta",
  last_activity_at: new Date(AHORA - ultimaActividadMs).toISOString(),
});

// FR-023: una sala sin actividad durante 5 días se cierra sola la primera vez que alguien la pide.
describe("buscarSalaActiva", () => {
  it("devuelve la sala activa con los nombres que usa la app", async () => {
    const { db, consultas } = supabaseFalso(() => filaSala(60_000));
    expect(await buscarSalaActiva(db, "KBUKBB")).toEqual({ id: "id-sala", codigo: "KBUKBB", nombre: "Fiesta" });
    expect(consultas[0].filtros).toContainEqual(["status", "eq", "active"]);
    expect(consultas.some((c) => c.operacion === "update")).toBe(false);
  });

  it("con más de 5 días sin actividad, la cierra y responde que no existe", async () => {
    const { db, consultas } = supabaseFalso((c) => (c.operacion === "select" ? filaSala(CADUCIDAD_SALA_MS + 1) : null));
    expect(await buscarSalaActiva(db, "KBUKBB")).toBeNull();
    const cierre = consultas.find((c) => c.operacion === "update");
    expect(cierre?.cambios).toEqual({ status: "closed" });
    expect(cierre?.filtros).toContainEqual(["id", "eq", "id-sala"]);
  });

  it("justo en el límite de 5 días sigue abierta", async () => {
    const { db } = supabaseFalso(() => filaSala(CADUCIDAD_SALA_MS));
    expect(await buscarSalaActiva(db, "KBUKBB")).not.toBeNull();
  });

  it("si no existe o ya está cerrada, null", async () => {
    const { db } = supabaseFalso(() => null);
    expect(await buscarSalaActiva(db, "ZZZZZZ")).toBeNull();
  });
});

describe("autenticar", () => {
  it("sin token válido ni siquiera consulta la base de datos", async () => {
    const { db, consultas } = supabaseFalso();
    for (const token of [undefined, null, "", 42]) expect(await autenticar(db, "id-sala", token)).toBeNull();
    expect(consultas).toHaveLength(0);
  });

  it("busca por el hash del token, nunca por el token, y solo en esa sala", async () => {
    const { db, consultas } = supabaseFalso(() => ({ participants: { id: "p1", alias: "Laura", role: "host" } }));
    expect(await autenticar(db, "id-sala", "secreto")).toEqual({ id: "p1", alias: "Laura", rol: "host" });
    const filtros = consultas[0].filtros;
    expect(filtros).toContainEqual(["participants.room_id", "eq", "id-sala"]);
    expect(filtros.some(([, , v]) => v === "secreto")).toBe(false);
  });

  it("un token de otra sala no vale", async () => {
    const { db } = supabaseFalso(() => null);
    expect(await autenticar(db, "id-sala", "token-de-otra-sala")).toBeNull();
  });
});

describe("leerCuerpo", () => {
  const peticion = (cuerpo: string) => new Request("http://x", { method: "POST", body: cuerpo });
  it("devuelve el objeto JSON", async () => expect(await leerCuerpo(peticion('{"token":"t"}'))).toEqual({ token: "t" }));
  it("sin cuerpo, JSON roto, un array o null: objeto vacío", async () => {
    for (const c of ["", "{roto", "[1,2]", "null", "42"]) expect(await leerCuerpo(peticion(c))).toEqual({});
  });
});

describe("abrirSala", () => {
  it("sin Supabase configurado responde 503", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const r = await abrirSala("KBUKBB");
    expect(r).toBeInstanceOf(Response);
    expect((r as Response).status).toBe(503);
    vi.unstubAllEnvs();
  });
});
