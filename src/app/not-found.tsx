import Link from "next/link";
import { claseBotonPrincipal } from "@/components/estilos";

/** Cualquier dirección que no existe en la app (también enlaces mal copiados). */
export default function NoEncontrada() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="font-display text-2xl font-bold">Esta página no existe</h1>
      <p className="text-suave">Puede que el enlace esté mal copiado. Si te han pasado un código de sala, escríbelo en el inicio.</p>
      <Link href="/" className={`${claseBotonPrincipal} flex w-full items-center justify-center`}>
        Ir al inicio
      </Link>
    </main>
  );
}
