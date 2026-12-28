import { describe, expect, it } from "vitest";
import type { Accion } from "./permisos";
import type { Rol } from "./tipos";

/**
 * Encargo `gdd/encargos/borrar-todas-fotos.md` (FR-045): el anfitrión borra todas las fotos de la sala.
 *
 * Interfaz que fija el encargo:
 * - `textoBorrarTodas(n: number): string` en `src/lib/fotos.ts` (plural con n >= 2, singular con n = 1)
 * - acción `borrarTodasLasFotos` en `src/lib/permisos.ts`, solo para `host`
 *
 * Se importa dentro de cada test para que, mientras no exista, cada test falle por eso.
 */

const texto = async () => (await import("./fotos")).textoBorrarTodas as (n: number) => string;

describe("escenario 1 de borrar-todas-fotos: el anfitrión las borra todas (textoBorrarTodas)", () => {
  it("con 12 fotos pide confirmar el borrado de las 12", async () => {
    const textoBorrarTodas = await texto();
    expect(textoBorrarTodas(12)).toBe("¿Borrar las 12 fotos de la sala? No se pueden recuperar.");
  });

  it("con 2 fotos usa el plural", async () => {
    const textoBorrarTodas = await texto();
    expect(textoBorrarTodas(2)).toBe("¿Borrar las 2 fotos de la sala? No se pueden recuperar.");
  });

  it("con una sola foto usa el singular", async () => {
    const textoBorrarTodas = await texto();
    expect(textoBorrarTodas(1)).toBe("¿Borrar la foto de la sala? No se puede recuperar.");
  });
});

describe("escenario 2 de borrar-todas-fotos: solo el anfitrión (borrarTodasLasFotos)", () => {
  const accion = "borrarTodasLasFotos" as Accion;
  const esperado: Record<Rol, boolean> = { host: true, admin: false, guest: false };

  for (const [rol, puedeEsperado] of Object.entries(esperado) as [Rol, boolean][])
    it(`${rol} ${puedeEsperado ? "puede" : "no puede"} borrar todas las fotos`, async () => {
      const { puede } = await import("./permisos");
      expect(puede(rol, accion)).toBe(puedeEsperado);
    });

  it("qué no puede pasar: ni un administrador ni un invitado borran todas las fotos", async () => {
    const { puede } = await import("./permisos");
    expect(puede("admin", accion)).toBe(false);
    expect(puede("guest", accion)).toBe(false);
  });
});
