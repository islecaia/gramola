"use client";

import { useCallback, useEffect, useState } from "react";
import { CAPA_VENTANA } from "@/lib/capas";
import { fotosBloqueadasPara, mensajeFotosBloqueadas, motivoOrigenNoValido, textoBorrarTodas, nombreDescarga, nombreZip, type Foto } from "@/lib/fotos";
import { textoQuienLaPuso } from "@/lib/nombres-ocultos";
import { puede, puedeBorrarFoto } from "@/lib/permisos";
import { reducirFoto } from "@/lib/reducir-foto";
import type { Participante } from "@/lib/tipos";
import { useAhora } from "@/lib/useAhora";
import { useFotos } from "@/lib/useFotos";

interface Props {
  codigo: string;
  salaId: string;
  token: string;
  yo: Participante;
  /** FR-037: con «Nombres ocultos», un invitado solo ve «Tú» en las suyas. */
  verNombres: boolean;
  /** FR-043: «Fotos a partir de» (ISO), o null si no hay bloqueo. */
  fotosDesde: string | null;
  onSesionCaducada: () => void;
  onCerrar: () => void;
}

function guardar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

/**
 * FR-041: fotos de la fiesta, en una ventana que se abre con el botón «Fotos» de la cabecera. Cualquiera de la sala sube fotos (galería o cámara, varias a la vez), todos las ven
 * al momento en una cuadrícula, la más nueva primero, y cualquiera descarga una o todas en un .zip.
 * Cada uno borra las suyas; anfitrión y administradores, cualquiera.
 */
export default function FotosSeccion({ codigo, salaId, token, yo, verNombres, fotosDesde, onSesionCaducada, onCerrar }: Props) {
  const { fotos, disponible, leer } = useFotos(codigo, salaId, token, onSesionCaducada);
  const [subiendo, setSubiendo] = useState<{ hecha: number; total: number } | null>(null);
  const [zip, setZip] = useState<{ hecha: number; total: number } | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [borrandoTodas, setBorrandoTodas] = useState<"confirmar" | "borrando" | null>(null);

  /** FR-045: el anfitrión borra todas las fotos de la sala de una vez. */
  async function borrarTodas() {
    setBorrandoTodas("borrando");
    setAvisos([]);
    try {
      const res = await fetch(`/api/salas/${codigo}/fotos`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (!res.ok) {
        const r = await res.json().catch(() => ({}));
        if (r.tokenInvalido) return onSesionCaducada();
        setAvisos([r.error ?? "No se pudieron borrar las fotos."]);
      }
    } catch {
      setAvisos(["No hay conexión: no se ha borrado nada."]);
    } finally {
      setBorrandoTodas(null);
      leer();
    }
  }

  async function subir(archivos: File[]) {
    if (archivos.length === 0) return;
    setAvisos([]);
    const nuevos: string[] = [];
    for (let i = 0; i < archivos.length; i++) {
      setSubiendo({ hecha: i + 1, total: archivos.length });
      const archivo = archivos[i];
      const motivo = motivoOrigenNoValido(archivo.type, archivo.size);
      if (motivo) {
        nuevos.push(`${archivo.name}: ${motivo}`);
        continue;
      }
      try {
        const { foto, miniatura } = await reducirFoto(archivo);
        const datos = new FormData();
        datos.append("token", token);
        datos.append("foto", foto, "foto.jpg");
        datos.append("miniatura", miniatura, "miniatura.jpg");
        const res = await fetch(`/api/salas/${codigo}/fotos`, { method: "POST", body: datos });
        if (!res.ok) {
          const r = await res.json().catch(() => ({}));
          if (r.tokenInvalido) return onSesionCaducada();
          // FR-043: si el reloj del móvil va adelantado, el servidor manda la hora buena.
          nuevos.push(typeof r.fotosDesde === "string" ? `${mensajeFotosBloqueadas(r.fotosDesde)}.` : (r.error ?? "No se pudo subir una foto."));
          // Sala llena o fotos aún no disponibles: no tiene sentido seguir con las demás.
          if (res.status === 409 || res.status === 503 || r.expulsado) break;
        }
      } catch {
        nuevos.push(`${archivo.name}: no se pudo leer esta foto.`);
      }
    }
    setSubiendo(null);
    setAvisos(nuevos);
    leer();
  }

  async function descargarTodas() {
    if (!fotos || fotos.length === 0) return;
    setAvisos([]);
    try {
      const { zipSync } = await import("fflate");
      const archivos: Record<string, Uint8Array> = {};
      // De la más antigua a la más nueva, para que los números sigan el orden de la fiesta.
      const enOrden = [...fotos].reverse();
      for (let i = 0; i < enOrden.length; i++) {
        setZip({ hecha: i + 1, total: enOrden.length });
        const res = await fetch(enOrden[i].url);
        if (!res.ok) throw new Error();
        archivos[nombreDescarga(codigo, i + 1)] = new Uint8Array(await res.arrayBuffer());
      }
      // Los JPEG ya van comprimidos: se guardan tal cual (nivel 0), que es mucho más rápido.
      const contenido = zipSync(archivos, { level: 0 });
      guardar(new Blob([contenido as BlobPart], { type: "application/zip" }), nombreZip(codigo));
    } catch {
      setAvisos(["No se pudieron descargar todas. Inténtalo de nuevo."]);
      leer();
    } finally {
      setZip(null);
    }
  }

  // Escape cierra la ventana (si hay una foto en grande, primero se cierra esa).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && abierta === null) onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierta, onCerrar]);

  const total = fotos?.length ?? 0;
  const indice = abierta && fotos ? fotos.findIndex((f) => f.id === abierta) : -1;
  const ocupado = subiendo !== null || zip !== null;
  // FR-043: el invitado espera a la hora; cuando llega, «Subir fotos» aparece solo (se mira cada 15 s).
  const ahora = useAhora(15_000);
  const bloqueadas = fotosBloqueadasPara(yo.rol, fotosDesde, ahora);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="titulo-fotos" className={`fixed inset-0 ${CAPA_VENTANA} overflow-y-auto bg-fondo`}>
    <section className="mx-auto flex w-full max-w-md flex-col gap-3 px-5 pb-10 pt-6 lg:max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <h2 id="titulo-fotos" className="font-display text-[22px] font-bold">
          Fotos
          {total > 0 && (
            <span className="ml-2 align-middle text-[13px] font-normal text-tenue">
              {total} {total === 1 ? "foto" : "fotos"}
            </span>
          )}
        </h2>
        <button type="button" onClick={onCerrar} className="min-h-11 rounded-xl border border-borde px-4 text-base font-medium">
          Cerrar
        </button>
      </div>

      {/* Sin la migración 0011 la sala va como siempre; la ventana solo avisa. */}
      {!disponible ? (
        <p className="text-sm text-tenue">Las fotos aún no están disponibles en esta sala.</p>
      ) : (
      <>
      <div className="flex gap-2">
      {bloqueadas && fotosDesde ? (
        <p role="status" className="flex min-h-12 flex-1 items-center rounded-xl border border-borde px-4 text-sm text-suave">
          {mensajeFotosBloqueadas(fotosDesde)}.
        </p>
      ) : (
      <label
        className={`flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-acento px-4 text-base font-semibold text-acento-tinta ${
          ocupado ? "pointer-events-none opacity-60" : ""
        }`}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
        {subiendo ? `Subiendo ${subiendo.hecha} de ${subiendo.total}…` : "Subir fotos"}
        <input
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          disabled={ocupado}
          onChange={(e) => {
            const elegidas = Array.from(e.target.files ?? []);
            e.target.value = "";
            subir(elegidas);
          }}
        />
      </label>
      )}
      {total > 0 && (
        <button
          type="button"
          onClick={descargarTodas}
          disabled={ocupado}
          className="min-h-12 shrink-0 rounded-xl border border-borde px-3 text-sm font-medium disabled:opacity-50"
        >
          {zip ? `Preparando ${zip.hecha} de ${zip.total}…` : "Descargar todas"}
        </button>
      )}
      </div>

      {puede(yo.rol, "borrarTodasLasFotos") && total > 0 &&
        (borrandoTodas ? (
          <div className="flex flex-col gap-3 rounded-[20px] border border-acento/60 p-4">
            <p className="text-sm">{textoBorrarTodas(total)}</p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={borrandoTodas === "borrando" || ocupado}
                onClick={borrarTodas}
                className="min-h-11 flex-1 rounded-xl bg-[#FF7A7A] px-4 text-base font-semibold text-acento-tinta disabled:opacity-60"
              >
                {borrandoTodas === "borrando" ? "Borrando…" : "Sí, borrar todas"}
              </button>
              <button
                type="button"
                disabled={borrandoTodas === "borrando"}
                onClick={() => setBorrandoTodas(null)}
                className="min-h-11 flex-1 rounded-xl border border-borde px-4 text-base font-semibold disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => setBorrandoTodas("confirmar")}
            className="min-h-11 self-end px-2 text-sm font-semibold text-[#FF7A7A] disabled:opacity-50"
          >
            Borrar todas
          </button>
        ))}

      {avisos.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-acento">
          {avisos.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}

      {fotos === null ? (
        <p className="text-sm text-tenue">Cargando las fotos…</p>
      ) : total === 0 ? (
        <p className="text-sm text-tenue">Aún no hay fotos. ¡Sube la primera!</p>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {fotos.map((f) => {
            // FR-037: con «Nombres ocultos», un invitado solo ve «Tú» en las suyas.
            const quien = textoQuienLaPuso(f.subidaPor, f.aliasSubidaPor, { yoId: yo.id, veNombres: verNombres });
            return (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => setAbierta(f.id)}
                  className="relative block aspect-square w-full overflow-hidden rounded-lg bg-borde"
                  aria-label={quien ? `Ver la foto de ${quien}, de las ${hora(f.cuando)}` : `Ver la foto de las ${hora(f.cuando)}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.urlMiniatura} alt="" loading="lazy" className="size-full object-cover" />
                  {quien && (
                    <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1 pt-4 text-left text-[12px] font-medium text-white">
                      {quien}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {fotos && indice >= 0 && (
        <VerFoto
          foto={fotos[indice]}
          numero={total - indice}
          codigo={codigo}
          token={token}
          yo={yo}
          verNombres={verNombres}
          onAnterior={indice > 0 ? () => setAbierta(fotos[indice - 1].id) : undefined}
          onSiguiente={indice < total - 1 ? () => setAbierta(fotos[indice + 1].id) : undefined}
          onCerrar={() => setAbierta(null)}
          onBorrada={() => {
            setAbierta(null);
            leer();
          }}
          onSesionCaducada={onSesionCaducada}
        />
      )}
      </>
      )}
    </section>
    </div>
  );
}

/** La foto en grande, con quién la subió, «Descargar» y, si te deja, «Borrar». */
function VerFoto({
  foto,
  numero,
  codigo,
  token,
  yo,
  verNombres,
  onAnterior,
  onSiguiente,
  onCerrar,
  onBorrada,
  onSesionCaducada,
}: {
  foto: Foto;
  /** Su número en la fiesta (1 = la primera que se subió), para el nombre del archivo. */
  numero: number;
  codigo: string;
  token: string;
  yo: Participante;
  verNombres: boolean;
  onAnterior?: () => void;
  onSiguiente?: () => void;
  onCerrar: () => void;
  onBorrada: () => void;
  onSesionCaducada: () => void;
}) {
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const quien = textoQuienLaPuso(foto.subidaPor, foto.aliasSubidaPor, { yoId: yo.id, veNombres: verNombres });
  const borrable = puedeBorrarFoto(yo, foto.subidaPor);

  const teclas = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
      else if (e.key === "ArrowLeft") onAnterior?.();
      else if (e.key === "ArrowRight") onSiguiente?.();
    },
    [onCerrar, onAnterior, onSiguiente],
  );
  useEffect(() => {
    window.addEventListener("keydown", teclas);
    return () => window.removeEventListener("keydown", teclas);
  }, [teclas]);

  async function descargar() {
    setTrabajando(true);
    setAviso("");
    try {
      const res = await fetch(foto.url);
      if (!res.ok) throw new Error();
      guardar(await res.blob(), nombreDescarga(codigo, numero));
    } catch {
      setAviso("No se pudo descargar. Inténtalo de nuevo.");
    } finally {
      setTrabajando(false);
    }
  }

  async function borrar() {
    setTrabajando(true);
    setAviso("");
    try {
      const res = await fetch(`/api/salas/${codigo}/fotos/${foto.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok || res.status === 404) return onBorrada();
      const r = await res.json().catch(() => ({}));
      if (r.tokenInvalido) return onSesionCaducada();
      setAviso(r.error ?? "No se pudo borrar.");
    } catch {
      setAviso("No se pudo borrar. Inténtalo de nuevo.");
    } finally {
      setTrabajando(false);
      setConfirmando(false);
    }
  }

  const boton = "min-h-11 rounded-xl border border-borde px-4 text-base font-medium disabled:opacity-50";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto"
      className={`fixed inset-0 ${CAPA_VENTANA} flex flex-col bg-black/90`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-4 text-sm text-suave">
        <span>
          {quien ? `${quien} · ` : ""}
          {hora(foto.cuando)}
        </span>
        <button type="button" onClick={onCerrar} className={boton}>
          Cerrar
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center p-3"
        onClick={(e) => {
          if (e.target === e.currentTarget) onCerrar();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={foto.url} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        {onAnterior && (
          <button
            type="button"
            onClick={onAnterior}
            aria-label="Foto anterior"
            className="absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-2xl"
          >
            ‹
          </button>
        )}
        {onSiguiente && (
          <button
            type="button"
            onClick={onSiguiente}
            aria-label="Foto siguiente"
            className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-2xl"
          >
            ›
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2 px-4 pb-6">
        {aviso && (
          <p role="alert" className="text-center text-sm text-acento">
            {aviso}
          </p>
        )}
        <div className="flex justify-center gap-2">
          <button type="button" onClick={descargar} disabled={trabajando} className={`${boton} border-acento bg-acento font-semibold text-acento-tinta`}>
            Descargar
          </button>
          {borrable &&
            (confirmando ? (
              <>
                <button type="button" onClick={borrar} disabled={trabajando} className={`${boton} text-acento`}>
                  Sí, borrar
                </button>
                <button type="button" onClick={() => setConfirmando(false)} disabled={trabajando} className={boton}>
                  No
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmando(true)} disabled={trabajando} className={boton}>
                Borrar
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
