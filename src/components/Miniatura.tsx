/** Miniatura del vídeo de una canción (cola, «Sonando ahora», «Ya sonaron»). */
export default function Miniatura({ cancion, grande = false }: { cancion: { miniatura: string }; grande?: boolean }) {
  return (
    <div className={`shrink-0 overflow-hidden rounded-lg bg-borde ${grande ? "h-[54px] w-24" : "h-9 w-16"}`}>
      {cancion.miniatura && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cancion.miniatura} alt="" loading="lazy" className="size-full object-cover" />
      )}
    </div>
  );
}
