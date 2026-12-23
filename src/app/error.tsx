"use client";

import Link from "next/link";
import { useEffect } from "react";
import { claseBotonPrincipal } from "@/components/estilos";

/** Error inesperado en una pantalla: se explica sin tecnicismos y se puede reintentar sin perder la sesión. */
export default function ErrorPantalla({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="font-display text-2xl font-bold">Algo ha fallado</h1>
      <p className="text-suave">La música sigue: la cola está guardada. Prueba otra vez y, si no se arregla, recarga la página.</p>
      <button type="button" onClick={() => retry()} className={`${claseBotonPrincipal} w-full`}>
        Reintentar
      </button>
      <Link href="/" className="flex min-h-11 items-center text-suave underline underline-offset-4">
        Ir al inicio
      </Link>
    </main>
  );
}
