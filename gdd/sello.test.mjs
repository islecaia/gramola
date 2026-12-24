// Examen de la puerta «sello»: tiene que rechazar entregas malas por su motivo y dejar pasar las buenas.
// npm run test:puertas
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { colorDelCambio, revisar } from "./reglas-sello.mjs";

const ENCARGO = `# Filtro
## Objetivo
Encontrar antes una canción.
## Qué debe ser cierto
- Dado un texto, solo se ven las que lo contienen.
## Qué no puede pasar
- Que se pierda la cola.
## Cómo sabremos si funcionó
Se usa en la próxima fiesta.
`;

let cwd;
const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
const escribir = (ruta, texto) => {
  mkdirSync(dirname(join(cwd, ruta)), { recursive: true });
  writeFileSync(join(cwd, ruta), texto);
};
const commit = (ficheros) => {
  for (const [ruta, texto] of Object.entries(ficheros)) {
    if (texto === null) rmSync(join(cwd, ruta));
    else escribir(ruta, texto);
  }
  git("add", "-A");
  git("commit", "-qm", "x");
};
const sellar = (ficheros) => {
  git("checkout", "-qb", "comprobacion/filtro");
  commit(ficheros);
  git("update-ref", "refs/remotes/origin/comprobacion/filtro", "HEAD");
};
const construir = (ficheros) => {
  git("checkout", "-qb", "claude/filtro");
  commit(ficheros);
};
const juzgar = (opciones) => revisar({ base: "main", head: "claude/filtro", rama: "claude/filtro", cwd, ...opciones });
const rechaza = (resultado, motivo) => {
  assert.equal(resultado.errores.length, 1, resultado.errores.join("\n"));
  assert.match(resultado.errores[0], motivo);
};

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "sello-"));
  git("init", "-qb", "main");
  git("config", "user.name", "t");
  git("config", "user.email", "t@example.com");
  git("config", "commit.gpgsign", "false");
  commit({ "src/lib/cola.ts": "1", "src/lib/cola.test.ts": "1", "docs/plan.md": "1", "src/lib/permisos.ts": "1" });
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

test("el color es el más alto de lo que se toca, y lo desconocido es amarillo", () => {
  assert.equal(colorDelCambio(["docs/plan.md"]), "verde");
  assert.equal(colorDelCambio(["docs/plan.md", "docs/spec.md"]), "amarillo");
  assert.equal(colorDelCambio(["algo/nuevo.ts"]), "amarillo");
  assert.equal(colorDelCambio(["gdd/encargos/filtro.md"]), "amarillo");
  assert.equal(colorDelCambio(["docs/plan.md", "supabase/migrations/0007.sql"]), "rojo");
  assert.equal(colorDelCambio(["gdd/sello.mjs"]), "rojo");
  assert.equal(colorDelCambio([".github/workflows/ci.yml"]), "rojo");
  assert.equal(colorDelCambio(["docs/gdd.md"]), "rojo");
});

test("verde: pasa sin encargo", () => {
  construir({ "docs/plan.md": "2" });
  assert.deepEqual(juzgar().errores, []);
});

test("amarillo: pasa con encargo y tests sellados, aunque añada tests propios", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO, "src/lib/filtro.test.ts": "1" });
  construir({ "src/lib/filtro.ts": "1", "src/lib/otro.test.ts": "1" });
  assert.deepEqual(juzgar(), { ...juzgar(), color: "amarillo", errores: [] });
});

test("amarillo: rechaza si nadie escribió antes qué debe ser cierto", () => {
  construir({ "src/lib/cola.ts": "2" });
  rechaza(juzgar(), /Falta la rama «comprobacion\/filtro»/);
});

test("rechaza cambiar un test sellado", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO, "src/lib/filtro.test.ts": "1" });
  construir({ "src/lib/filtro.ts": "1", "src/lib/filtro.test.ts": "trampa" });
  rechaza(juzgar(), /filtro\.test\.ts» está sellado/);
});

test("rechaza rebajar el encargo", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO });
  construir({ "src/lib/filtro.ts": "1", "gdd/encargos/filtro.md": `${ENCARGO}rebaja` });
  rechaza(juzgar(), /encargos\/filtro\.md» está sellado/);
});

test("rechaza borrar o renombrar un test que ya existía", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO });
  construir({ "src/lib/cola.test.ts": null, "src/lib/cola2.test.ts": "1" });
  rechaza(juzgar(), /cola\.test\.ts» es un test que ya existía/);
});

test("deja cambiar un test que ya existía si el cambio está sellado", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO, "src/lib/cola.test.ts": "2" });
  construir({ "src/lib/cola.ts": "2" });
  assert.deepEqual(juzgar().errores, []);
});

test("rechaza un encargo con una sección vacía o solo con el comentario de la plantilla", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO.replace("- Que se pierda la cola.", "<!-- rellenar -->") });
  construir({ "src/lib/filtro.ts": "1" });
  rechaza(juzgar(), /Qué no puede pasar/);
});

test("rechaza construir sin partir de lo sellado", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO });
  git("checkout", "-q", "main");
  construir({ "src/lib/filtro.ts": "1", "gdd/encargos/filtro.md": ENCARGO });
  rechaza(juzgar(), /no parte de la última versión/);
});

test("rojo: rechaza sin la aprobación y pasa con ella", () => {
  sellar({ "gdd/encargos/filtro.md": ENCARGO });
  construir({ "src/lib/permisos.ts": "2" });
  rechaza(juzgar(), /rojo-aprobado/);
  assert.deepEqual(juzgar({ aprobado: true }).errores, []);
});

// Encargo gdd/encargos/sello-evento.md: el workflow, leído como texto y sin comentarios.
const workflow = readFileSync(new URL("../.github/workflows/sello.yml", import.meta.url), "utf8")
  .replace(/(^|\s)#.*$/gm, "$1")
  .replace(/^\s*\n/gm, "");
// Lo que cuelga de una clave de primer nivel, hasta la siguiente.
const bloque = (clave) => workflow.match(new RegExp(`^${clave}:.*\\n(?:[ \\t]+.*\\n?)*`, "m"))?.[0] ?? "";

test("sello.yml: se ejecuta cuando se abre un PR, se sube algo a él o se le pone una etiqueta", () => {
  const evento = bloque("on");
  assert.match(evento, /^\s+pull_request:/m, "falta el evento pull_request");
  assert.doesNotMatch(evento, /pull_request_target/, "GitHub bloquea pull_request_target");
  for (const aviso of ["opened", "synchronize", "labeled"]) assert.match(evento, new RegExp(`\\b${aviso}\\b`));
});

test("sello.yml: usa sello.mjs y zonas.json de la rama principal, no los del PR", () => {
  assert.equal(workflow.match(/uses:\s*actions\/checkout@/g)?.length, 1, "tiene que haber una sola descarga");
  const refs = [...workflow.matchAll(/^\s+ref:\s*(.+?)\s*$/gm)].map(([, ref]) => ref);
  assert.equal(refs.length, 1, "la descarga tiene que decir qué rama usa");
  assert.match(refs[0], /^(\$\{\{\s*github\.event\.repository\.default_branch\s*\}\}|main)$/);
});

test("sello.yml: no se puede saltar con una condición if", () => {
  assert.match(workflow, /^ {2}sello:/m);
  assert.doesNotMatch(workflow, /^\s*(-\s+)?["']?if["']?\s*:/m);
});

test("sello.yml: solo tiene contents: read, sin permisos de escritura ni claves", () => {
  assert.equal(workflow.match(/^\s*permissions:/gm)?.length, 1, "los permisos se dicen una sola vez");
  assert.equal(bloque("permissions").replace(/\s+/g, " ").trim(), "permissions: contents: read");
  assert.doesNotMatch(workflow, /\bsecrets\b/);
});

// Encargo gdd/encargos/sello-node.md: la puerta, ejecutada como orden igual que en `npm run sello`.
const ejecutar = () => {
  const orden = fileURLToPath(new URL("./sello.mjs", import.meta.url));
  const opciones = ["--base", "main", "--head", "claude/filtro", "--rama", "claude/filtro"];
  const { status, stdout, stderr } = spawnSync(process.execPath, [orden, ...opciones], { cwd, encoding: "utf8" });
  return { salida: status, texto: `${stdout}${stderr}` };
};

test("sello.mjs como orden: con un cambio bueno sale 0 y dice que la puerta se abre", () => {
  construir({ "docs/plan.md": "2" });
  const { salida, texto } = ejecutar();
  assert.match(texto, /Color del cambio: verde/);
  assert.match(texto, /La puerta se abre/);
  assert.equal(salida, 0, texto);
});

test("sello.mjs como orden: con un cambio malo sale 1 y dice que la puerta NO se abre", () => {
  construir({ "src/lib/cola.ts": "2" });
  const { salida, texto } = ejecutar();
  assert.match(texto, /Color del cambio: amarillo/);
  assert.match(texto, /La puerta NO se abre/);
  assert.match(texto, /Falta la rama «comprobacion\/filtro»/);
  assert.doesNotMatch(texto, /La puerta se abre/);
  assert.equal(salida, 1, texto);
});

test("el sello no depende de import.meta.main, que no existe en versiones antiguas de Node 22", () => {
  for (const fichero of ["sello.mjs", "reglas-sello.mjs"]) {
    const codigo = readFileSync(new URL(`./${fichero}`, import.meta.url), "utf8")
      .replace(/^\s*\/\*[\s\S]*?\*\//gm, "")
      .replace(/(^|\s)\/\/.*$/gm, "$1");
    assert.doesNotMatch(codigo, /import\.meta\s*(\?\.|\.|\[\s*["'`])\s*main\b/, fichero);
  }
});
