import { Suspense } from "react";
import SalaCliente from "./SalaCliente";

async function Sala({ params }: { params: PageProps<"/sala/[codigo]">["params"] }) {
  const { codigo } = await params;
  return <SalaCliente codigo={codigo.toUpperCase()} />;
}

export default function PaginaSala({ params }: PageProps<"/sala/[codigo]">) {
  return (
    <Suspense fallback={<main className="flex flex-1 items-center justify-center text-suave">Entrando en la sala…</main>}>
      <Sala params={params} />
    </Suspense>
  );
}
