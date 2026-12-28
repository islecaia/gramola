import { describe, expect, it } from "vitest";
import { normalizarNombre } from "./estilos";
import { textoQuienLaPuso } from "./nombres-ocultos";
import { puede, type Accion } from "./permisos";

/**
 * Encargo `gdd/encargos/aleatorias.md` (FR-047). Lógica pura en `src/lib/aleatorias.ts`:
 * N_ALEATORIAS, MAX_SEMILLAS, artistasDeSala, elegirSemillas, elegirAleatorias,
 * MENSAJE_SALA_VACIA y MENSAJE_SIN_CANDIDATAS.
 * Se carga dentro de cada test para que, mientras no exista, fallen solo estos.
 */
const aleatorias = async () => {
  const m = await import("./aleatorias");
  return m;
};

type Cand = { youtubeId: string; titulo: string; canal: string; duracionS: number | null };

/** Azar determinista: repite una secuencia fija de números en [0, 1). */
const secuencia = (valores: number[]) => {
  let i = 0;
  return () => valores[i++ % valores.length];
};
const AZARES: [string, () => () => number][] = [
  ["siempre 0", () => () => 0],
  ["siempre 0,999", () => () => 0.999],
  ["secuencia mezclada", () => secuencia([0.42, 0.07, 0.93, 0.5, 0.21, 0.78, 0.33, 0.66])],
];

const cand = (id: string, titulo: string, canal: string, duracionS: number | null = 200): Cand => ({
  youtubeId: id.padEnd(11, "x"),
  titulo,
  canal,
  duracionS,
});

const ctxBase = {
  artistas: ["Rosalía", "Bad Bunny"],
  yaEnSala: new Set<string>(),
  bloqueados: new Set<string>(),
  maxMin: 10 as number | null,
};

const ids = (xs: readonly Cand[]) => xs.map((x) => x.youtubeId);

describe("constantes del encargo", () => {
  it("N_ALEATORIAS es 5 y MAX_SEMILLAS es 2 (como mucho 2 búsquedas de YouTube por pulsación)", async () => {
    const { N_ALEATORIAS, MAX_SEMILLAS } = await aleatorias();
    expect(N_ALEATORIAS).toBe(5);
    expect(MAX_SEMILLAS).toBe(2);
  });
});

describe("Escenario 1: se añaden 5 parecidas — artistasDeSala", () => {
  it("devuelve el artista de cada canción, sin repetidos (sin mayúsculas ni acentos) y en el orden recibido", async () => {
    const { artistasDeSala } = await aleatorias();
    const r = artistasDeSala([
      { titulo: "Rosalía - Despechá (Official Video)", canal: "RosaliaVEVO" },
      { titulo: "Tití Me Preguntó (Video Oficial)", canal: "Bad Bunny - Topic" },
      { titulo: "ROSALIA – Saoko", canal: "Otro canal" },
      { titulo: "Bad Bunny - Monaco", canal: "Bad Bunny" },
    ]);
    expect(r).toHaveLength(2);
    expect(r.map(normalizarNombre)).toEqual(["rosalia", "bad bunny"]);
  });

  it("sin artistas vacíos", async () => {
    const { artistasDeSala } = await aleatorias();
    const r = artistasDeSala([
      { titulo: "Canción sin guion", canal: "" },
      { titulo: "Queen – Bohemian Rhapsody", canal: "Queen Official" },
    ]);
    expect(r).toEqual(["Queen"]);
  });
});

describe("Escenario 1: se añaden 5 parecidas — elegirSemillas", () => {
  for (const [nombre, azar] of AZARES)
    it(`como mucho 2, distintas y dentro de la lista (azar ${nombre})`, async () => {
      const { elegirSemillas } = await aleatorias();
      const lista = ["Rosalía", "Bad Bunny", "Queen", "Shakira"];
      const r = elegirSemillas(lista, azar());
      expect(r).toHaveLength(2);
      expect(new Set(r).size).toBe(r.length);
      for (const a of r) expect(lista).toContain(a);
    });

  it("con un solo artista devuelve ese; con ninguno, nada", async () => {
    const { elegirSemillas } = await aleatorias();
    expect(elegirSemillas(["Rosalía"], () => 0.5)).toEqual(["Rosalía"]);
    expect(elegirSemillas([], () => 0.5)).toEqual([]);
  });

  it("con dos artistas devuelve los dos", async () => {
    const { elegirSemillas } = await aleatorias();
    expect([...elegirSemillas(["Rosalía", "Bad Bunny"], () => 0)].sort()).toEqual(["Bad Bunny", "Rosalía"]);
  });

  it("no modifica la lista recibida", async () => {
    const { elegirSemillas } = await aleatorias();
    const lista = ["Rosalía", "Bad Bunny", "Queen"];
    elegirSemillas(lista, secuencia([0.9, 0.1]));
    expect(lista).toEqual(["Rosalía", "Bad Bunny", "Queen"]);
  });
});

describe("Escenario 1: se añaden 5 parecidas — elegirAleatorias", () => {
  const muchas: Cand[] = [
    cand("r1", "Rosalía - Despechá", "RosaliaVEVO"),
    cand("r2", "ROSALIA – Saoko (Official Video)", "Rosalía"),
    cand("r3", "La Fama", "Rosalía - Topic"),
    cand("r4", "Rosalía - Bizcochito", "Canal"),
    cand("b1", "Bad Bunny - Monaco", "Bad Bunny"),
    cand("b2", "Tití Me Preguntó", "Bad Bunny - Topic"),
    cand("b3", "BAD BUNNY - DtMF", "Canal"),
    cand("b4", "Bad Bunny - Neverita", "Canal"),
  ];

  for (const [nombre, azar] of AZARES)
    it(`como mucho 5, sin repetir y sacadas de los candidatos (azar ${nombre})`, async () => {
      const { elegirAleatorias } = await aleatorias();
      const r = elegirAleatorias(muchas, ctxBase, azar());
      expect(r).toHaveLength(5);
      expect(new Set(ids(r)).size).toBe(5);
      for (const x of r) expect(muchas).toContainEqual(x);
    });

  it("solo de los artistas de la sala: el título o el canal contienen el artista, sin mayúsculas ni acentos", async () => {
    const { elegirAleatorias } = await aleatorias();
    const candidatos = [
      cand("ok1", "ROSALIA - Saoko", "Canal"), // título, sin acento y en mayúsculas
      cand("ok2", "La Fama", "Rosalía - Topic"), // canal
      cand("ok3", "Monaco", "bad bunny"), // canal en minúsculas
      cand("no1", "Shakira - Hips Don't Lie", "Shakira"),
      cand("no2", "Entrevista en la radio", "Cadena Música"),
    ];
    const r = elegirAleatorias(candidatos, ctxBase, () => 0.3);
    expect([...ids(r)].sort()).toEqual(ids(candidatos.slice(0, 3)).sort());
  });

  it("sin artistas no sale ninguna", async () => {
    const { elegirAleatorias } = await aleatorias();
    expect(elegirAleatorias(muchas, { ...ctxBase, artistas: [] }, () => 0.3)).toEqual([]);
  });

  it("si hay menos de 5 válidas, devuelve todas las válidas", async () => {
    const { elegirAleatorias } = await aleatorias();
    const r = elegirAleatorias(muchas.slice(0, 3), ctxBase, () => 0.6);
    expect([...ids(r)].sort()).toEqual(ids(muchas.slice(0, 3)).sort());
  });

  it("el resultado depende del azar (no siempre las mismas en el mismo orden)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const a = elegirAleatorias(muchas, ctxBase, () => 0);
    const b = elegirAleatorias(muchas, ctxBase, () => 0.999);
    expect(ids(a)).not.toEqual(ids(b));
  });

  it("no modifica los candidatos recibidos", async () => {
    const { elegirAleatorias } = await aleatorias();
    const copia = structuredClone(muchas);
    elegirAleatorias(muchas, ctxBase, secuencia([0.8, 0.2, 0.5]));
    expect(muchas).toEqual(copia);
  });
});

describe("Escenario 2: respetan las reglas — cada filtro de elegirAleatorias", () => {
  const valida = cand("valida", "Rosalía - Despechá", "Canal", 200);

  it("nada que ya esté en la cola o sonando (yaEnSala)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const enSala = cand("ensala", "Rosalía - Saoko", "Canal");
    const r = elegirAleatorias([enSala, valida], { ...ctxBase, yaEnSala: new Set([enSala.youtubeId]) }, () => 0.5);
    expect(ids(r)).toEqual([valida.youtubeId]);
  });

  it("nada bloqueado tras sonar (bloqueados)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const bloq = cand("bloq", "Rosalía - Saoko", "Canal");
    const r = elegirAleatorias([bloq, valida], { ...ctxBase, bloqueados: new Set([bloq.youtubeId]) }, () => 0.5);
    expect(ids(r)).toEqual([valida.youtubeId]);
  });

  it("nada más largo que la duración máxima (justo el máximo sí vale)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const larga = cand("larga", "Rosalía - Larga", "Canal", 301);
    const justa = cand("justa", "Rosalía - Justa", "Canal", 300);
    const r = elegirAleatorias([larga, justa], { ...ctxBase, maxMin: 5 }, () => 0.5);
    expect(ids(r)).toEqual([justa.youtubeId]);
  });

  it("sin duración máxima (maxMin null) entra una larga", async () => {
    const { elegirAleatorias } = await aleatorias();
    const larga = cand("larga", "Rosalía - Larga", "Canal", 3600);
    expect(ids(elegirAleatorias([larga], { ...ctxBase, maxMin: null }, () => 0.5))).toEqual([larga.youtubeId]);
  });

  it("nada de menos de 1 minuto (60 s justos sí vale)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const corta = cand("corta", "Rosalía - Corta", "Canal", 59);
    const minuto = cand("minuto", "Rosalía - Minuto", "Canal", 60);
    const r = elegirAleatorias([corta, minuto], ctxBase, () => 0.5);
    expect(ids(r)).toEqual([minuto.youtubeId]);
  });

  it("nada de duración desconocida (null) ni directos (0)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const desconocida = cand("descon", "Rosalía - Desconocida", "Canal", null);
    const directo = cand("directo", "Rosalía - Directo", "Canal", 0);
    const r = elegirAleatorias([desconocida, directo, valida], ctxBase, () => 0.5);
    expect(ids(r)).toEqual([valida.youtubeId]);
  });

  it("no repite youtubeId aunque venga repetido en los candidatos (p. ej. de las dos búsquedas)", async () => {
    const { elegirAleatorias } = await aleatorias();
    const repetida = { ...valida, titulo: "Rosalía - Despechá (Bad Bunny remix)" };
    const r = elegirAleatorias([valida, repetida, valida], ctxBase, () => 0.5);
    expect(r).toHaveLength(1);
    expect(r[0].youtubeId).toBe(valida.youtubeId);
  });
});

describe("Escenario 3: solo anfitrión y administradores", () => {
  it("puede(rol, «anadirAleatorias») es true para host y admin, y false para guest", () => {
    const accion = "anadirAleatorias" as Accion;
    expect(puede("host", accion)).toBe(true);
    expect(puede("admin", accion)).toBe(true);
    expect(puede("guest", accion)).toBe(false);
  });
});

describe("Escenario 4: sala vacía", () => {
  it("artistasDeSala([]) es []", async () => {
    const { artistasDeSala } = await aleatorias();
    expect(artistasDeSala([])).toEqual([]);
  });

  it("MENSAJE_SALA_VACIA y MENSAJE_SIN_CANDIDATAS con los textos del encargo", async () => {
    const { MENSAJE_SALA_VACIA, MENSAJE_SIN_CANDIDATAS } = await aleatorias();
    expect(MENSAJE_SALA_VACIA).toBe("Añade alguna canción primero: las aleatorias se eligen a partir de lo que suena en la sala.");
    expect(MENSAJE_SIN_CANDIDATAS).toBe("No he encontrado canciones nuevas parecidas. Prueba otra vez en un rato.");
  });
});

/**
 * `textoAutor(anadidaPor, alias, ctx)` en `nombres-ocultos.ts`: «Gramola» si anadidaPor es null;
 * si no, lo mismo que `textoQuienLaPuso` (que no cambia). Se busca dentro de cada test para que,
 * mientras no exista, fallen solo estos.
 */
type CtxNombres = { yoId: string | null; veNombres: boolean };
const autor = async () => {
  const m = (await import("./nombres-ocultos")) as unknown as {
    textoAutor?: (anadidaPor: string | null, alias: string | null, ctx: CtxNombres) => string | null;
  };
  expect(typeof m.textoAutor, "nombres-ocultos.ts exporta textoAutor").toBe("function");
  return m.textoAutor!;
};

describe("Escenario 5: «Gramola»", () => {
  for (const veNombres of [true, false])
    it(`textoAutor(null, null, …) es «Gramola» con nombres ${veNombres ? "visibles" : "ocultos"}`, async () => {
      const textoAutor = await autor();
      expect(textoAutor(null, null, { yoId: "yo", veNombres })).toBe("Gramola");
      expect(textoAutor(null, null, { yoId: null, veNombres })).toBe("Gramola");
    });

  it("con autor, textoAutor da lo mismo que textoQuienLaPuso (no cambia cómo se ven las canciones de las personas)", async () => {
    const textoAutor = await autor();
    const casos: [string, string | null, CtxNombres, string | null][] = [
      ["otro", "Ana", { yoId: "yo", veNombres: true }, "Ana"],
      ["otro", null, { yoId: "yo", veNombres: true }, "Alguien"],
      ["otro", "Ana", { yoId: "yo", veNombres: false }, null],
      ["yo", "Laura", { yoId: "yo", veNombres: false }, "Tú"],
      ["yo", "Laura", { yoId: "yo", veNombres: true }, "Tú"],
      ["otro", "Ana", { yoId: null, veNombres: false }, null],
      ["otro", "Ana", { yoId: null, veNombres: true }, "Ana"],
    ];
    for (const [anadidaPor, alias, ctx, esperado] of casos) {
      expect(textoQuienLaPuso(anadidaPor, alias, ctx)).toBe(esperado);
      expect(textoAutor(anadidaPor, alias, ctx)).toBe(esperado);
    }
  });

  it("textoQuienLaPuso no cambia: una canción sin autor sigue dando lo de antes", () => {
    expect(textoQuienLaPuso(null, null, { yoId: null, veNombres: false })).toBeNull();
    expect(textoQuienLaPuso(null, "Ana", { yoId: null, veNombres: true })).toBe("Ana");
  });
});
