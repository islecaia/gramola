"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Estilo } from "./estilos";
import { usePonerseAlDia } from "./useConexion";
import { DURACION_MAX_POR_DEFECTO_MIN, type AjustesSala, type ModoBloqueo, type ParticipanteSala, type Rol } from "./tipos";

/** Ajustes y estado de la sala (HU8, FR-023), en directo: si alguien los cambia o se cierra, se ve al momento. */
export function useAjustesSala(salaId: string) {
  const [ajustes, setAjustes] = useState<AjustesSala | null>(null);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from("rooms")
      // «*»: así sigue funcionando aunque falte alguna columna nueva (p. ej. max_duration_min sin la migración 0006).
      .select("*")
      .eq("id", salaId)
      .maybeSingle();
    if (!data) return;
    setAjustes({
      nombre: data.name,
      modoBloqueo: data.cooldown_mode as ModoBloqueo,
      minutosBloqueo: data.cooldown_minutes,
      cerrada: data.status !== "active",
      modoEstilos: data.style_mode,
      tamanoBloque: data.block_size,
      mostrarFranja: data.show_sidebar ?? true,
      // Sin la migración 0007, la columna no existe: se comporta como apagado.
      nombresOcultos: data.hide_names === true,
      // Sin la migración 0008, la columna no existe: la entrada está abierta.
      entradaBloqueada: data.entry_locked === true,
      // Sin la migración 0010, la columna no existe: la escucha individual está desactivada.
      escuchaIndividual: data.solo_listening === true,
      // Sin la migración 0013, la columna no existe: nadie tiene bloqueo de fotos.
      fotosDesde: typeof data.photos_from === "string" ? data.photos_from : null,
      // Sin la migración 0014, la columna no existe: el reparto está desactivado.
      repartirTurnos: data.share_turns === true,
      // Sin la migración 0015, la columna no existe: se enseña todo el historial.
      historialVaciadoEl: typeof data.history_cleared_at === "string" ? data.history_cleared_at : null,
      // Sin la migración 0017, la columna no existe: el top 3 sale (como activado).
      mostrarRanking: data.show_ranking !== false,
      duracionMaximaMin: data.max_duration_min === undefined ? DURACION_MAX_POR_DEFECTO_MIN : data.max_duration_min,
    });
  }, [salaId]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`ajustes-${salaId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${salaId}` }, leer)
      .subscribe((e) => {
        if (e === "SUBSCRIBED" || e === "CHANNEL_ERROR" || e === "TIMED_OUT") leer();
      });
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  usePonerseAlDia(leer);
  return { ajustes, recargar: leer };
}

const ORDEN_ROL: Record<Rol, number> = { host: 0, admin: 1, guest: 2 };

/** Participantes de la sala con su rol (FR-019), en directo: anfitrión, admins e invitados, por orden de llegada. */
export function useParticipantes(salaId: string) {
  const [participantes, setParticipantes] = useState<ParticipanteSala[] | null>(null);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from("participants")
      .select("id, alias, role, created_at, expelled_at, expelled_until")
      .eq("room_id", salaId)
      .order("created_at");
    if (!data) return;
    setParticipantes(
      data
        .map((f) => ({
          id: f.id,
          alias: f.alias,
          rol: f.role as Rol,
          creado: f.created_at,
          expulsadoEl: f.expelled_at ?? null,
          expulsadoHasta: f.expelled_until ?? null,
        }))
        .sort((a, b) => ORDEN_ROL[a.rol] - ORDEN_ROL[b.rol]),
    );
  }, [salaId]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`participantes-${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "participants", filter: `room_id=eq.${salaId}` }, leer)
      .subscribe((e) => {
        if (e === "SUBSCRIBED" || e === "CHANNEL_ERROR" || e === "TIMED_OUT") leer();
      });
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  usePonerseAlDia(leer);
  return { participantes, recargar: leer };
}

/** Estilos de la sala en el orden de su lista (HU9, FR-026), en directo. */
export function useEstilos(salaId: string) {
  const [estilos, setEstilos] = useState<Estilo[] | null>(null);

  const leer = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from("styles").select("id, name, position, excluded").eq("room_id", salaId).order("position");
    if (!data) return;
    setEstilos(data.map((f) => ({ id: f.id, nombre: f.name, posicion: f.position, excluido: Boolean(f.excluded) })));
  }, [salaId]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`estilos-${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "styles", filter: `room_id=eq.${salaId}` }, leer)
      .subscribe((e) => {
        if (e === "SUBSCRIBED" || e === "CHANNEL_ERROR" || e === "TIMED_OUT") leer();
      });
    return () => {
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  usePonerseAlDia(leer);
  return { estilos };
}
