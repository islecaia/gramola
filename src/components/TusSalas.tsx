"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AVISO_SESIONES, borrarSesion, listarSalasRecordadas } from "@/lib/sesion";
import type { SalaRecordada } from "@/lib/tus-salas";

function suscribir(aviso: () => void) {
  window.addEventListener("storage", aviso);
  window.addEventListener(AVISO_SESIONES, aviso);
  return () => {
    window.removeEventListener("storage", aviso);
    window.removeEventListener(AVISO_SESIONES, aviso);
  };
}

/** FR-054: las salas con sesión guardada en este dispositivo, para volver a entrar de un toque. */
export default function TusSalas() {
  // Se lee como texto para que la instantánea no cambie si no cambia nada (useSyncExternalStore).
  const crudo = useSyncExternalStore(
    suscribir,
    () => JSON.stringify(listarSalasRecordadas()),
    () => "[]",
  );
  const salas = useMemo(() => JSON.parse(crudo) as SalaRecordada[], [crudo]);
  // Las que el servidor dice que ya no existen (cerradas o caducadas). Sin red, no se marca nada.
  const [terminadas, setTerminadas] = useState<ReadonlySet<string>>(new Set());

  const codigos = salas.map((s) => s.codigo).join(",");
  useEffect(() => {
    if (!codigos) return;
    let vigente = true;
    for (const codigo of codigos.split(",")) {
      fetch(`/api/salas/${encodeURIComponent(codigo)}`)
        .then((res) => {
          if (vigente && res.status === 404) setTerminadas((t) => new Set(t).add(codigo));
        })
        .catch(() => {});
    }
    return () => {
      vigente = false;
    };
  }, [codigos]);

  if (salas.length === 0) return null;

  return (
    <section aria-labelledby="titulo-tus-salas" className="flex flex-col gap-2 rounded-[20px] bg-superficie p-5">
      <h2 id="titulo-tus-salas" className="text-[13px] font-semibold uppercase tracking-wider text-suave">
        Tus salas
      </h2>
      <ul className="flex flex-col">
        {salas.map((s) => {
          const terminada = terminadas.has(s.codigo);
          return (
            <li key={s.codigo} className="flex min-h-12 items-center gap-3 border-t border-borde/60 first:border-t-0">
              {terminada ? (
                <div className="min-w-0 flex-1 py-2 text-tenue">
                  <p className="truncate font-semibold">{s.nombre}</p>
                  <p className="text-[13px]">Terminada · {s.codigo}</p>
                </div>
              ) : (
                <Link href={`/sala/${encodeURIComponent(s.codigo)}`} className="min-w-0 flex-1 py-2">
                  <p className="truncate font-semibold">{s.nombre}</p>
                  <p className="truncate text-[13px] text-tenue">
                    <span className="font-display font-bold tracking-[2px] text-suave">{s.codigo}</span> · como {s.alias}
                  </p>
                </Link>
              )}
              {terminada ? (
                <button
                  type="button"
                  onClick={() => borrarSesion(s.codigo)}
                  className="min-h-11 shrink-0 rounded-xl border border-borde px-3.5 text-sm font-semibold text-suave"
                >
                  Quitar de la lista
                </button>
              ) : (
                <span aria-hidden="true" className="shrink-0 text-acento">
                  →
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
