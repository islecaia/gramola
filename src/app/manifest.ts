import type { MetadataRoute } from "next";

/** Para instalar GramolaIsleca en la pantalla de inicio del móvil o como app del ordenador, con su icono. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GramolaIsleca",
    short_name: "Gramola",
    description: "La música de la fiesta la pone todo el mundo.",
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: "#0E0D12",
    theme_color: "#0E0D12",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
