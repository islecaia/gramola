"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { usePonerseAlDia } from "./useConexion";
import type { EstadoCancion } from "./tipos";

export interface CancionParaRanking {
  anadidaPor: string | null;
  estado: EstadoCancion;
  anadidaEl: string;
}

/**
 * FR-051: las canciones que cuentan para el ranking (quién las puso, estado y cuándo), en tiempo real.
 * Se leen aparte de la cola porque incluyen todo lo que ya sonó, no solo lo último.
 */
export function useCancionesRanking(salaId: string): CancionParaRanking[] {
  const [canciones, setCanciones] = useState<CancionParaRanking[]>([]);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("queue_items")
      .select("added_by, status, added_at")
      .eq("room_id", salaId)
      .in("status", ["queued", "playing", "played", "skipped"])
      .not("added_by", "is", null)
      .order("added_at")
      .limit(1000);
    if (error) return;
    setCanciones(
      (data ?? []).map((f) => ({ anadidaPor: f.added_by as string | null, estado: f.status as EstadoCancion, anadidaEl: f.added_at as string })),
    );
  }, [salaId]);

  // Mezclar, vaciar o reordenar mandan un aviso por canción: se agrupan y se lee una sola vez.
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leerEnUnRato = useCallback(() => {
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(leer, 500);
  }, [leer]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`ranking-${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_items", filter: `room_id=eq.${salaId}` }, leerEnUnRato)
      .subscribe((estado) => {
        if (estado === "SUBSCRIBED" || estado === "CHANNEL_ERROR" || estado === "TIMED_OUT") leer();
      });
    return () => {
      if (espera.current) clearTimeout(espera.current);
      db.removeChannel(canal);
    };
  }, [salaId, leer, leerEnUnRato]);

  usePonerseAlDia(leer);
  return canciones;
}
