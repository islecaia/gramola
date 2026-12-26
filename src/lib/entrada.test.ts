import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import {
  MENSAJE_ENTRADA_BLOQUEADA,
  cambiarPase,
  enlaceDeSala,
  entradaBloqueada,
  generarPase,
  leerPase,
  obtenerPase,
  paseValido,
  puedeEntrarNuevo,
} from "./entrada";

/**
 * Encargo `gdd/encargos/bloquear-entrada.md` (FR-039): con «Bloquear entrada» activo, solo entra
 * alguien nuevo con el pase.
 *
 * Supuestos sobre la base (los da el encargo):
 * - El pase vive en `room_passes` (`room_id`, `pass`), una fila por sala.
 * - El bloqueo es `rooms.entry_locked`, y la sala se busca por `id`.
 * - Las lecturas de una fila concreta se hacen con maybeSingle/single (el falso devuelve un objeto).
 *
 * El falso simula `room_passes` en memoria: select, insert, update, delete y upsert aplican de verdad
 * su filtro por `room_id`. Así se comprueba el estado final, no el orden de las llamadas.
 */

const SALA = "id-sala";
const OTRA = "id-otra";
const FORMATO_PASE = /^[A-Za-z0-9_-]{12}$/;

interface FilaPase {
  room_id: string;
  pass: string;
}

const salaDe = (filtros: Consulta["filtros"]) => filtros.find(([col, op]) => col === "room_id" && op === "eq")?.[2];

/** Base falsa con `room_passes` en memoria y `rooms.entry_locked` fijo por sala. */
function base(pases: FilaPase[] = [], bloqueo: Record<string, boolean> = {}) {
  const { db, consultas } = supabaseFalso((c) => {
    if (c.tabla === "rooms" && c.operacion === "select") {
      const id = c.filtros.find(([col, op]) => col === "id" && op === "eq")?.[2] as string | undefined;
      return id && id in bloqueo ? { id, entry_locked: bloqueo[id] } : null;
    }
    if (c.tabla !== "room_passes") return null;
    const sala = salaDe(c.filtros);
    if (c.operacion === "select") {
      const fila = pases.find((p) => p.room_id === sala);
      return fila ? { ...fila } : null;
    }
    if (c.operacion === "insert") {
      const cuerpo = c.cambios as { __upsert?: unknown } | FilaPase | FilaPase[];
      const esUpsert = !Array.isArray(cuerpo) && "__upsert" in cuerpo;
      const crudas = esUpsert ? (cuerpo as { __upsert: unknown }).__upsert : cuerpo;
      const filas = (Array.isArray(crudas) ? crudas : [crudas]) as FilaPase[];
      for (const nueva of filas) {
        const ya = pases.find((p) => p.room_id === nueva.room_id);
        if (ya && !esUpsert) return null; // clave primaria: no entra una segunda fila
        if (ya) ya.pass = nueva.pass;
        else pases.push({ room_id: nueva.room_id, pass: nueva.pass });
      }
      const primera = pases.find((p) => p.room_id === filas[0]?.room_id);
      return primera ? { ...primera } : null;
    }
    if (c.operacion === "update") {
      const fila = pases.find((p) => p.room_id === sala);
      if (fila) Object.assign(fila, c.cambios as Partial<FilaPase>);
      return fila ? { ...fila } : null;
    }
    if (c.operacion === "delete") {
      for (let i = pases.length - 1; i >= 0; i--) if (pases[i].room_id === sala) pases.splice(i, 1);
      return null;
    }
    return null;
  });
  // El falso compartido no tiene upsert: se añade aquí y se apunta como un insert marcado.
  const desde = db.from.bind(db);
  (db as unknown as { from: (t: string) => unknown }).from = (tabla: string) => {
    const q = desde(tabla) as unknown as Record<string, (...a: unknown[]) => unknown>;
    q.upsert = (cambios: unknown) => q.insert({ __upsert: cambios });
    return q;
  };
  const paseDe = (salaId: string) => pases.find((p) => p.room_id === salaId)?.pass ?? null;
  return { db, consultas, pases, paseDe };
}

/** Base cuya lectura falla, como si la migración 0008 no estuviera aplicada. */
function baseQueFalla(modo: "error" | "lanza"): SupabaseClient {
  const fin = () =>
    modo === "lanza"
      ? Promise.reject(new Error("column rooms.entry_locked does not exist"))
      : Promise.resolve({ data: null, error: { code: "42703", message: "column rooms.entry_locked does not exist" } });
  const q: unknown = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then") return (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => fin().then(ok, ko);
        if (prop === "single" || prop === "maybeSingle") return fin;
        return () => q;
      },
    },
  );
  return { from: () => q } as unknown as SupabaseClient;
}

describe("MENSAJE_ENTRADA_BLOQUEADA", () => {
  it("escenario 2 (bloqueada sin pase): es el aviso acordado en el encargo", () => {
    expect(MENSAJE_ENTRADA_BLOQUEADA).toBe("Esta sala no admite a nadie más ahora mismo. Pide un pase al anfitrión.");
  });
});

describe("puedeEntrarNuevo", () => {
  it("escenario 1 (abierta por defecto): sin bloquear entra cualquiera, con o sin pase", () => {
    expect(puedeEntrarNuevo(false, null, undefined)).toBe(true);
    expect(puedeEntrarNuevo(false, "Ab3dEf6hIj9k", undefined)).toBe(true);
    expect(puedeEntrarNuevo(false, "Ab3dEf6hIj9k", "otro")).toBe(true);
  });

  it("escenario 2 (bloqueada sin pase): sin pase, con pase vacío o con otro pase no entra", () => {
    const guardado = "abcDEF123_-x";
    expect(puedeEntrarNuevo(true, guardado, undefined)).toBe(false);
    expect(puedeEntrarNuevo(true, guardado, "")).toBe(false);
    expect(puedeEntrarNuevo(true, guardado, "otro")).toBe(false);
  });

  it("escenario 2: bloqueada y sin pase guardado, no entra nadie nuevo", () => {
    expect(puedeEntrarNuevo(true, null, undefined)).toBe(false);
    expect(puedeEntrarNuevo(true, null, "")).toBe(false);
    expect(puedeEntrarNuevo(true, "", "")).toBe(false);
  });

  it("escenario 3 (bloqueada con pase): con el pase correcto entra", () => {
    const p = "abcDEF123_-x";
    expect(puedeEntrarNuevo(true, p, p)).toBe(true);
  });
});

describe("paseValido", () => {
  it("escenario 3: dos textos iguales y no vacíos valen", () => {
    expect(paseValido("abcDEF123_-x", "abcDEF123_-x")).toBe(true);
  });

  it("escenario 2: vacío, null, undefined o distinto no valen", () => {
    expect(paseValido("abc", "")).toBe(false);
    expect(paseValido("", "")).toBe(false);
    expect(paseValido(null, "abc")).toBe(false);
    expect(paseValido(null, null)).toBe(false);
    expect(paseValido("abc", undefined)).toBe(false);
    expect(paseValido(undefined, undefined)).toBe(false);
    expect(paseValido("abc", "abd")).toBe(false);
  });

  it("escenario 2: distingue mayúsculas (otro pase no vale)", () => {
    expect(paseValido("abcDEF", "ABCdef")).toBe(false);
  });
});

describe("generarPase", () => {
  it("escenario 4 (cambiar pase): da 12 caracteres seguros para una URL", () => {
    for (let i = 0; i < 200; i++) {
      const p = generarPase();
      expect(p).toMatch(FORMATO_PASE);
      expect(encodeURIComponent(p)).toBe(p);
    }
  });

  it("escenario 4: no repite", () => {
    const vistos = new Set(Array.from({ length: 1000 }, () => generarPase()));
    expect(vistos.size).toBe(1000);
  });
});

describe("enlaceDeSala", () => {
  it("escenario 1: sin pase es el enlace normal /sala/CODIGO", () => {
    expect(enlaceDeSala("https://gramola.app", "KBUKBB")).toBe("https://gramola.app/sala/KBUKBB");
  });

  it("escenario 3: con pase añade ?pase=", () => {
    expect(enlaceDeSala("https://gramola.app", "KBUKBB", "Ab3dEf6hIj9k")).toBe(
      "https://gramola.app/sala/KBUKBB?pase=Ab3dEf6hIj9k",
    );
  });

  it("escenario 3: el pase va codificado y se recupera tal cual", () => {
    const pase = "a b&c=d?#/é";
    const enlace = enlaceDeSala("https://gramola.app", "KBUKBB", pase);
    const url = new URL(enlace);
    expect(url.origin).toBe("https://gramola.app");
    expect(url.pathname).toBe("/sala/KBUKBB");
    expect(url.hash).toBe("");
    expect(url.searchParams.get("pase")).toBe(pase);
    expect([...url.searchParams.keys()]).toEqual(["pase"]);
  });
});

describe("leerPase", () => {
  it("escenario 4: devuelve el pase guardado de esa sala", async () => {
    const { db } = base([
      { room_id: OTRA, pass: "otraSala1234" },
      { room_id: SALA, pass: "guardado1234" },
    ]);
    expect(await leerPase(db, SALA)).toBe("guardado1234");
  });

  it("escenario 4: sin pase guardado devuelve null", async () => {
    const { db } = base([{ room_id: OTRA, pass: "otraSala1234" }]);
    expect(await leerPase(db, SALA)).toBeNull();
  });
});

describe("obtenerPase", () => {
  it("escenario 4: reutiliza el pase guardado y no lo cambia", async () => {
    const { db, paseDe } = base([{ room_id: SALA, pass: "guardado1234" }]);
    expect(await obtenerPase(db, SALA)).toBe("guardado1234");
    expect(await obtenerPase(db, SALA)).toBe("guardado1234");
    expect(paseDe(SALA)).toBe("guardado1234");
  });

  it("escenario 4: sin pase guardado crea uno, lo guarda y después lo reutiliza", async () => {
    const { db, paseDe } = base();
    const nuevo = await obtenerPase(db, SALA);
    expect(nuevo).toMatch(FORMATO_PASE);
    expect(paseDe(SALA)).toBe(nuevo);
    expect(await leerPase(db, SALA)).toBe(nuevo);
    expect(await obtenerPase(db, SALA)).toBe(nuevo);
  });

  it("escenario 4: el pase es de cada sala; crear uno no toca el de otra", async () => {
    const { db, paseDe } = base([{ room_id: OTRA, pass: "otraSala1234" }]);
    const nuevo = await obtenerPase(db, SALA);
    expect(nuevo).not.toBe("otraSala1234");
    expect(paseDe(OTRA)).toBe("otraSala1234");
    expect(paseDe(SALA)).toBe(nuevo);
  });
});

describe("cambiarPase", () => {
  it("escenario 4 (cambiar pase): guarda uno distinto, el anterior deja de valer y el nuevo sí vale", async () => {
    const { db, paseDe } = base([{ room_id: SALA, pass: "anterior1234" }]);
    const nuevo = await cambiarPase(db, SALA);
    expect(nuevo).toMatch(FORMATO_PASE);
    expect(nuevo).not.toBe("anterior1234");
    expect(paseDe(SALA)).toBe(nuevo);
    expect(await leerPase(db, SALA)).toBe(nuevo);
    expect(puedeEntrarNuevo(true, paseDe(SALA), "anterior1234")).toBe(false);
    expect(puedeEntrarNuevo(true, paseDe(SALA), nuevo)).toBe(true);
  });

  it("escenario 4: después de cambiarlo, obtenerPase devuelve el nuevo", async () => {
    const { db } = base([{ room_id: SALA, pass: "anterior1234" }]);
    const nuevo = await cambiarPase(db, SALA);
    expect(await obtenerPase(db, SALA)).toBe(nuevo);
  });

  it("escenario 4: también funciona si la sala aún no tenía pase", async () => {
    const { db, paseDe } = base();
    const nuevo = await cambiarPase(db, SALA);
    expect(nuevo).toMatch(FORMATO_PASE);
    expect(paseDe(SALA)).toBe(nuevo);
  });

  it("escenario 4: cambiar dos veces da dos pases distintos y no toca el de otra sala", async () => {
    const { db, paseDe } = base([
      { room_id: SALA, pass: "anterior1234" },
      { room_id: OTRA, pass: "otraSala1234" },
    ]);
    const uno = await cambiarPase(db, SALA);
    const dos = await cambiarPase(db, SALA);
    expect(dos).not.toBe(uno);
    expect(paseDe(SALA)).toBe(dos);
    expect(paseDe(OTRA)).toBe("otraSala1234");
  });
});

describe("entradaBloqueada", () => {
  it("escenario 1 (abierta por defecto): una sala sin tocar está abierta", async () => {
    const { db } = base([], { [SALA]: false });
    expect(await entradaBloqueada(db, SALA)).toBe(false);
  });

  it("escenario 2: con entry_locked activo, está bloqueada", async () => {
    const { db } = base([], { [SALA]: true, [OTRA]: false });
    expect(await entradaBloqueada(db, SALA)).toBe(true);
    expect(await entradaBloqueada(db, OTRA)).toBe(false);
  });

  it("escenario 1 / no puede pasar (migración sin aplicar): si la lectura da error, devuelve false", async () => {
    expect(await entradaBloqueada(baseQueFalla("error"), SALA)).toBe(false);
  });

  it("no puede pasar (migración sin aplicar): si la lectura lanza, devuelve false y no falla", async () => {
    await expect(entradaBloqueada(baseQueFalla("lanza"), SALA)).resolves.toBe(false);
  });

  it("escenario 1: si no encuentra la sala, la trata como abierta", async () => {
    const { db } = base();
    expect(await entradaBloqueada(db, SALA)).toBe(false);
  });
});

describe("no puede pasar: bloquear o cambiar el pase no saca a nadie ni borra canciones", () => {
  it("obtenerPase y cambiarPase solo tocan room_passes", async () => {
    const { db, consultas } = base([{ room_id: SALA, pass: "anterior1234" }]);
    await obtenerPase(db, SALA);
    await cambiarPase(db, SALA);
    await leerPase(db, SALA);
    expect(consultas.length).toBeGreaterThan(0);
    expect(new Set(consultas.map((c) => c.tabla))).toEqual(new Set(["room_passes"]));
  });

  it("entradaBloqueada solo lee: no escribe ni borra nada", async () => {
    const { db, consultas } = base([], { [SALA]: true });
    await entradaBloqueada(db, SALA);
    expect(consultas.every((c) => c.operacion === "select")).toBe(true);
    expect(consultas.some((c) => c.tabla === "room_passes")).toBe(false);
  });
});

describe("no puede pasar: que el pase se pueda leer desde el navegador", () => {
  const ruta = fileURLToPath(new URL("../../supabase/migrations/0008_bloquear_entrada.sql", import.meta.url));
  const sql = () => (existsSync(ruta) ? readFileSync(ruta, "utf8").toLowerCase() : "");

  it("existe la migración 0008_bloquear_entrada.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("añade rooms.entry_locked boolean not null default false (abierta por defecto)", () => {
    expect(sql()).toMatch(/alter table\s+(public\.)?rooms\s+add column\s+(if not exists\s+)?entry_locked\s+boolean\s+not null\s+default\s+false/);
  });

  it("crea room_passes con RLS activado y sin ninguna política", () => {
    const texto = sql();
    expect(texto).toMatch(/create table\s+(if not exists\s+)?(public\.)?room_passes/);
    expect(texto).toMatch(/alter table\s+(public\.)?room_passes\s+enable row level security/);
    expect(texto).not.toMatch(/create policy[^;]*on\s+(public\.)?room_passes/);
    expect(texto).not.toMatch(/grant[^;]*on[^;]*room_passes/);
  });

  it("el pase no va en rooms, que lee cualquiera", () => {
    expect(sql()).not.toMatch(/alter table\s+(public\.)?rooms\s+add column\s+(if not exists\s+)?pass/);
  });
});
