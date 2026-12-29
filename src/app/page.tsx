import CrearSalaForm from "@/components/CrearSalaForm";
import UnirseForm from "@/components/UnirseForm";
import TusSalas from "@/components/TusSalas";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 pb-8 pt-11">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" width={44} height={44} alt="" aria-hidden="true" className="rounded-[10px]" />
        <span className="font-display text-[22px] font-bold tracking-tight">Gramola</span>
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="font-display text-[34px] font-bold leading-[1.05] tracking-tight">
          La música de la fiesta la pone todo el mundo
        </h1>
        <p className="text-base leading-normal text-suave">
          Crea una sala, comparte el QR y cada invitado añade canciones desde su móvil.
        </p>
      </div>

      <TusSalas />
      <CrearSalaForm />
      <UnirseForm />
    </main>
  );
}
