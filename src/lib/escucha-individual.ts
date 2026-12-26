import type { SupabaseClient } from "@supabase/supabase-js";
import { cambiosPosicion } from "./posicion";
import type { CancionCola } from "./tipos";

/**
 * Escucha individual (FR-040, gdd/encargos/escucha-individual.md): todos añaden a la misma lista y cada uno la escucha
 * en su dispositivo, a su ritmo. Por dónde va cada uno se guarda solo en su dispositivo: la cola común no cambia.
 */

/** Lo que recuerda cada dispositivo: la canción en la que va y las que ya ha escuchado. */
export interface EstadoEscucha {
  actual: string | null;
  escuchadas: string[];
}

const VACIO = (): EstadoEscucha => ({ actual: null, escuchadas: [] });

/** Clave de localStorage para la escucha de esta sala. */
export function claveEscucha(codigo: string): string {
  return `gramola:escucha:${codigo}`;
}

/** Lee lo guardado. Si falta o está mal, empieza de cero. */
export function leerEstadoEscucha(texto: string | null): EstadoEscucha {
  if (!texto) return VACIO();
  try {
    const datos: unknown = JSON.parse(texto);
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) return VACIO();
    const { actual, escuchadas } = datos as Record<string, unknown>;
    if (actual !== null && actual !== undefined && typeof actual !== "string") return VACIO();
    if (!Array.isArray(escuchadas) || !escuchadas.every((e) => typeof e === "string")) return VACIO();
    return { actual: actual ?? null, escuchadas: [...new Set(escuchadas)] };
  } catch {
    return VACIO();
  }
}

/** La lista que escucha cada uno: la que sonaba en la sala (si hay) y después la cola en su orden, sin repetidas. */
export function listaIndividual(sonando: CancionCola | null, cola: CancionCola[]): CancionCola[] {
  const vistas = new Set<string>();
  const lista: CancionCola[] = [];
  for (const c of sonando ? [sonando, ...cola] : cola) {
    if (vistas.has(c.id)) continue;
    vistas.add(c.id);
    lista.push(c);
  }
  return lista;
}

/** Por dónde se empieza: donde iba, si sigue en la lista; si no, la primera sin escuchar; si no, la primera. */
export function inicioIndividual(lista: CancionCola[], estado: EstadoEscucha): string | null {
  if (estado.actual && lista.some((c) => c.id === estado.actual)) return estado.actual;
  const escuchadas = new Set(estado.escuchadas);
  return (lista.find((c) => !escuchadas.has(c.id)) ?? lista[0])?.id ?? null;
}

/** La siguiente a `actual`, o null si es la última. Si `actual` ya no está, la primera sin escuchar. */
export function siguienteIndividual(lista: CancionCola[], actual: string | null, escuchadas: string[]): string | null {
  const i = actual ? lista.findIndex((c) => c.id === actual) : -1;
  if (i === -1) {
    const ya = new Set(escuchadas);
    return lista.find((c) => !ya.has(c.id))?.id ?? null;
  }
  return lista[i + 1]?.id ?? null;
}

/** La anterior a `actual`, o null si es la primera o si `actual` ya no está. */
export function anteriorIndividual(lista: CancionCola[], actual: string | null): string | null {
  const i = actual ? lista.findIndex((c) => c.id === actual) : -1;
  return i > 0 ? lista[i - 1].id : null;
}

/** Apunta `id` como escuchada (sin repetirla). Devuelve un estado nuevo. */
export function marcarEscuchada(estado: EstadoEscucha, id: string): EstadoEscucha {
  return { actual: estado.actual, escuchadas: estado.escuchadas.includes(id) ? [...estado.escuchadas] : [...estado.escuchadas, id] };
}

/**
 * Al activar la escucha individual, la canción que suena en la sala se queda en pausa en su segundo,
 * para que al desactivarla siga desde ahí. Si ya estaba en pausa o no suena nada, no hace nada.
 */
export async function pausarParaEscucha(db: SupabaseClient, salaId: string, ahora: Date): Promise<void> {
  const { data } = await db
    .from("queue_items")
    .select("id, started_at, played_at")
    .eq("room_id", salaId)
    .eq("status", "playing")
    .maybeSingle();
  if (!data?.started_at || data.played_at) return;
  const segundos = Math.max(0, (ahora.getTime() - new Date(data.started_at).getTime()) / 1000);
  await db
    .from("queue_items")
    .update(cambiosPosicion(segundos, true, ahora))
    .eq("id", data.id)
    .eq("room_id", salaId)
    .eq("status", "playing");
}

/** Si la sala tiene la escucha individual activa. Si no se puede leer (p. ej. sin la migración 0010), no lo está. */
export async function escuchaActiva(db: SupabaseClient, salaId: string): Promise<boolean> {
  try {
    const { data, error } = await db.from("rooms").select("solo_listening").eq("id", salaId).maybeSingle();
    return !error && data?.solo_listening === true;
  } catch {
    return false;
  }
}
