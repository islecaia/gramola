const inputClass =
  "h-12 rounded-xl border border-borde bg-fondo px-3.5 text-base text-texto placeholder:text-tenue focus:border-acento focus:outline-none";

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

      {/* TODO (tarea 2 del plan): conectar con Supabase para crear la sala. */}
      <form className="flex flex-col gap-3.5 rounded-[20px] bg-superficie p-5">
        <span className="text-[13px] font-semibold uppercase tracking-wider text-suave">Soy el anfitrión</span>
        <label className="flex flex-col gap-1.5 text-sm text-texto/85">
          Nombre de la sala
          <input type="text" name="nombreSala" placeholder="Cumple de Laura" className={inputClass} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-texto/85">
          Tu alias
          <input type="text" name="alias" placeholder="Ismael" required className={inputClass} />
        </label>
        <button type="submit" className="h-[52px] rounded-[14px] bg-acento text-[17px] font-semibold text-acento-tinta">
          Crear sala
        </button>
      </form>

      {/* TODO (tarea 2 del plan): validar el código y entrar en la sala. */}
      <form className="flex flex-col gap-3.5 rounded-[20px] bg-superficie p-5">
        <span className="text-[13px] font-semibold uppercase tracking-wider text-suave">Me han invitado</span>
        <div className="flex items-end gap-2.5">
          <label className="flex flex-1 flex-col gap-1.5 text-sm text-texto/85">
            Código de sala
            <input type="text" name="codigo" placeholder="FIESTA" maxLength={6} className={`${inputClass} font-display uppercase tracking-[3px]`} />
          </label>
          <button type="submit" className="h-12 rounded-xl border border-acento px-5 text-base font-semibold text-acento">
            Entrar
          </button>
        </div>
        <span className="text-[13px] text-tenue">O escanea el QR de la pantalla de la fiesta.</span>
      </form>
    </main>
  );
}
