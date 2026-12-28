import { describe, expect, it } from "vitest";
import { motivoNoCambiarRol, puede, puedeCambiarEstilo, puedeQuitarCancion, type Accion, motivoNoExpulsar } from "./permisos";
import type { Participante, Rol } from "./tipos";

const yo = (rol: Rol, id = "yo"): Participante => ({ id, alias: "Laura", rol });

// La tabla de la spec (FR-015 a FR-018 y decisiones de HU7/HU8), tal cual.
const TABLA: Record<Accion, Record<Rol, boolean>> = {
  reproducir: { host: true, admin: true, guest: false },
  pasarReproductor: { host: true, admin: false, guest: false },
  saltar: { host: true, admin: true, guest: false },
  quitarCualquiera: { host: true, admin: true, guest: false },
  cambiarEstilo: { host: true, admin: true, guest: false },
  reordenar: { host: true, admin: true, guest: false },
  hacerAdmin: { host: true, admin: true, guest: false },
  quitarAdmin: { host: true, admin: false, guest: false },
  cambiarAjustes: { host: true, admin: true, guest: false },
  saltarBloqueo: { host: true, admin: true, guest: false },
  importar: { host: true, admin: true, guest: false },
  cerrarSala: { host: true, admin: false, guest: false },
  verNombresOcultos: { host: true, admin: true, guest: false },
  // Encargo bloquear-entrada (FR-039), escenario 5: solo anfitrión y admins bloquean, ven y cambian el pase.
  bloquearEntrada: { host: true, admin: true, guest: false },
  // Encargo fotos (FR-041), escenario 4: anfitrión y admins borran cualquier foto; un invitado, solo las suyas.
  borrarCualquierFoto: { host: true, admin: true, guest: false },
  subirFotosSiempre: { host: true, admin: true, guest: false },
  // Encargo traspasar-anfitrion (FR-042), escenario 2: solo el anfitrión pasa el anfitrión.
  traspasarAnfitrion: { host: true, admin: false, guest: false },
  // Encargo borrar-todas-fotos (FR-045), escenario 2: solo el anfitrión borra todas las fotos.
  borrarTodasLasFotos: { host: true, admin: false, guest: false },
  // Encargo aleatorias (FR-047), escenario 3: solo anfitrión y admins añaden aleatorias.
  anadirAleatorias: { host: true, admin: true, guest: false },
  vaciarListas: { host: true, admin: true, guest: false },
  mezclarCola: { host: true, admin: true, guest: false },
};

describe("puede", () => {
  for (const [accion, porRol] of Object.entries(TABLA))
    for (const [rol, esperado] of Object.entries(porRol))
      it(`${rol} ${esperado ? "puede" : "no puede"} ${accion}`, () => {
        expect(puede(rol as Rol, accion as Accion)).toBe(esperado);
      });
});

describe("puedeQuitarCancion (FR-017, FR-018)", () => {
  it("un invitado quita las suyas pero no las de otros", () => {
    expect(puedeQuitarCancion(yo("guest"), "yo")).toBe(true);
    expect(puedeQuitarCancion(yo("guest"), "otro")).toBe(false);
    expect(puedeQuitarCancion(yo("guest"), null)).toBe(false);
  });
  it("anfitrión y admins quitan cualquiera", () => {
    expect(puedeQuitarCancion(yo("host"), "otro")).toBe(true);
    expect(puedeQuitarCancion(yo("admin"), null)).toBe(true);
  });
});

describe("puedeCambiarEstilo (FR-025b, FR-029)", () => {
  it("un invitado corrige el estilo de las suyas, no el de las de otros", () => {
    expect(puedeCambiarEstilo(yo("guest"), "yo")).toBe(true);
    expect(puedeCambiarEstilo(yo("guest"), "otro")).toBe(false);
  });
  it("anfitrión y admins cambian el de cualquiera", () => {
    expect(puedeCambiarEstilo(yo("host"), "otro")).toBe(true);
    expect(puedeCambiarEstilo(yo("admin"), null)).toBe(true);
  });
});

describe("motivoNoCambiarRol (HU7)", () => {
  it("al anfitrión nadie le cambia el rol", () => {
    expect(motivoNoCambiarRol(yo("host"), { rol: "host" }, "guest")).toMatch(/anfitrión/);
    expect(motivoNoCambiarRol(yo("admin"), { rol: "host" }, "admin")).toMatch(/anfitrión/);
  });
  it("anfitrión y admins hacen admin; un invitado no", () => {
    expect(motivoNoCambiarRol(yo("host"), { rol: "guest" }, "admin")).toBeNull();
    expect(motivoNoCambiarRol(yo("admin"), { rol: "guest" }, "admin")).toBeNull();
    expect(motivoNoCambiarRol(yo("guest"), { rol: "guest" }, "admin")).toBe("Solo el anfitrión o un admin pueden hacer admin a alguien.");
  });
  it("solo el anfitrión quita admins", () => {
    expect(motivoNoCambiarRol(yo("host"), { rol: "admin" }, "guest")).toBeNull();
    expect(motivoNoCambiarRol(yo("admin"), { rol: "admin" }, "guest")).toBe("Solo el anfitrión puede quitar permisos de admin.");
  });
});

describe("motivoNoExpulsar (HU12, FR-032)", () => {
  const host = { id: "h", alias: "Laura", rol: "host" as const };
  const admin = { id: "a", alias: "Ana", rol: "admin" as const };
  const otroAdmin = { id: "a2", alias: "Bea", rol: "admin" as const };
  const invitado = { id: "g", alias: "Leo", rol: "guest" as const };
  it("el anfitrión saca a invitados y admins", () => {
    expect(motivoNoExpulsar(host, invitado)).toBeNull();
    expect(motivoNoExpulsar(host, admin)).toBeNull();
  });
  it("un admin saca a invitados, pero no a otro admin", () => {
    expect(motivoNoExpulsar(admin, invitado)).toBeNull();
    expect(motivoNoExpulsar(admin, otroAdmin)).not.toBeNull();
  });
  it("al anfitrión no lo saca nadie, ni uno a sí mismo, ni un invitado a nadie", () => {
    expect(motivoNoExpulsar(admin, host)).not.toBeNull();
    expect(motivoNoExpulsar(host, host)).not.toBeNull();
    expect(motivoNoExpulsar(invitado, { id: "x", rol: "guest" })).not.toBeNull();
  });
});

/**
 * Encargo `gdd/encargos/fotos.md` (FR-041), escenario 4: `puedeBorrarFoto(yo, subidaPor)` en `permisos.ts`.
 * Se busca dentro de cada test para que, mientras no exista, fallen solo estos.
 */
const borrarFoto = async () => {
  const m = (await import("./permisos")) as unknown as {
    puedeBorrarFoto?: (yo: Participante, subidaPor: string | null) => boolean;
  };
  expect(typeof m.puedeBorrarFoto, "permisos.ts exporta puedeBorrarFoto").toBe("function");
  return m.puedeBorrarFoto!;
};

describe("escenario 4 de fotos (borrar): puedeBorrarFoto (FR-041)", () => {
  it("quien subió una foto la borra, sea cual sea su rol", async () => {
    const puedeBorrarFoto = await borrarFoto();
    expect(puedeBorrarFoto(yo("guest"), "yo")).toBe(true);
    expect(puedeBorrarFoto(yo("admin"), "yo")).toBe(true);
    expect(puedeBorrarFoto(yo("host"), "yo")).toBe(true);
  });
  it("un invitado no borra la de otro, ni una sin autor", async () => {
    const puedeBorrarFoto = await borrarFoto();
    expect(puedeBorrarFoto(yo("guest"), "otro")).toBe(false);
    expect(puedeBorrarFoto(yo("guest"), null)).toBe(false);
  });
  it("anfitrión y admins borran cualquiera, también las de alguien que ya no está", async () => {
    const puedeBorrarFoto = await borrarFoto();
    expect(puedeBorrarFoto(yo("host"), "otro")).toBe(true);
    expect(puedeBorrarFoto(yo("admin"), "otro")).toBe(true);
    expect(puedeBorrarFoto(yo("host"), null)).toBe(true);
    expect(puedeBorrarFoto(yo("admin"), null)).toBe(true);
  });
});

describe("escenario 4 de fotos (borrar): borrarCualquierFoto (FR-041)", () => {
  it("anfitrión y admins pueden borrar cualquier foto; un invitado no", () => {
    const accion = "borrarCualquierFoto" as Accion;
    expect(puede("host", accion)).toBe(true);
    expect(puede("admin", accion)).toBe(true);
    expect(puede("guest", accion)).toBe(false);
  });
});

/**
 * Encargo `gdd/encargos/traspasar-anfitrion.md` (FR-042):
 * `motivoNoTraspasar(yo: Participante, otro: { id: string; rol: Rol; fuera: boolean }): string | null` en `permisos.ts`.
 * Se busca dentro de cada test para que, mientras no exista, fallen solo estos.
 */
type OtroTraspaso = { id: string; rol: Rol; fuera: boolean };
const noTraspasar = async () => {
  const m = (await import("./permisos")) as unknown as {
    motivoNoTraspasar?: (yo: Participante, otro: OtroTraspaso) => string | null;
  };
  expect(typeof m.motivoNoTraspasar, "permisos.ts exporta motivoNoTraspasar").toBe("function");
  return m.motivoNoTraspasar!;
};

const SOLO_ANFITRION = "Solo el anfitrión puede pasar el anfitrión.";
const YA_ERES = "Ya eres el anfitrión.";
const FUERA = "No puedes pasar el anfitrión a alguien que está fuera de la sala.";

describe("traspasar-anfitrion, escenario 2 (solo el anfitrión): acción traspasarAnfitrion (FR-042)", () => {
  it("solo el anfitrión puede traspasarAnfitrion; un admin o un invitado no", () => {
    const accion = "traspasarAnfitrion" as Accion;
    expect(puede("host", accion)).toBe(true);
    expect(puede("admin", accion)).toBe(false);
    expect(puede("guest", accion)).toBe(false);
  });
});

describe("traspasar-anfitrion: motivoNoTraspasar (FR-042)", () => {
  const host = { id: "h", alias: "Laura", rol: "host" as const };
  const admin = { id: "a", alias: "Ana", rol: "admin" as const };
  const invitado = { id: "g", alias: "Luis", rol: "guest" as const };

  it("escenario 1 (pasarlo con confirmación): el anfitrión puede pasarlo a un invitado o a un admin que están dentro", async () => {
    const motivoNoTraspasar = await noTraspasar();
    expect(motivoNoTraspasar(host, { id: "g", rol: "guest", fuera: false })).toBeNull();
    expect(motivoNoTraspasar(host, { id: "a", rol: "admin", fuera: false })).toBeNull();
  });

  it("escenario 2 (solo el anfitrión): un admin o un invitado reciben el motivo 1", async () => {
    const motivoNoTraspasar = await noTraspasar();
    expect(motivoNoTraspasar(admin, { id: "g", rol: "guest", fuera: false })).toBe(SOLO_ANFITRION);
    expect(motivoNoTraspasar(invitado, { id: "a", rol: "admin", fuera: false })).toBe(SOLO_ANFITRION);
    expect(motivoNoTraspasar(admin, { id: "h", rol: "host", fuera: false })).toBe(SOLO_ANFITRION);
  });

  it("escenario 3 (ni a sí mismo): el anfitrión no se lo pasa a sí mismo (motivo 2)", async () => {
    const motivoNoTraspasar = await noTraspasar();
    expect(motivoNoTraspasar(host, { id: "h", rol: "host", fuera: false })).toBe(YA_ERES);
  });

  it("escenario 3 (ni a un expulsado): no se pasa a alguien que está fuera de la sala (motivo 3)", async () => {
    const motivoNoTraspasar = await noTraspasar();
    expect(motivoNoTraspasar(host, { id: "g", rol: "guest", fuera: true })).toBe(FUERA);
    expect(motivoNoTraspasar(host, { id: "a", rol: "admin", fuera: true })).toBe(FUERA);
  });

  it("escenario 3 (orden de los motivos): primero «solo el anfitrión», después «ya eres», después «fuera»", async () => {
    const motivoNoTraspasar = await noTraspasar();
    // Quien no es anfitrión recibe el motivo 1 aunque el otro sea él mismo o esté fuera.
    expect(motivoNoTraspasar(admin, { id: "a", rol: "admin", fuera: true })).toBe(SOLO_ANFITRION);
    expect(motivoNoTraspasar(invitado, { id: "x", rol: "guest", fuera: true })).toBe(SOLO_ANFITRION);
    // El anfitrión consigo mismo recibe el motivo 2 aunque venga marcado como fuera.
    expect(motivoNoTraspasar(host, { id: "h", rol: "host", fuera: true })).toBe(YA_ERES);
  });
});
