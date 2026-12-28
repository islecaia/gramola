"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Foto } from "./fotos";
import { supabase } from "./supabase";
import { usePonerseAlDia } from "./useConexion";

/** Los enlaces firmados caducan en 1 hora: se piden de nuevo antes. */
const RENOVAR_ENLACES_MS = 45 * 60 * 1000;

/**
 * FR-041: las fotos de la sala en tiempo real, de la más nueva a la más antigua.
 * `null` mientras carga; `disponible: false` si la migración 0011 aún no está aplicada.
 * Ante cualquier cambio en room_photos se vuelve a pedir la lista al servidor, que da los enlaces firmados.
 */
export function useFotos(codigo: string, salaId: string, token: string, onSesionCaducada: () => void) {
  const [fotos, setFotos] = useState<Foto[] | null>(null);
  const [disponible, setDisponible] = useState(true);
  const ids = useRef(new Set<string>());
  // FR-045: al borrar todas llega un aviso por foto; se agrupan en una sola lectura.
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const caducada = useRef(onSesionCaducada);
  useEffect(() => {
    caducada.current = onSesionCaducada;
  }, [onSesionCaducada]);

  const leer = useCallback(async () => {
    try {
      const res = await fetch(`/api/salas/${codigo}/fotos/lista`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const datos = await res.json().catch(() => ({}));
      if (res.ok) {
        const lista = (datos.fotos ?? []) as Foto[];
        ids.current = new Set(lista.map((f) => f.id));
        setFotos(lista);
        setDisponible(true);
      } else if (datos.tokenInvalido) caducada.current();
      else if (datos.sinFotos) {
        setDisponible(false);
        setFotos([]);
      }
    } catch {
      // Sin red: se vuelve a leer al recuperarla (usePonerseAlDia).
    }
  }, [codigo, token]);

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const canal = db
      .channel(`fotos-${salaId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "room_photos", filter: `room_id=eq.${salaId}` }, leer)
      // Los borrados no traen room_id (solo el id), así que no se pueden filtrar por sala: se mira si era nuestra.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "room_photos" }, (cambio) => {
        const id = (cambio.old as { id?: string }).id;
        if (!id || !ids.current.has(id)) return;
        if (espera.current) clearTimeout(espera.current);
        espera.current = setTimeout(leer, 400);
      })
      .subscribe((estado) => {
        if (estado === "SUBSCRIBED" || estado === "CHANNEL_ERROR" || estado === "TIMED_OUT") leer();
      });
    const renovar = setInterval(leer, RENOVAR_ENLACES_MS);
    return () => {
      clearInterval(renovar);
      if (espera.current) clearTimeout(espera.current);
      db.removeChannel(canal);
    };
  }, [salaId, leer]);

  usePonerseAlDia(leer);

  return { fotos, disponible, leer };
}
