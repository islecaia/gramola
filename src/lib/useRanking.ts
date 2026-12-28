"use client";

import { useCallback, useEffect, useState } from "react";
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
      .limit(5000);
    if (error) return;
    setCanciones(
      (data ?? []).map((f) => ({ anadidaPor: f.added_by as string | null, estado: f.status as EstadoCancion, anadidaEl: f.added_at as string })),
    );
  }, [salaId]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`ranking-${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_items", filter: `room_id=eq.${salaId}` }, leer)
      .subscribe((estado) => {
        if (estado === "SUBSCRIBED" || estado === "CHANNEL_ERROR" || estado === "TIMED_OUT") leer();
      });
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  usePonerseAlDia(leer);
  return canciones;
}
