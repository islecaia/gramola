"use client";

import { useCallback, useEffect, useState } from "react";
import { RECIENTES_PARA_TURNO } from "./estilos";
import { supabase } from "./supabase";
import { MARCA_REPETIR, MOTIVO_MANUAL, type CancionCola, type CancionSaltada, type CancionSonada, type EstadoCancion } from "./tipos";
import { usePonerseAlDia } from "./useConexion";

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
  // Mientras suena, played_at marca que el vídeo está parado (ver acción «posicion» del reproductor).
  played_at: string | null;
  skip_reason: string | null;
  style_id: string | null;
  added_at: string;
  participants: { alias: string } | null;
}

// El mismo número de canciones que mira el servidor para saber cómo va el bloque de estilo en curso.
const LIMITE_HISTORIAL = RECIENTES_PARA_TURNO;

interface FilaSonada {
  id: string;
  youtube_id: string;
  title: string;
  channel: string;
  thumbnail: string;
  added_by: string | null;
  status: EstadoCancion;
  played_at: string;
  skip_reason: string | null;
  style_id: string | null;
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
  const [historial, setHistorial] = useState<CancionSonada[]>([]);
  const [desconectado, setDesconectado] = useState(false);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const [{ data, error }, { data: sonadas }] = await Promise.all([
      supabase
        .from("queue_items")
        .select("id, youtube_id, title, channel, duration_s, thumbnail, added_by, status, started_at, played_at, skip_reason, style_id, added_at, participants(alias)")
        .eq("room_id", salaId)
        .in("status", ["playing", "queued"])
        .order("position"),
      // FR-030: «Ya sonaron», de la más reciente a la más antigua.
      supabase
        .from("queue_items")
        .select("id, youtube_id, title, channel, thumbnail, added_by, status, played_at, skip_reason, style_id, participants(alias)")
        .eq("room_id", salaId)
        .in("status", ["played", "skipped"])
        .not("played_at", "is", null)
        .order("played_at", { ascending: false })
        .limit(LIMITE_HISTORIAL),
    ]);
    if (error) return;
    const filas = (sonadas ?? []) as unknown as FilaSonada[];
    setHistorial(
      filas.map((f) => ({
        id: f.id,
        youtubeId: f.youtube_id,
        titulo: f.title,
        canal: f.channel,
        miniatura: f.thumbnail,
        anadidaPor: f.added_by,
        aliasAnadidaPor: f.participants?.alias ?? null,
        cuando: f.played_at,
        saltada: f.status === "skipped",
        estiloId: f.style_id,
      })),
    );
    // HU4 escenario 3: avisar de la última que no se pudo reproducir (no de las saltadas a mano), si fue hace poco.
    const error_ = filas.find((f) => f.status === "skipped" && f.skip_reason && f.skip_reason !== MOTIVO_MANUAL);
    const reciente = error_ && Date.now() - new Date(error_.played_at).getTime() < 10 * 60_000;
    setSaltada(reciente ? { id: error_.id, titulo: error_.title, cuando: error_.played_at } : null);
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
        pausadaEnS:
          f.status === "playing" && f.started_at && f.played_at
            ? (new Date(f.played_at).getTime() - new Date(f.started_at).getTime()) / 1000
            : null,
        estiloId: f.style_id,
        anadidaEl: f.added_at,
        repetir: f.status === "playing" && f.skip_reason === MARCA_REPETIR,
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

  usePonerseAlDia(leer);

  const sonando = canciones?.find((c) => c.estado === "playing") ?? null;
  const enCola = canciones?.filter((c) => c.estado === "queued") ?? [];
  return { cargando: canciones === null, sonando, enCola, saltada, historial, desconectado, recargar: leer };
}
