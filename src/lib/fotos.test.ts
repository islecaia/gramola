import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Encargo `gdd/encargos/fotos.md` (FR-041): fotos de la fiesta, subir, ver y descargar entre todos.
 *
 * Interfaz que fija el encargo (`src/lib/fotos.ts`):
 * - MAX_LADO_FOTO = 2000, MAX_LADO_MINIATURA = 400, MAX_BYTES_ORIGEN = 15 MiB, MAX_BYTES_FOTO = 1 MiB,
 *   MAX_BYTES_MINIATURA = 200 KiB, MAX_FOTOS_SALA = 300
 * - medidasReducidas(ancho, alto, max) → { ancho, alto }   (enteros, misma proporción, nunca agranda)
 * - motivoOrigenNoValido(tipo, bytes) → string | null
 * - esJpeg(bytes: Uint8Array) → boolean                    (empieza por FF D8 FF)
 * - motivoSubidaNoValida({ foto, miniatura, fotosEnSala }) → string | null
 * - rutasFoto(salaId, fotoId) → { foto, miniatura }
 * - nombreDescarga(codigo, n) → "gramola-CODIGO-001.jpg"
 * - nombreZip(codigo) → "gramola-CODIGO-fotos.zip"
 *
 * Se importa `./fotos` dentro de cada test para que, mientras no exista, cada test falle por eso
 * y los de la migración se ejecuten igualmente.
 */
const fotos = () => import("./fotos");

const KB = 1024;
const MB = 1024 * 1024;

/** Un JPEG falso de `n` bytes: empieza por FF D8 FF. */
const jpeg = (n: number) => {
  const b = new Uint8Array(n);
  b.set([0xff, 0xd8, 0xff, 0xe0].slice(0, n));
  return b;
};
/** Un PNG falso de `n` bytes. */
const png = (n: number) => {
  const b = new Uint8Array(n);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].slice(0, n));
  return b;
};

/* ---------------------------------------------------------------- constantes */

describe("límites del encargo", () => {
  it("escenario 2 y no puede pasar (llenar el almacenamiento): los límites son los acordados", async () => {
    const f = await fotos();
    expect(f.MAX_LADO_FOTO).toBe(2000);
    expect(f.MAX_LADO_MINIATURA).toBe(400);
    expect(f.MAX_BYTES_ORIGEN).toBe(15 * 1024 * 1024);
    expect(f.MAX_BYTES_FOTO).toBe(1024 * 1024);
    expect(f.MAX_BYTES_MINIATURA).toBe(200 * 1024);
    expect(f.MAX_FOTOS_SALA).toBe(300);
  });
});

/* ---------------------------------------------------------------- escenario 1 */

describe("escenario 1 (subir y ver al momento): motivoSubidaNoValida", () => {
  it("acepta un JPEG de menos de 1 MB con su miniatura JPEG en una sala con sitio", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(500 * KB), miniatura: jpeg(40 * KB), fotosEnSala: 0 })).toBeNull();
  });

  it("acepta la foto de 1 MB justo y la miniatura de 200 KB justos", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(MB), miniatura: jpeg(200 * KB), fotosEnSala: 10 })).toBeNull();
  });

  it("acepta la foto número 300 (hay 299 en la sala)", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: jpeg(10 * KB), fotosEnSala: 299 })).toBeNull();
  });

  it("rechaza la sala con 300 fotos, con un texto que nombra «300»", async () => {
    const { motivoSubidaNoValida } = await fotos();
    const motivo = motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: jpeg(10 * KB), fotosEnSala: 300 });
    expect(motivo).not.toBeNull();
    expect(motivo).toContain("300");
  });

  it("rechaza también la sala con más de 300 fotos", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: jpeg(10 * KB), fotosEnSala: 301 })).toContain("300");
  });

  it("rechaza una foto que no es JPEG (PNG)", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: png(100 * KB), miniatura: jpeg(10 * KB), fotosEnSala: 0 })).not.toBeNull();
  });

  it("rechaza una miniatura que no es JPEG", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: png(10 * KB), fotosEnSala: 0 })).not.toBeNull();
  });

  it("rechaza la foto de más de 1 MB", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(MB + 1), miniatura: jpeg(10 * KB), fotosEnSala: 0 })).not.toBeNull();
  });

  it("rechaza la miniatura de más de 200 KB", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: jpeg(200 * KB + 1), fotosEnSala: 0 })).not.toBeNull();
  });

  it("rechaza la foto vacía y la miniatura vacía", async () => {
    const { motivoSubidaNoValida } = await fotos();
    expect(motivoSubidaNoValida({ foto: new Uint8Array(0), miniatura: jpeg(10 * KB), fotosEnSala: 0 })).not.toBeNull();
    expect(motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: new Uint8Array(0), fotosEnSala: 0 })).not.toBeNull();
  });

  it("orden 1: con la sala llena dice que está llena (300) aunque la foto tampoco valga", async () => {
    const { motivoSubidaNoValida } = await fotos();
    const motivo = motivoSubidaNoValida({ foto: png(2 * MB), miniatura: png(300 * KB), fotosEnSala: 300 });
    expect(motivo).toContain("300");
  });

  it("orden 2 antes que 3: una foto que no es JPEG y pasa de 1 MB da el mismo motivo que si no fuera JPEG", async () => {
    const { motivoSubidaNoValida } = await fotos();
    const noJpegGrande = motivoSubidaNoValida({ foto: png(2 * MB), miniatura: jpeg(10 * KB), fotosEnSala: 0 });
    const noJpeg = motivoSubidaNoValida({ foto: png(100 * KB), miniatura: jpeg(10 * KB), fotosEnSala: 0 });
    expect(noJpeg).not.toBeNull();
    expect(noJpegGrande).toBe(noJpeg);
  });

  it("orden 3 antes que 4: foto y miniatura demasiado grandes dan el mismo motivo que solo la foto grande", async () => {
    const { motivoSubidaNoValida } = await fotos();
    const lasDos = motivoSubidaNoValida({ foto: jpeg(2 * MB), miniatura: jpeg(300 * KB), fotosEnSala: 0 });
    const soloFoto = motivoSubidaNoValida({ foto: jpeg(2 * MB), miniatura: jpeg(10 * KB), fotosEnSala: 0 });
    const soloMiniatura = motivoSubidaNoValida({ foto: jpeg(100 * KB), miniatura: jpeg(300 * KB), fotosEnSala: 0 });
    expect(soloFoto).not.toBeNull();
    expect(soloMiniatura).not.toBeNull();
    expect(soloFoto).not.toBe(soloMiniatura);
    expect(lasDos).toBe(soloFoto);
  });
});

describe("escenario 1 (el servidor mira los primeros bytes): esJpeg", () => {
  it("es JPEG si empieza por FF D8 FF", async () => {
    const { esJpeg } = await fotos();
    expect(esJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe(true);
    expect(esJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]))).toBe(true);
    expect(esJpeg(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(true);
  });

  it("no es JPEG un PNG, un GIF, un PDF ni un texto", async () => {
    const { esJpeg } = await fotos();
    expect(esJpeg(png(16))).toBe(false);
    expect(esJpeg(new TextEncoder().encode("GIF89a"))).toBe(false);
    expect(esJpeg(new TextEncoder().encode("%PDF-1.7"))).toBe(false);
    expect(esJpeg(new TextEncoder().encode("hola"))).toBe(false);
  });

  it("no es JPEG si está vacío o le faltan bytes de la firma", async () => {
    const { esJpeg } = await fotos();
    expect(esJpeg(new Uint8Array(0))).toBe(false);
    expect(esJpeg(new Uint8Array([0xff]))).toBe(false);
    expect(esJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
    expect(esJpeg(new Uint8Array([0xff, 0xd8, 0x00, 0xe0]))).toBe(false);
  });
});

/* ---------------------------------------------------------------- escenario 2 */

describe("escenario 2 (reducidas): medidasReducidas", () => {
  it("una foto de 4000×3000 se guarda en 2000×1500", async () => {
    const { medidasReducidas } = await fotos();
    expect(medidasReducidas(4000, 3000, 2000)).toEqual({ ancho: 2000, alto: 1500 });
  });

  it("una foto vertical de 3000×4000 se guarda en 1500×2000", async () => {
    const { medidasReducidas } = await fotos();
    expect(medidasReducidas(3000, 4000, 2000)).toEqual({ ancho: 1500, alto: 2000 });
  });

  it("una de 800×600 no se agranda", async () => {
    const { medidasReducidas } = await fotos();
    expect(medidasReducidas(800, 600, 2000)).toEqual({ ancho: 800, alto: 600 });
  });

  it("una que ya mide el máximo justo se queda igual", async () => {
    const { medidasReducidas } = await fotos();
    expect(medidasReducidas(2000, 1000, 2000)).toEqual({ ancho: 2000, alto: 1000 });
  });

  it("la miniatura de 4000×3000 sale en 400×300", async () => {
    const { medidasReducidas } = await fotos();
    expect(medidasReducidas(4000, 3000, 400)).toEqual({ ancho: 400, alto: 300 });
  });

  it("redondea a enteros y mantiene la proporción", async () => {
    const { medidasReducidas } = await fotos();
    const m = medidasReducidas(3000, 2001, 2000);
    expect(Number.isInteger(m.ancho)).toBe(true);
    expect(Number.isInteger(m.alto)).toBe(true);
    expect(m).toEqual({ ancho: 2000, alto: 1334 });
    const n = medidasReducidas(4032, 3024, 400);
    expect(Number.isInteger(n.ancho) && Number.isInteger(n.alto)).toBe(true);
    expect(n).toEqual({ ancho: 400, alto: 300 });
  });

  it("ningún lado pasa del máximo, tampoco en una panorámica", async () => {
    const { medidasReducidas } = await fotos();
    const m = medidasReducidas(12000, 2000, 2000);
    expect(Math.max(m.ancho, m.alto)).toBe(2000);
    expect(m).toEqual({ ancho: 2000, alto: 333 });
  });
});

describe("escenario 2 (un vídeo, un PDF o una imagen de más de 15 MB no se sube y se dice por qué): motivoOrigenNoValido", () => {
  it("acepta una imagen normal (JPEG, PNG, HEIC)", async () => {
    const { motivoOrigenNoValido } = await fotos();
    expect(motivoOrigenNoValido("image/jpeg", 3 * MB)).toBeNull();
    expect(motivoOrigenNoValido("image/png", 500 * KB)).toBeNull();
    expect(motivoOrigenNoValido("image/heic", 4 * MB)).toBeNull();
  });

  it("acepta una imagen de 15 MB justos", async () => {
    const { motivoOrigenNoValido } = await fotos();
    expect(motivoOrigenNoValido("image/jpeg", 15 * MB)).toBeNull();
  });

  it("un vídeo no se sube: «Solo se pueden subir fotos.»", async () => {
    const { motivoOrigenNoValido } = await fotos();
    expect(motivoOrigenNoValido("video/mp4", 3 * MB)).toBe("Solo se pueden subir fotos.");
  });

  it("un PDF no se sube: «Solo se pueden subir fotos.»", async () => {
    const { motivoOrigenNoValido } = await fotos();
    expect(motivoOrigenNoValido("application/pdf", 200 * KB)).toBe("Solo se pueden subir fotos.");
  });

  it("un archivo sin tipo no se sube: «Solo se pueden subir fotos.»", async () => {
    const { motivoOrigenNoValido } = await fotos();
    expect(motivoOrigenNoValido("", 200 * KB)).toBe("Solo se pueden subir fotos.");
  });

  it("una imagen de más de 15 MB no se sube, y el motivo nombra «15 MB»", async () => {
    const { motivoOrigenNoValido } = await fotos();
    const motivo = motivoOrigenNoValido("image/jpeg", 15 * MB + 1);
    expect(motivo).not.toBeNull();
    expect(motivo).toContain("15 MB");
  });

  it("un vídeo grande tampoco se sube", async () => {
    const { motivoOrigenNoValido } = await fotos();
    expect(motivoOrigenNoValido("video/quicktime", 80 * MB)).not.toBeNull();
  });
});

/* ---------------------------------------------------------------- escenario 3 */

describe("escenario 3 (descargar): nombreDescarga y nombreZip", () => {
  it("una foto se descarga como gramola-CODIGO-001.jpg, con el número a 3 cifras", async () => {
    const { nombreDescarga } = await fotos();
    expect(nombreDescarga("ABC123", 1)).toBe("gramola-ABC123-001.jpg");
    expect(nombreDescarga("ABC123", 12)).toBe("gramola-ABC123-012.jpg");
    expect(nombreDescarga("ABC123", 300)).toBe("gramola-ABC123-300.jpg");
  });

  it("todas se descargan en gramola-CODIGO-fotos.zip", async () => {
    const { nombreZip } = await fotos();
    expect(nombreZip("ABC123")).toBe("gramola-ABC123-fotos.zip");
  });
});

/* ---------------------------------------------------------------- escenario 5 */

describe("escenario 5 (solo la sala, y se van con ella): rutasFoto", () => {
  it("la foto va en salaId/fotoId.jpg y la miniatura en salaId/fotoId-m.jpg", async () => {
    const { rutasFoto } = await fotos();
    expect(rutasFoto("sala-1", "foto-9")).toEqual({ foto: "sala-1/foto-9.jpg", miniatura: "sala-1/foto-9-m.jpg" });
  });

  it("todo cuelga de la carpeta de la sala, para poder borrarla entera", async () => {
    const { rutasFoto } = await fotos();
    const salaId = "0b6f6c1e-8a4b-4b8e-9d7a-1c2d3e4f5a6b";
    const r = rutasFoto(salaId, "a1b2c3d4-0000-4000-8000-000000000001");
    expect(r.foto.startsWith(`${salaId}/`)).toBe(true);
    expect(r.miniatura.startsWith(`${salaId}/`)).toBe(true);
    expect(r.foto).not.toBe(r.miniatura);
  });

  it("dos salas no comparten carpeta", async () => {
    const { rutasFoto } = await fotos();
    expect(rutasFoto("sala-a", "f").foto).not.toBe(rutasFoto("sala-b", "f").foto);
  });
});

/* ---------------------------------------------------------------- migración 0011 */

describe("escenario 5 y no puede pasar (nadie de fuera ve las fotos): migración 0011", () => {
  const ruta = fileURLToPath(new URL("../../supabase/migrations/0011_fotos.sql", import.meta.url));
  // Sin comentarios: el «Cómo deshacerlo» nombra el drop table sin ejecutarlo.
  const sql = () =>
    existsSync(ruta)
      ? readFileSync(ruta, "utf8")
          .toLowerCase()
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/--[^\n]*/g, "")
      : "";

  it("existe la migración 0011_fotos.sql", () => {
    expect(existsSync(ruta)).toBe(true);
  });

  it("crea room_photos con id, room_id, participant_id, path, thumb_path y created_at", () => {
    const tabla = sql().match(/create table\s+(if not exists\s+)?(public\.)?room_photos\s*\(([\s\S]*?)\);/)?.[3] ?? "";
    expect(tabla).not.toBe("");
    for (const col of ["id", "room_id", "participant_id", "path", "thumb_path", "created_at"])
      expect(tabla, col).toMatch(new RegExp(`(^|[\\s,(])${col}\\s`));
  });

  it("room_photos se lee en tiempo real, como la cola", () => {
    expect(sql()).toMatch(/alter publication\s+supabase_realtime\s+add table\s+(public\.)?room_photos\b/);
  });

  it("el bucket «fotos» es privado y solo acepta image/jpeg", () => {
    const alta = sql().match(/insert into\s+storage\.buckets[\s\S]*?;/)?.[0] ?? "";
    expect(alta).toContain("'fotos'");
    expect(alta).toContain("image/jpeg");
    expect(alta).toMatch(/\bfalse\b/);
    expect(alta).not.toMatch(/\btrue\b/);
    expect(alta).not.toMatch(/image\/(png|gif|webp|heic|\*)/);
  });

  it("no abre el bucket a nadie: no hay políticas sobre storage.objects", () => {
    expect(sql()).not.toMatch(/create policy[^;]*on\s+storage\.objects/);
  });

  it("no puede pasar: que se rompa lo que ya hay (no borra ni cambia otras tablas)", () => {
    const texto = sql();
    expect(texto).not.toBe("");
    expect(texto).not.toMatch(/\bdrop\s+table\b/);
    expect(texto).not.toMatch(/\bdelete\s+from\b/);
    expect(texto).not.toMatch(/\btruncate\b/);
    expect(texto).not.toMatch(/\balter table\s+(only\s+)?(public\.)?(rooms|participants|queue_items|styles|participant_tokens)\b/);
  });
});
