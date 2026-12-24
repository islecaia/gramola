// Puerta «sello» (docs/gdd.md). Compara un PR con main y con su rama de comprobaciones y decide si puede pasar.
// En GitHub se ejecuta SIEMPRE la copia de main, no la del PR: quien construye no puede cambiar su puerta.
// Solo lee git; nunca ejecuta código del PR.
//
// Uso: node gdd/sello.mjs --base origin/main --head HEAD --rama claude/mi-cambio [--aprobado]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { parseArgs } from "node:util";

const SECCIONES = ["Objetivo", "Qué debe ser cierto", "Qué no puede pasar", "Cómo sabremos si funcionó"];
const ES_TEST = /\.test\.[cm]?[jt]sx?$/;
const ES_ENCARGO = /^gdd\/encargos\/(?!PLANTILLA\.md$)[^/]+\.md$/;

const zonas = JSON.parse(readFileSync(new URL("./zonas.json", import.meta.url), "utf8"));

/** Color de un fichero. Amarillo va primero porque son las excepciones; lo que no está en ninguna zona también es amarillo. */
export function colorDe(ruta) {
  const en = (patrones) => patrones.some((p) => matchesGlob(ruta, p));
  if (en(zonas.amarillo)) return "amarillo";
  if (en(zonas.rojo)) return "rojo";
  if (en(zonas.verde)) return "verde";
  return "amarillo";
}

/** El color de un cambio es el más alto de los ficheros que toca. */
export function colorDelCambio(rutas) {
  const colores = rutas.map(colorDe);
  return ["rojo", "amarillo"].find((c) => colores.includes(c)) ?? "verde";
}

/** `claude/mi-cambio` → `comprobacion/mi-cambio`. */
export function ramaDeComprobaciones(rama) {
  return `comprobacion/${rama.replace(/^claude\//, "")}`;
}

export function revisar({ base, head, rama, aprobado = false, cwd = process.cwd() }) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const intenta = (...args) => {
    try {
      return git(...args).trim();
    } catch {
      return null;
    }
  };
  /** Ficheros que cambian desde que `b` se separó de `a`. Un renombrado cuenta como borrar y crear. */
  const cambios = (a, b) =>
    git("diff", "--name-status", "--no-renames", "-z", `${a}...${b}`)
      .split("\0")
      .filter(Boolean)
      .reduce((lista, valor, i, todo) => (i % 2 ? [...lista, { tipo: todo[i - 1], ruta: valor }] : lista), []);
  const contenido = (ref, ruta) => intenta("rev-parse", "--verify", "--quiet", `${ref}:${ruta}`);

  const tocados = cambios(base, head);
  const color = colorDelCambio(tocados.map((c) => c.ruta));
  const errores = [];
  if (color === "verde") return { color, errores, tocados };

  const nombreSello = ramaDeComprobaciones(rama);
  const sello = intenta("rev-parse", "--verify", "--quiet", `refs/remotes/origin/${nombreSello}`);
  let sellados = [];
  if (!sello) {
    errores.push(`Falta la rama «${nombreSello}» con el encargo y los tests aprobados antes de construir.`);
  } else {
    sellados = cambios(base, sello);
    if (intenta("merge-base", "--is-ancestor", sello, head) === null) {
      errores.push(`El cambio no parte de la última versión de «${nombreSello}». Fusiónala en tu rama.`);
    }
    for (const { ruta } of sellados) {
      if (contenido(sello, ruta) !== contenido(head, ruta)) {
        errores.push(`«${ruta}» está sellado y el cambio lo modifica o lo borra.`);
      }
    }
    const encargos = sellados.filter((c) => c.tipo !== "D" && ES_ENCARGO.test(c.ruta));
    if (encargos.length === 0) errores.push(`«${nombreSello}» no tiene ningún encargo en gdd/encargos/.`);
    for (const { ruta } of encargos) {
      const texto = git("show", `${sello}:${ruta}`);
      for (const seccion of SECCIONES) {
        if (!seccionRellena(texto, seccion)) errores.push(`Al encargo «${ruta}» le falta rellenar «${seccion}».`);
      }
    }
  }

  // Los tests que ya había en main solo se cambian o se borran si el cambio está aprobado en el sello.
  for (const { tipo, ruta } of tocados) {
    if (ES_TEST.test(ruta) && tipo !== "A" && !sellados.some((c) => c.ruta === ruta)) {
      errores.push(`«${ruta}» es un test que ya existía: cambiarlo o borrarlo tiene que ir en «${nombreSello}».`);
    }
  }

  if (color === "rojo" && !aprobado) {
    errores.push("Toca zona roja: falta que Ismael ponga la etiqueta «rojo-aprobado» (se repite tras cada subida).");
  }
  return { color, errores, tocados };
}

/** La sección existe y tiene algo más que comentarios de la plantilla. */
function seccionRellena(texto, titulo) {
  const partes = texto.replace(/<!--[\s\S]*?-->/g, "").split(/^## +/m).slice(1);
  const parte = partes.find((p) => p.split(/\r?\n/, 1)[0].trim() === titulo);
  return parte !== undefined && parte.slice(parte.indexOf("\n") + 1).trim() !== "" && parte.includes("\n");
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      base: { type: "string", default: "origin/main" },
      head: { type: "string", default: "HEAD" },
      rama: { type: "string" },
      aprobado: { type: "boolean", default: false },
    },
  });
  const rama = values.rama ?? execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
  const { color, errores, tocados } = revisar({ ...values, rama });
  console.log(`Color del cambio: ${color} (${tocados.length} ficheros)`);
  for (const { ruta } of tocados) console.log(`  ${colorDe(ruta).padEnd(8)} ${ruta}`);
  if (errores.length > 0) {
    console.error(`\nLa puerta NO se abre:\n${errores.map((e) => `- ${e}`).join("\n")}`);
    process.exit(1);
  }
  console.log("\nLa puerta se abre.");
}
