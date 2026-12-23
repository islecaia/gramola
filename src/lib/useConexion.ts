"use client";

import { useEffect, useSyncExternalStore } from "react";

function suscribir(aviso: () => void) {
  window.addEventListener("online", aviso);
  window.addEventListener("offline", aviso);
  return () => {
    window.removeEventListener("online", aviso);
    window.removeEventListener("offline", aviso);
  };
}

/** true si el dispositivo dice que no tiene red (modo avión, wifi caída…). En el servidor, siempre false. */
export function useSinRed(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => !navigator.onLine,
    () => false,
  );
}

/**
 * Vuelve a leer cuando el móvil recupera la red o la pantalla vuelve a estar visible: con la pantalla
 * bloqueada el navegador suele cortar el tiempo real y se pueden perder cambios.
 */
export function usePonerseAlDia(leer: () => void) {
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible") leer();
    };
    window.addEventListener("online", leer);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.removeEventListener("online", leer);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [leer]);
}
