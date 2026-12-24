"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { usePonerseAlDia } from "./useConexion";
import type { EstadoReproductor } from "./tipos";

/** Quién es el reproductor de la sala (FR-022), en directo. */
export function useEstadoReproductor(salaId: string) {
  const [estado, setEstado] = useState<EstadoReproductor | null>(null);
  const [alias, setAlias] = useState<string | null>(null);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from("rooms")
      .select("player_participant_id, player_device_id, player_seen_at, participants!rooms_player_fk(alias)")
      .eq("id", salaId)
      .maybeSingle();
    if (!data) return;
    setEstado({ participanteId: data.player_participant_id, dispositivo: data.player_device_id, latido: data.player_seen_at });
    setAlias((data.participants as unknown as { alias: string } | null)?.alias ?? null);
  }, [salaId]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`reproductor-${salaId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${salaId}` }, leer)
      // Mi nombre (FR-036): si quien tiene el reproductor cambia de nombre, se ve el nuevo.
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "participants", filter: `room_id=eq.${salaId}` }, leer)
      .subscribe((e) => {
        if (e === "SUBSCRIBED" || e === "CHANNEL_ERROR" || e === "TIMED_OUT") leer();
      });
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  usePonerseAlDia(leer);
  return { estado, alias, recargar: leer };
}

/** Identificador de este dispositivo (en realidad, de esta pestaña: sobrevive a recargar). */
export function idDispositivo(): string {
  const clave = "gramola:dispositivo";
  let id = sessionStorage.getItem(clave);
  if (!id) {
    // crypto.randomUUID solo existe en contextos seguros (https o localhost). Por http con la IP
    // de la red local (probar desde el móvil) no está, así que se usa crypto.getRandomValues.
    id =
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(clave, id);
  }
  return id;
}
