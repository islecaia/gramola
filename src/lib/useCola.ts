"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { CancionCola, CancionSaltada, EstadoCancion } from "./tipos";

interface FilaCola {
  id: string;
  youtube_id: string;
  title: string;
  channel: string;
  duration_s: number;
  thumbnail: string;
  added_by: string | null;
  status: EstadoCancion;
  started_at: string | null;
  participants: { alias: string } | null;
}

/**
 * Cola de la sala en tiempo real (FR-007): la canción que suena y las que esperan, en orden.
 * Ante cualquier cambio en la cola o en los participantes se vuelve a leer: es poco dato y
 * así el orden y los alias siempre cuadran con la base de datos.
 */
export function useCola(salaId: string) {
  const [canciones, setCanciones] = useState<CancionCola[] | null>(null);
  const [saltada, setSaltada] = useState<CancionSaltada | null>(null);
  const [desconectado, setDesconectado] = useState(false);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const hace10min = new Date(Date.now() - 10 * 60_000).toISOString();
    const [{ data, error }, { data: ultimaSaltada }] = await Promise.all([
      supabase
        .from("queue_items")
        .select("id, youtube_id, title, channel, duration_s, thumbnail, added_by, status, started_at, participants(alias)")
        .eq("room_id", salaId)
        .in("status", ["playing", "queued"])
        .order("position"),
      // HU4 escenario 3: avisar en la cola de la última canción que no se pudo reproducir.
      supabase
        .from("queue_items")
        .select("id, title, played_at")
        .eq("room_id", salaId)
        .eq("status", "skipped")
        .not("skip_reason", "is", null)
        .gte("played_at", hace10min)
        .order("played_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (error) return;
    setSaltada(ultimaSaltada ? { id: ultimaSaltada.id, titulo: ultimaSaltada.title, cuando: ultimaSaltada.played_at } : null);
    setCanciones(
      (data as unknown as FilaCola[]).map((f) => ({
        id: f.id,
        youtubeId: f.youtube_id,
        titulo: f.title,
        canal: f.channel,
        duracionS: f.duration_s,
        miniatura: f.thumbnail,
        anadidaPor: f.added_by,
        aliasAnadidaPor: f.participants?.alias ?? null,
        estado: f.status,
        inicio: f.started_at,
      })),
    );
  }, [salaId]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    // La primera lectura se hace al suscribirse (estado SUBSCRIBED).
    const canal = db
      .channel(`cola-${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_items", filter: `room_id=eq.${salaId}` }, leer)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "participants", filter: `room_id=eq.${salaId}` }, leer)
      .subscribe((estado) => {
        // Al reconectar se vuelve a leer por si se perdió algún cambio mientras tanto.
        if (estado === "SUBSCRIBED") {
          setDesconectado(false);
          leer();
        } else if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT") {
          // Sin tiempo real, al menos se muestra la cola tal como está.
          setDesconectado(true);
          leer();
        }
      });
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  const sonando = canciones?.find((c) => c.estado === "playing") ?? null;
  const enCola = canciones?.filter((c) => c.estado === "queued") ?? [];
  return { cargando: canciones === null, sonando, enCola, saltada, desconectado, recargar: leer };
}
