// Puerta «sello» (docs/gdd.md). Compara un PR con main y con su rama de comprobaciones y decide si puede pasar.
// En GitHub, sello.yml ejecuta la copia de main, no la del PR.
// Solo lee git; nunca ejecuta código del PR.
//
// Uso: node gdd/sello.mjs --base origin/main --head HEAD --rama claude/mi-cambio [--aprobado]
//
// Este fichero siempre comprueba e imprime. Para usar las reglas sin ejecutarlas, importa reglas-sello.mjs.
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { colorDe, revisar } from "./reglas-sello.mjs";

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
