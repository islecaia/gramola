import CrearSalaForm from "@/components/CrearSalaForm";
import UnirseForm from "@/components/UnirseForm";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 pb-8 pt-11">
      <div className="flex items-center gap-2.5">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#FF6B93" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <span className="font-display text-[22px] font-bold tracking-tight">GramolaIsleca</span>
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="font-display text-[34px] font-bold leading-[1.05] tracking-tight">
          La música de la fiesta la pone todo el mundo
        </h1>
        <p className="text-base leading-normal text-suave">
          Crea una sala, comparte el QR y cada invitado añade canciones desde su móvil.
        </p>
      </div>

      <CrearSalaForm />
      <UnirseForm />
    </main>
  );
}
