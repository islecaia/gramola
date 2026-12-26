import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Encargo gdd/encargos/invitar-encima.md: la ventana «Invitar» tiene que quedar por encima de cualquier
 * capa del reproductor de la sala, también de la pantalla grande.
 *
 * Contrato: `src/lib/capas.ts` exporta las capas como clases Tailwind literales:
 *   - `CAPA_VENTANA`: la clase z-* de las ventanas modales (p. ej. "z-60").
 *   - `CAPAS_REPRODUCTOR`: lista con todas las clases z-* que usa el reproductor, incluida la de pantalla grande.
 * Además se leen InvitarPanel.tsx y PanelReproductor.tsx, para que ninguna capa se quede fuera del módulo.
 *
 * Se importa `./capas` dentro de cada test para que, mientras no exista, cada test falle por eso.
 */
const capas = () => import("./capas") as Promise<Record<string, unknown>>;

const leer = (relativa: string) => {
  const ruta = fileURLToPath(new URL(relativa, import.meta.url));
  return existsSync(ruta) ? readFileSync(ruta, "utf8") : "";
};

/** Números de las clases z-* (z-10, z-[60]) que aparecen en un texto. Ignora las negativas (-z-10). */
function numerosZ(texto: string): number[] {
  const numeros: number[] = [];
  for (const m of texto.matchAll(/(?<![\w-])z-(\d+)(?![\w-])/g)) numeros.push(Number(m[1]));
  for (const m of texto.matchAll(/(?<![\w-])z-\[(\d+)\]/g)) numeros.push(Number(m[1]));
  return numeros;
}

const textoDe = (valor: unknown): string =>
  Array.isArray(valor) ? valor.map(textoDe).join(" ") : typeof valor === "string" ? valor : "";

/** Capas de un componente: sus z-* literales más las de cada export de capas.ts que nombre. */
async function capasDe(fuente: string): Promise<number[]> {
  const modulo = await capas();
  const numeros = numerosZ(fuente);
  for (const [nombre, valor] of Object.entries(modulo)) {
    if (new RegExp(`\\b${nombre}\\b`).test(fuente)) numeros.push(...numerosZ(textoDe(valor)));
  }
  return numeros;
}

const fuenteInvitar = leer("../components/InvitarPanel.tsx");
const fuenteReproductor = leer("../components/PanelReproductor.tsx");

describe("Escenario 1: la ventana «Invitar» queda por encima de todo el reproductor", () => {
  it("existen los dos componentes que se comparan", () => {
    expect(fuenteInvitar).not.toBe("");
    expect(fuenteReproductor).not.toBe("");
  });

  it("capas.ts exporta CAPA_VENTANA como una clase z-* y CAPAS_REPRODUCTOR como lista de clases z-*", async () => {
    const { CAPA_VENTANA, CAPAS_REPRODUCTOR } = await capas();
    expect(typeof CAPA_VENTANA).toBe("string");
    expect(numerosZ(CAPA_VENTANA as string)).toHaveLength(1);
    expect(Array.isArray(CAPAS_REPRODUCTOR)).toBe(true);
    const lista = CAPAS_REPRODUCTOR as unknown[];
    expect(lista.length).toBeGreaterThan(0);
    for (const clase of lista) {
      expect(typeof clase).toBe("string");
      expect(numerosZ(clase as string)).toHaveLength(1);
    }
  });

  it("CAPA_VENTANA está por encima de todas las CAPAS_REPRODUCTOR (también la de pantalla grande)", async () => {
    const { CAPA_VENTANA, CAPAS_REPRODUCTOR } = await capas();
    const ventana = numerosZ(textoDe(CAPA_VENTANA))[0];
    const reproductor = numerosZ(textoDe(CAPAS_REPRODUCTOR));
    expect(reproductor.length).toBeGreaterThan(0);
    expect(ventana).toBeGreaterThan(Math.max(...reproductor));
  });

  it("CAPAS_REPRODUCTOR recoge todas las capas z-* que PanelReproductor escribe a mano", async () => {
    const { CAPAS_REPRODUCTOR } = await capas();
    const declaradas = new Set(numerosZ(textoDe(CAPAS_REPRODUCTOR)));
    for (const n of numerosZ(fuenteReproductor)) expect(declaradas, `z-${n} no está en CAPAS_REPRODUCTOR`).toContain(n);
  });

  it("la ventana de Invitar tiene una capa y ninguna z-* suya es menor o igual que una del reproductor", async () => {
    const ventana = await capasDe(fuenteInvitar);
    const reproductor = await capasDe(fuenteReproductor);
    const { CAPAS_REPRODUCTOR } = await capas();
    reproductor.push(...numerosZ(textoDe(CAPAS_REPRODUCTOR)));
    expect(ventana.length).toBeGreaterThan(0);
    expect(reproductor.length).toBeGreaterThan(0);
    expect(Math.min(...ventana)).toBeGreaterThan(Math.max(...reproductor));
  });

  it("Qué no puede pasar: la ventana por debajo de la pantalla grande (la capa fixed inset-0 del reproductor)", async () => {
    // La pantalla grande es la capa que cubre toda la pantalla; se toma de la línea donde está "fixed inset-0".
    const lineasGrande = fuenteReproductor.split("\n").filter((l) => l.includes("fixed inset-0"));
    expect(lineasGrande.length).toBeGreaterThan(0);
    const grande = await capasDe(lineasGrande.join("\n"));
    expect(grande.length).toBeGreaterThan(0);
    const ventana = await capasDe(fuenteInvitar);
    expect(ventana.length).toBeGreaterThan(0);
    expect(Math.min(...ventana)).toBeGreaterThan(Math.max(...grande));
  });
});

describe("Qué no puede pasar: nada de base de datos ni de servidor", () => {
  it("capas.ts solo declara clases: no usa Supabase, ni fetch, ni «use server»", async () => {
    await capas();
    const fuente = leer("./capas.ts");
    expect(fuente).not.toBe("");
    expect(fuente).not.toMatch(/supabase/i);
    expect(fuente).not.toMatch(/\bfetch\s*\(/);
    expect(fuente).not.toMatch(/["']use server["']/);
  });
});
