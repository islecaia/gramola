import type { SupabaseClient } from "@supabase/supabase-js";

/** Una consulta tal como la construye el código: tabla, operación, filtros y cambios. */
export interface Consulta {
  tabla: string;
  operacion: "select" | "update" | "insert" | "delete";
  filtros: [string, string, unknown][];
  cambios?: unknown;
}

/**
 * Cliente de Supabase falso para tests: cada consulta se apunta en `consultas` y la respuesta
 * la decide `responder(consulta)`. Solo cubre los métodos que usa la app.
 */
export function supabaseFalso(responder: (c: Consulta) => unknown = () => null) {
  const consultas: Consulta[] = [];

  const db = {
    from(tabla: string) {
      const c: Consulta = { tabla, operacion: "select", filtros: [] };
      const resultado = () => {
        consultas.push(c);
        return Promise.resolve({ data: responder(c), error: null });
      };
      const q = {
        select: () => q,
        update: (cambios: unknown) => ((c.operacion = "update"), (c.cambios = cambios), q),
        insert: (cambios: unknown) => ((c.operacion = "insert"), (c.cambios = cambios), q),
        delete: () => ((c.operacion = "delete"), q),
        eq: (col: string, v: unknown) => (c.filtros.push([col, "eq", v]), q),
        in: (col: string, v: unknown) => (c.filtros.push([col, "in", v]), q),
        gte: (col: string, v: unknown) => (c.filtros.push([col, "gte", v]), q),
        is: (col: string, v: unknown) => (c.filtros.push([col, "is", v]), q),
        not: (col: string, op: string, v: unknown) => (c.filtros.push([col, `not.${op}`, v]), q),
        order: () => q,
        limit: () => q,
        single: resultado,
        maybeSingle: resultado,
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => resultado().then(ok, ko),
      };
      return q;
    },
  };

  return { db: db as unknown as SupabaseClient, consultas };
}
