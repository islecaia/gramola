import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";

/**
 * Encargo `gdd/encargos/pase-un-uso.md` (FR-039): con la entrada bloqueada, cada pase deja entrar a
 * una sola persona.
 *
 * Interfaz que fija el encargo (`src/lib/pases.ts`):
 * - MENSAJE_PASE_USADO
 * - crearPase(db, salaId) → string | null
 * - estadoPase(db, salaId, pase) → "libre" | "usado" | "no-vale" | "error"
 * - gastarPase(db, salaId, pase, ahora) → boolean        (aquí `ahora` es Date.now(), como en expulsion.ts)
 * - devolverPase(db, salaId, pase)
 * - apuntarQuienEntro(db, pase, participanteId)
 * - anularPases(db, salaId)
 *
 * Supuestos sobre la base (los da el encargo):
 * - Tabla `room_invites` con `pass`, `room_id`, `created_at`, `used_at`, `used_by`. Un pase sin usar tiene
 *   `used_at` vacío.
 *
 * El falso simula `room_invites` en memoria: select, insert, update y delete aplican de verdad sus filtros
 * `eq` e `is`, así que una actualización filtrada por `used_at is null` solo toca filas sin usar. Se
 * comprueba el estado final de la tabla, no el orden de las llamadas.
 *
 * Se importa `./pases` dentro de cada test para que, mientras no exista, cada test falle por eso y los de
 * la migración se ejecuten igualmente.
 */
const pases = () => import("./pases");

const SALA = "id-sala";
const OTRA = "id-otra";
const ANA = "id-ana";
const FORMATO_PASE = /^[A-Za-z0-9_-]{12}$/;

interface FilaInvite {
  pass: string;
  room_id: string;
  created_at?: string | null;
  used_at: string | number | null;
  used_by: string | null;
}

const libre = (pass: string, room_id = SALA): FilaInvite => ({ pass, room_id, used_at: null, used_by: null });
const usado = (pass: string, room_id = SALA, used_by: string | null = ANA): FilaInvite => ({
  pass,
  room_id,
  used_at: "2026-12-26T10:00:00.000Z",
  used_by,
});

const vacio = (v: unknown) => v === null || v === undefined;

/** Si la fila cumple todos los filtros `eq` e `is` de la consulta. */
function cumple(fila: FilaInvite, filtros: Consulta["filtros"]): boolean {
  return filtros.every(([col, op, v]) => {
    const valor = (fila as unknown as Record<string, unknown>)[col];
    if (op === "eq") return valor === v;
    if (op === "is") return v === null ? vacio(valor) : valor === v;
    if (op === "not.is") return v === null ? !vacio(valor) : valor !== v;
    if (op === "in") return Array.isArray(v) && v.includes(valor);
    return true;
  });
}

/** Base falsa con `room_invites` en memoria. */
function base(inicial: FilaInvite[] = []) {
  const filas: FilaInvite[] = inicial.map((f) => ({ ...f }));
  // maybeSingle/single piden un objeto; el resto de lecturas, una lista. El falso llama a `responder`
  // en el mismo instante en que se pide el resultado, así que basta con una marca.
  let uno = false;
  const salida = (lista: FilaInvite[]) => {
    const copia = lista.map((f) => ({ ...f }));
    const pedirUno = uno;
    uno = false;
    return pedirUno ? (copia[0] ?? null) : copia;
  };
  const { db, consultas } = supabaseFalso((c) => {
    if (c.tabla !== "room_invites") {
      uno = false;
      return null;
    }
    if (c.operacion === "select") return salida(filas.filter((f) => cumple(f, c.filtros)));
    if (c.operacion === "insert") {
      const nuevas = (Array.isArray(c.cambios) ? c.cambios : [c.cambios]) as Partial<FilaInvite>[];
      const metidas: FilaInvite[] = [];
      for (const n of nuevas) {
        if (!n.pass || filas.some((f) => f.pass === n.pass)) return salida([]); // clave primaria
        const fila: FilaInvite = { used_at: null, used_by: null, ...n } as FilaInvite;
        filas.push(fila);
        metidas.push(fila);
      }
      return salida(metidas);
    }
    if (c.operacion === "update") {
      const tocadas = filas.filter((f) => cumple(f, c.filtros));
      for (const f of tocadas) Object.assign(f, c.cambios as Partial<FilaInvite>);
      return salida(tocadas);
    }
    if (c.operacion === "delete") {
      const borradas = filas.filter((f) => cumple(f, c.filtros));
      for (const f of borradas) filas.splice(filas.indexOf(f), 1);
      return salida(borradas);
    }
    uno = false;
    return null;
  });
  const desde = db.from.bind(db);
  (db as unknown as { from: (t: string) => unknown }).from = (tabla: string) => {
    const q = desde(tabla) as unknown as Record<string, (...a: unknown[]) => unknown>;
    const ms = q.maybeSingle;
    const s = q.single;
    q.maybeSingle = () => ((uno = true), ms());
    q.single = () => ((uno = true), s());
    return q;
  };
  const fila = (pass: string) => filas.find((f) => f.pass === pass);
  return { db, consultas, filas, fila };
}

/** Base cuya consulta falla, como si la migración 0009 no estuviera aplicada. */
function baseQueFalla(modo: "error" | "lanza"): SupabaseClient {
  const fin = () =>
    modo === "lanza"
      ? Promise.reject(new Error('relation "public.room_invites" does not exist'))
      : Promise.resolve({ data: null, error: { code: "42P01", message: 'relation "public.room_invites" does not exist' } });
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

describe("MENSAJE_PASE_USADO", () => {
  it("escenario 1 (un pase, una persona): es el aviso acordado en el encargo", async () => {
    const { MENSAJE_PASE_USADO } = await pases();
    expect(MENSAJE_PASE_USADO).toBe("Este pase ya se ha usado. Pide otro al anfitrión.");
  });
});

describe("escenario 1: un pase, una persona", () => {
  it("gastarPase da true la primera vez y false la segunda; después estadoPase da «usado»", async () => {
    const { gastarPase, estadoPase } = await pases();
    const { db, fila } = base([libre("paseAna12345")]);
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("libre");
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(true);
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(false);
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("usado");
    expect(fila("paseAna12345")?.used_at).not.toBeNull();
  });

  it("gastar un pase no toca los demás pases de la sala", async () => {
    const { gastarPase, estadoPase } = await pases();
    const { db } = base([libre("paseAna12345"), libre("paseLuis1234")]);
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(true);
    expect(await estadoPase(db, SALA, "paseLuis1234")).toBe("libre");
  });

  it("un pase que ya estaba usado no se puede gastar otra vez", async () => {
    const { gastarPase, estadoPase } = await pases();
    const { db, fila } = base([usado("paseAna12345")]);
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(false);
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("usado");
    expect(fila("paseAna12345")?.used_by).toBe(ANA);
  });
});

describe("escenario 2: quien entró sigue dentro", () => {
  it("apuntarQuienEntro rellena used_by del pase gastado y no toca otros", async () => {
    const { gastarPase, apuntarQuienEntro, estadoPase } = await pases();
    const { db, fila } = base([libre("paseAna12345"), libre("paseLuis1234")]);
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(true);
    await apuntarQuienEntro(db, "paseAna12345", ANA);
    expect(fila("paseAna12345")?.used_by).toBe(ANA);
    expect(fila("paseLuis1234")?.used_by).toBeNull();
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("usado");
  });

  it("el registro de Ana no cambia si alguien vuelve a intentar gastar su pase", async () => {
    const { gastarPase } = await pases();
    const { db, fila } = base([usado("paseAna12345")]);
    const antes = { ...fila("paseAna12345") };
    await gastarPase(db, SALA, "paseAna12345", Date.now() + 60_000);
    expect(fila("paseAna12345")).toEqual(antes);
  });
});

describe("escenario 3: un pase nuevo en cada «Invitar»", () => {
  it("dos crearPase dan dos pases distintos y los dos están «libre»", async () => {
    const { crearPase, estadoPase } = await pases();
    const { db } = base();
    const uno = await crearPase(db, SALA);
    const dos = await crearPase(db, SALA);
    expect(uno).toMatch(FORMATO_PASE);
    expect(dos).toMatch(FORMATO_PASE);
    expect(dos).not.toBe(uno);
    expect(await estadoPase(db, SALA, uno as string)).toBe("libre");
    expect(await estadoPase(db, SALA, dos as string)).toBe("libre");
  });

  it("crearPase guarda el pase en room_invites, de esa sala y sin usar", async () => {
    const { crearPase } = await pases();
    const { db, fila } = base();
    const nuevo = (await crearPase(db, SALA)) as string;
    expect(fila(nuevo)).toMatchObject({ pass: nuevo, room_id: SALA });
    expect(vacio(fila(nuevo)?.used_at)).toBe(true);
    expect(vacio(fila(nuevo)?.used_by)).toBe(true);
  });

  it("crear un pase nuevo no invalida los anteriores sin usar", async () => {
    const { crearPase, estadoPase, gastarPase } = await pases();
    const { db } = base([libre("anterior1234")]);
    await crearPase(db, SALA);
    expect(await estadoPase(db, SALA, "anterior1234")).toBe("libre");
    expect(await gastarPase(db, SALA, "anterior1234", Date.now())).toBe(true);
  });

  it("muchos crearPase no repiten pase", async () => {
    const { crearPase } = await pases();
    const { db } = base();
    const vistos = new Set<string | null>();
    for (let i = 0; i < 200; i++) vistos.add(await crearPase(db, SALA));
    expect(vistos.has(null)).toBe(false);
    expect(vistos.size).toBe(200);
  });
});

describe("escenario 4: nombre cogido, el pase no se gasta", () => {
  it("devolverPase deja «libre» un pase gastado si nadie llegó a entrar (used_by vacío)", async () => {
    const { gastarPase, devolverPase, estadoPase } = await pases();
    const { db } = base([libre("paseAna12345")]);
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(true);
    await devolverPase(db, SALA, "paseAna12345");
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("libre");
  });

  it("después de devolverlo, el pase se puede gastar otra vez", async () => {
    const { gastarPase, devolverPase } = await pases();
    const { db } = base([libre("paseAna12345")]);
    await gastarPase(db, SALA, "paseAna12345", Date.now());
    await devolverPase(db, SALA, "paseAna12345");
    expect(await gastarPase(db, SALA, "paseAna12345", Date.now())).toBe(true);
  });

  it("devolverPase no toca un pase con used_by (alguien entró con él)", async () => {
    const { devolverPase, estadoPase } = await pases();
    const { db, fila } = base([usado("paseAna12345")]);
    const antes = { ...fila("paseAna12345") };
    await devolverPase(db, SALA, "paseAna12345");
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("usado");
    expect(fila("paseAna12345")).toEqual(antes);
  });

  it("devolverPase con otra sala no devuelve el pase", async () => {
    const { devolverPase, estadoPase } = await pases();
    const { db } = base([usado("paseAna12345", SALA, null)]);
    await devolverPase(db, OTRA, "paseAna12345");
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("usado");
  });
});

describe("escenario 5: sin carreras ni otras salas", () => {
  it("dos gastarPase a la vez dan un solo true", async () => {
    const { gastarPase, estadoPase } = await pases();
    const { db } = base([libre("paseAna12345")]);
    const resultados = await Promise.all([
      gastarPase(db, SALA, "paseAna12345", Date.now()),
      gastarPase(db, SALA, "paseAna12345", Date.now()),
    ]);
    expect(resultados.filter(Boolean)).toHaveLength(1);
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("usado");
  });

  it("cinco gastarPase a la vez también dan un solo true", async () => {
    const { gastarPase } = await pases();
    const { db } = base([libre("paseAna12345")]);
    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => gastarPase(db, SALA, "paseAna12345", Date.now())),
    );
    expect(resultados.filter(Boolean)).toHaveLength(1);
  });

  it("estadoPase con otra sala da «no-vale»", async () => {
    const { estadoPase } = await pases();
    const { db } = base([libre("paseAna12345", SALA), usado("paseLuis1234", SALA)]);
    expect(await estadoPase(db, OTRA, "paseAna12345")).toBe("no-vale");
    expect(await estadoPase(db, OTRA, "paseLuis1234")).toBe("no-vale");
  });

  it("gastarPase con otra sala da false y el pase sigue «libre» en la suya", async () => {
    const { gastarPase, estadoPase } = await pases();
    const { db } = base([libre("paseAna12345", SALA)]);
    expect(await gastarPase(db, OTRA, "paseAna12345", Date.now())).toBe(false);
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("libre");
  });

  it("estadoPase da «no-vale» si el pase no existe o el texto está vacío", async () => {
    const { estadoPase } = await pases();
    const { db } = base([libre("paseAna12345")]);
    expect(await estadoPase(db, SALA, "noExiste1234")).toBe("no-vale");
    expect(await estadoPase(db, SALA, "")).toBe("no-vale");
    expect(await estadoPase(db, SALA, undefined as unknown as string)).toBe("no-vale");
    expect(await estadoPase(db, SALA, "PASEANA12345")).toBe("no-vale");
  });

  it("gastarPase con un texto vacío o inexistente da false y no gasta nada", async () => {
    const { gastarPase, estadoPase } = await pases();
    const { db } = base([libre("paseAna12345")]);
    expect(await gastarPase(db, SALA, "", Date.now())).toBe(false);
    expect(await gastarPase(db, SALA, "noExiste1234", Date.now())).toBe(false);
    expect(await estadoPase(db, SALA, "paseAna12345")).toBe("libre");
  });

  it("anularPases borra solo los pases sin usar de esa sala", async () => {
    const { anularPases } = await pases();
    const { db, filas } = base([
      libre("libreSala123"),
      usado("usadoSala123"),
      libre("libreOtra123", OTRA),
      usado("usadoOtra123", OTRA),
    ]);
    await anularPases(db, SALA);
    expect(filas.map((f) => f.pass).sort()).toEqual(["libreOtra123", "usadoOtra123", "usadoSala123"]);
  });

  it("al desbloquear o volver a bloquear (anularPases), un pase sin usar deja de valer", async () => {
    const { anularPases, estadoPase, gastarPase } = await pases();
    const { db } = base([libre("libreSala123")]);
    await anularPases(db, SALA);
    expect(await estadoPase(db, SALA, "libreSala123")).toBe("no-vale");
    expect(await gastarPase(db, SALA, "libreSala123", Date.now())).toBe(false);
  });

  it("después de anularPases, un pase nuevo sí vale", async () => {
    const { anularPases, crearPase, estadoPase } = await pases();
    const { db } = base([libre("libreSala123")]);
    await anularPases(db, SALA);
    const nuevo = (await crearPase(db, SALA)) as string;
    expect(await estadoPase(db, SALA, nuevo)).toBe("libre");
  });
});

describe("no puede pasar: que se borren los pases ya usados", () => {
  it("anularPases deja los usados con quién entró con cada uno", async () => {
    const { anularPases, estadoPase } = await pases();
    const { db, fila } = base([usado("usadoSala123", SALA, ANA), libre("libreSala123")]);
    await anularPases(db, SALA);
    expect(fila("usadoSala123")).toMatchObject({ room_id: SALA, used_by: ANA });
    expect(await estadoPase(db, SALA, "usadoSala123")).toBe("usado");
  });
});

describe("no puede pasar: que la app falle sin la migración (falla cerrado)", () => {
  it("estadoPase da «error» si la lectura da error", async () => {
    const { estadoPase } = await pases();
    expect(await estadoPase(baseQueFalla("error"), SALA, "paseAna12345")).toBe("error");
  });

  it("estadoPase no da «libre» si la lectura lanza", async () => {
    const { estadoPase } = await pases();
    const r = await estadoPase(baseQueFalla("lanza"), SALA, "paseAna12345").catch(() => "error");
    expect(r).toBe("error");
  });

  it("gastarPase no da true si la tabla no existe", async () => {
    const { gastarPase } = await pases();
    expect(await gastarPase(baseQueFalla("error"), SALA, "paseAna12345", Date.now())).toBe(false);
    expect(await gastarPase(baseQueFalla("lanza"), SALA, "paseAna12345", Date.now()).catch(() => false)).toBe(false);
  });

  it("crearPase da null si no se pudo guardar («Invitar» avisa)", async () => {
    const { crearPase } = await pases();
    expect(await crearPase(baseQueFalla("error"), SALA)).toBeNull();
    expect(await crearPase(baseQueFalla("lanza"), SALA).catch(() => null)).toBeNull();
  });
});

describe("no puede pasar: que cambie algo para quien ya está dentro", () => {
  it("las funciones de pases solo tocan room_invites (ni participants, ni rooms, ni room_passes)", async () => {
    const p = await pases();
    const { db, consultas } = base([libre("paseAna12345"), libre("paseLuis1234")]);
    await p.crearPase(db, SALA);
    await p.estadoPase(db, SALA, "paseAna12345");
    await p.gastarPase(db, SALA, "paseAna12345", Date.now());
    await p.apuntarQuienEntro(db, "paseAna12345", ANA);
    await p.gastarPase(db, SALA, "paseLuis1234", Date.now());
    await p.devolverPase(db, SALA, "paseLuis1234");
    await p.anularPases(db, SALA);
    expect(consultas.length).toBeGreaterThan(0);
    expect(new Set(consultas.map((c) => c.tabla))).toEqual(new Set(["room_invites"]));
  });

  it("estadoPase solo lee: no escribe ni borra", async () => {
    const { estadoPase } = await pases();
    const { db, consultas } = base([libre("paseAna12345")]);
    await estadoPase(db, SALA, "paseAna12345");
    expect(consultas.every((c) => c.operacion === "select")).toBe(true);
  });
});

describe("no puede pasar: que el pase se pueda leer desde el navegador (migración 0009)", () => {
  const ruta = fileURLToPath(new URL("../../supabase/migrations/0009_pase_un_uso.sql", import.meta.url));
  // Sin comentarios: el «Cómo deshacerlo» puede nombrar tablas sin ejecutar nada.
  const sql = () =>
    existsSync(ruta)
      ? readFileSync(ruta, "utf8")
          .toLowerCase()
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/--[^\n]*/g, "")
      : "";
  const crear = () => sql().match(/create table\s+(if not exists\s+)?(public\.)?room_invites\b[^;]*;/)?.[0] ?? "";

  it("existe la migración 0009_pase_un_uso.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("crea room_invites con pass, room_id, created_at, used_at y used_by", () => {
    const tabla = crear();
    expect(tabla).not.toBe("");
    expect(tabla).toMatch(/\bpass\s+text\b[^,]*primary key/);
    expect(tabla).toMatch(/\broom_id\s+uuid\b[^,]*references\s+(public\.)?rooms\b[^,]*on delete cascade/);
    expect(tabla).toMatch(/\bcreated_at\s+timestamp/);
    expect(tabla).toMatch(/\bused_at\s+timestamp/);
    expect(tabla).toMatch(/\bused_by\s+uuid\b[^,]*references\s+(public\.)?participants\b/);
  });

  it("used_at y used_by pueden ir vacíos (un pase nuevo está sin usar)", () => {
    const tabla = crear();
    expect(tabla).not.toBe("");
    expect(tabla).not.toMatch(/\bused_at\s+[^,]*not null/);
    expect(tabla).not.toMatch(/\bused_by\s+[^,]*not null/);
  });

  it("room_invites tiene RLS activado", () => {
    expect(sql()).toMatch(/alter table\s+(public\.)?room_invites\s+enable row level security/);
  });

  it("room_invites no tiene ninguna política ni grant que la nombre", () => {
    const texto = sql();
    expect(texto).not.toBe("");
    expect(texto).not.toMatch(/create policy[^;]*\bon\s+(public\.)?room_invites\b/);
    expect(texto).not.toMatch(/\bgrant\b[^;]*room_invites/);
    expect(texto).not.toMatch(/\bgrant\b[^;]*\ball tables\b/);
  });

  it("no puede pasar (cómo se deshace): no borra ni vacía room_passes, para que la versión anterior siga funcionando", () => {
    const texto = sql();
    expect(texto).not.toBe("");
    expect(texto).not.toMatch(/drop table[^;]*room_passes/);
    expect(texto).not.toMatch(/delete from[^;]*room_passes/);
    expect(texto).not.toMatch(/truncate[^;]*room_passes/);
    expect(texto).not.toMatch(/alter table[^;]*room_passes[^;]*rename/);
  });

  it("no puede pasar (constitución 4): no borra ni altera salas ni participantes", () => {
    const texto = sql();
    expect(texto).not.toBe("");
    expect(texto).not.toMatch(/drop table[^;]*\b(rooms|participants|participant_tokens|queue_items)\b/);
    expect(texto).not.toMatch(/delete from[^;]*\b(rooms|participants)\b/);
    expect(texto).not.toMatch(/truncate/);
  });
});
