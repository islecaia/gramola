"use client";

import { useEffect } from "react";

/**
 * Error en el propio layout: sustituye a toda la página, sin los estilos globales ni las fuentes,
 * así que lleva sus propios estilos (los colores del tema oscuro).
 */
export default function ErrorGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#0e0d12", color: "#f4f2f7", fontFamily: "system-ui, sans-serif" }}>
        <title>GramolaIsleca</title>
        <main style={{ maxWidth: 360, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24 }}>Algo ha fallado</h1>
          <p style={{ color: "#b5b0c2" }}>Prueba otra vez y, si no se arregla, recarga la página.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ minHeight: 48, width: "100%", border: 0, borderRadius: 14, background: "#ff6b93", color: "#1a0710", fontSize: 16, fontWeight: 600 }}
          >
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
