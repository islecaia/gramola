import { describe, expect, it } from "vitest";
import { supabaseFalso, type Consulta } from "@/test/supabase-falso";
import { MENSAJE_NOMBRE_OCUPADO, cambiarNombre, nombreLibre, nombreOcupado } from "./nombres";

// Encargo gdd/encargos/mi-nombre.md: cada uno ve y cambia su nombre, sin nombres repetidos en la sala.

const SALA = "id-sala";
const ANA = { id: "p-ana", alias: "Ana" };
const LUIS = { id: "p-luis", alias: "Luis" };
const SALA_CON_ANA_Y_LUIS = [ANA, LUIS];

/** Base falsa: las lecturas de `participants` devuelven `gente`; las escrituras, null. */
function sala(gente: { id: string; alias: string }[] = SALA_CON_ANA_Y_LUIS) {
  return supabaseFalso((c) => (c.tabla === "participants" && c.operacion === "select" ? gente : null));
}
const escrituras = (consultas: Consulta[]) => consultas.filter((c) => c.operacion !== "select");

describe("MENSAJE_NOMBRE_OCUPADO", () => {
  it("es el aviso acordado en el encargo", () => {
    expect(MENSAJE_NOMBRE_OCUPADO).toBe("Ese nombre ya lo usa alguien en esta sala. Elige otro.");
  });
});

describe("nombreOcupado", () => {
  it("escenario 2 (nombre ocupado al cambiar): «luis», «LUÍS» y « Luis » chocan con «Luis»", () => {
    for (const alias of ["Luis", "luis", "LUÍS", " Luis ", "  luís  "]) {
      expect(nombreOcupado(alias, SALA_CON_ANA_Y_LUIS, ANA.id), alias).toBe(true);
    }
  });

  it("escenario 2: también sin miId (al entrar) y con espacios de más por dentro", () => {
    expect(nombreOcupado("luis", SALA_CON_ANA_Y_LUIS)).toBe(true);
    expect(nombreOcupado("Ana  María", [{ id: "x", alias: "ana maría" }])).toBe(true);
  });

  it("escenario 1 (cambiar el propio nombre): un nombre que nadie tiene está libre", () => {
    expect(nombreOcupado("Lucía", SALA_CON_ANA_Y_LUIS, ANA.id)).toBe(false);
    expect(nombreOcupado("Luisa", SALA_CON_ANA_Y_LUIS, ANA.id)).toBe(false);
    expect(nombreOcupado("Lucía", [])).toBe(false);
  });

  it("escenario 3 (mi propio nombre no cuenta como ocupado): «Ana» y «ana» con miId de Ana", () => {
    expect(nombreOcupado("Ana", SALA_CON_ANA_Y_LUIS, ANA.id)).toBe(false);
    expect(nombreOcupado("ana", SALA_CON_ANA_Y_LUIS, ANA.id)).toBe(false);
  });

  it("escenario 3: sin miId, mi propio nombre sí cuenta (es otra persona entrando)", () => {
    expect(nombreOcupado("ana", SALA_CON_ANA_Y_LUIS)).toBe(true);
  });
});

describe("nombreLibre", () => {
  it("escenario 5 (nombre ocupado al entrar): «luis» no está libre si «Luis» ya está en la sala", async () => {
    const { db, consultas } = sala();
    expect(await nombreLibre(db, SALA, "luis")).toBe(false);
    expect(consultas[0].tabla).toBe("participants");
    expect(consultas[0].operacion).toBe("select");
    expect(consultas[0].filtros).toContainEqual(["room_id", "eq", SALA]);
  });

  it("escenario 5: un nombre nuevo sí está libre, y solo se lee (no escribe nada)", async () => {
    const { db, consultas } = sala();
    expect(await nombreLibre(db, SALA, "Lucía")).toBe(true);
    expect(escrituras(consultas)).toHaveLength(0);
  });

  it("escenario 2: «LUÍS» no está libre para Ana", async () => {
    const { db } = sala();
    expect(await nombreLibre(db, SALA, "LUÍS", ANA.id)).toBe(false);
  });

  it("escenario 3: mi propio nombre está libre para mí", async () => {
    const { db } = sala();
    expect(await nombreLibre(db, SALA, "ana", ANA.id)).toBe(true);
  });

  it("con la sala vacía (respuesta null), cualquier nombre está libre", async () => {
    const { db } = supabaseFalso(() => null);
    expect(await nombreLibre(db, SALA, "Ana")).toBe(true);
  });
});

describe("cambiarNombre", () => {
  it("escenario 1 (cambiar el propio nombre): «Ana» guarda «Lucía» y solo se actualiza su fila en esa sala", async () => {
    const { db, consultas } = sala();
    expect(await cambiarNombre(db, SALA, ANA, "Lucía")).toEqual({ ok: true, alias: "Lucía" });
    const cambios = escrituras(consultas);
    expect(cambios).toHaveLength(1);
    expect(cambios[0].tabla).toBe("participants");
    expect(cambios[0].operacion).toBe("update");
    expect(cambios[0].filtros).toContainEqual(["id", "eq", ANA.id]);
    expect(cambios[0].filtros).toContainEqual(["room_id", "eq", SALA]);
  });

  it("escenario 1: quita los espacios de más antes de guardar", async () => {
    const { db, consultas } = sala();
    expect(await cambiarNombre(db, SALA, ANA, "  Lucía   Pérez ")).toEqual({ ok: true, alias: "Lucía Pérez" });
    expect(escrituras(consultas)[0].cambios).toEqual({ alias: "Lucía Pérez" });
  });

  it("escenario 1: como mucho 27 caracteres", async () => {
    const { db, consultas } = sala();
    const largo = "A".repeat(40);
    const r = await cambiarNombre(db, SALA, ANA, largo);
    expect(r).toEqual({ ok: true, alias: "A".repeat(27) });
    expect(escrituras(consultas)[0].cambios).toEqual({ alias: "A".repeat(27) });
  });

  it("escenario 2 (nombre ocupado al cambiar): «luis», «LUÍS» y « Luis » dan 409 con el aviso y no hay update", async () => {
    for (const intento of ["luis", "LUÍS", " Luis "]) {
      const { db, consultas } = sala();
      expect(await cambiarNombre(db, SALA, ANA, intento), intento).toEqual({
        ok: false,
        error: MENSAJE_NOMBRE_OCUPADO,
        status: 409,
      });
      expect(escrituras(consultas), intento).toHaveLength(0);
    }
  });

  it("escenario 3 (mi propio nombre no cuenta como ocupado): guardar «Ana» siendo «Ana» no da error", async () => {
    const { db, consultas } = sala();
    expect(await cambiarNombre(db, SALA, ANA, "Ana")).toEqual({ ok: true, alias: "Ana" });
    for (const c of escrituras(consultas)) expect(c.cambios).toEqual({ alias: "Ana" });
  });

  it("escenario 3: guardar «ana» siendo «Ana» no da error y guarda «ana» tal cual", async () => {
    const { db, consultas } = sala();
    expect(await cambiarNombre(db, SALA, ANA, "ana")).toEqual({ ok: true, alias: "ana" });
    const cambios = escrituras(consultas);
    expect(cambios).toHaveLength(1);
    expect(cambios[0].cambios).toEqual({ alias: "ana" });
    expect(cambios[0].filtros).toContainEqual(["id", "eq", ANA.id]);
  });

  it("escenario 4 (nombre vacío): solo espacios da 400 «Escribe tu nombre.» y no escribe nada", async () => {
    for (const crudo of ["", "   ", "\t \n"]) {
      const { db, consultas } = sala();
      expect(await cambiarNombre(db, SALA, ANA, crudo)).toEqual({ ok: false, error: "Escribe tu nombre.", status: 400 });
      expect(escrituras(consultas)).toHaveLength(0);
    }
  });

  it("escenario 4: lo que no es texto (número, null, undefined, objeto) se trata como vacío", async () => {
    for (const crudo of [42, null, undefined, { alias: "Lucía" }]) {
      const { db, consultas } = sala();
      const r = await cambiarNombre(db, SALA, ANA, crudo);
      expect(r.ok).toBe(false);
      expect(escrituras(consultas)).toHaveLength(0);
    }
  });

  it("no puede pasar: perder rol, canciones o sesión — la update cambia exactamente { alias }", async () => {
    const { db, consultas } = sala();
    await cambiarNombre(db, SALA, ANA, "Lucía");
    const cambios = escrituras(consultas);
    expect(cambios.map((c) => c.cambios)).toEqual([{ alias: "Lucía" }]);
  });

  it("no puede pasar: cambiar el nombre de otra persona — solo se toca la fila de yo.id, nunca la de otros", async () => {
    const { db, consultas } = sala();
    await cambiarNombre(db, SALA, ANA, "Lucía");
    for (const c of escrituras(consultas)) {
      expect(c.tabla).toBe("participants");
      expect(c.operacion).toBe("update");
      expect(c.filtros).toContainEqual(["id", "eq", ANA.id]);
      expect(c.filtros).toContainEqual(["room_id", "eq", SALA]);
      expect(c.filtros).not.toContainEqual(["id", "eq", LUIS.id]);
      expect(c.filtros.some(([col, op]) => col === "id" && op !== "eq")).toBe(false);
    }
  });

  it("no puede pasar: tocar nombres ya repetidos — con «Ana» y «ana» en la sala, cambiar a Luis no los toca", async () => {
    const antigua = [ANA, { id: "p-ana2", alias: "ana" }, LUIS];
    const { db, consultas } = sala(antigua);
    expect(await cambiarNombre(db, SALA, LUIS, "Luis Mario")).toEqual({ ok: true, alias: "Luis Mario" });
    const cambios = escrituras(consultas);
    expect(cambios).toHaveLength(1);
    expect(cambios[0].filtros).toContainEqual(["id", "eq", LUIS.id]);
  });

  it("no puede pasar: comprobar el nombre en otra sala — la lectura filtra por esta sala", async () => {
    const { db, consultas } = sala();
    await cambiarNombre(db, SALA, ANA, "Lucía");
    const lecturas = consultas.filter((c) => c.operacion === "select" && c.tabla === "participants");
    expect(lecturas.length).toBeGreaterThan(0);
    for (const c of lecturas) expect(c.filtros).toContainEqual(["room_id", "eq", SALA]);
  });
});
