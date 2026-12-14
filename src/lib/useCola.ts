"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { CancionCola, EstadoCancion } from "./tipos";

interface FilaCola {
  id: string;
  youtube_id: string;
  title: string;
  channel: string;
  duration_s: number;
  thumbnail: string;
  added_by: string | null;
  status: EstadoCancion;
  participants: { alias: string } | null;
}

/**
 * Cola de la sala en tiempo real (FR-007): la canción que suena y las que esperan, en orden.
 * Ante cualquier cambio en la cola o en los participantes se vuelve a leer: es poco dato y
 * así el orden y los alias siempre cuadran con la base de datos.
 */
export function useCola(salaId: string) {
  const [canciones, setCanciones] = useState<CancionCola[] | null>(null);
  const [desconectado, setDesconectado] = useState(false);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("queue_items")
      .select("id, youtube_id, title, channel, duration_s, thumbnail, added_by, status, participants(alias)")
      .eq("room_id", salaId)
      .in("status", ["playing", "queued"])
      .order("position");
    if (error) return;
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
  return { cargando: canciones === null, sonando, enCola, desconectado, recargar: leer };
}
