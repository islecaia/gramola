"use client";

import { MAX_BYTES_FOTO, MAX_BYTES_MINIATURA, MAX_LADO_FOTO, MAX_LADO_MINIATURA, medidasReducidas } from "./fotos";

/**
 * FR-041: prepara una foto en el móvil antes de subirla. La redibuja en JPEG a 2000 px como máximo y por debajo
 * de 1 MB (bajando la calidad si hace falta), y hace la miniatura de 400 px para la cuadrícula.
 * Al redibujarla en un canvas se pierden los metadatos EXIF, también la posición GPS.
 */
export async function reducirFoto(archivo: Blob): Promise<{ foto: Blob; miniatura: Blob }> {
  // `from-image` gira la foto según su EXIF antes de que ese EXIF se pierda.
  const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  try {
    const foto = await aJpeg(imagen, MAX_LADO_FOTO, MAX_BYTES_FOTO, [0.85, 0.75, 0.65, 0.55, 0.45]);
    const miniatura = await aJpeg(imagen, MAX_LADO_MINIATURA, MAX_BYTES_MINIATURA, [0.75, 0.6, 0.45]);
    return { foto, miniatura };
  } finally {
    imagen.close();
  }
}

async function aJpeg(imagen: ImageBitmap, maxLado: number, maxBytes: number, calidades: number[]): Promise<Blob> {
  let { ancho, alto } = medidasReducidas(imagen.width, imagen.height, maxLado);
  // Si ni con la calidad más baja cabe (pasa muy pocas veces), se reduce un poco más el tamaño.
  for (let intento = 0; intento < 4; intento++) {
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("Sin canvas");
    // Fondo blanco: un PNG con transparencia no se queda negro al pasar a JPEG.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(imagen, 0, 0, ancho, alto);
    for (const calidad of calidades) {
      const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", calidad));
      if (blob && blob.size <= maxBytes) return blob;
    }
    ancho = Math.max(1, Math.round(ancho * 0.8));
    alto = Math.max(1, Math.round(alto * 0.8));
  }
  throw new Error("No se pudo reducir la foto");
}
