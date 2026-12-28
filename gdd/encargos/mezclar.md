# Mezclar la cola

## Objetivo

Que el anfitrión o un administrador desordenen la cola al azar con un toque, para que no suene siempre en el orden en que se añadió. Es el nuevo requisito FR-049 de `docs/spec.md`. Lo aprobó Ismael el 28/12, eligiendo «botón de una vez». También precisó que la mezcla es aleatoria de verdad: no reparte por personas, así que pueden sonar dos seguidas de la misma persona.

Diseño acordado:
- **Quién lo ve.** El anfitrión y los administradores ven el botón «🔀 Mezclar» en la cabecera de «A continuación» cuando hay 2 o más canciones esperando. Los invitados no lo ven.
- **Confirmación.** Pide «¿Mezclar las N canciones pendientes?». Si «Repartir turnos» está activo, añade « Se desactivará «Repartir turnos».».
- **Una sola vez.** Mezcla una vez las canciones que esperan. La que suena no se toca. Lo que se añade después entra en su sitio de siempre.
- **Lo movido a mano se queda.** Una canción colocada arrastrándola se queda en su puesto de la cola y las demás se mezclan en los huecos. Mover un grupo de estilo no marca sus canciones, porque mezclar dentro de cada estilo ya mantiene el orden de los grupos.
- **Con «Agrupar por estilo».** Se mezcla dentro de cada estilo: cada hueco de un estilo recibe otra canción de ese mismo estilo. La secuencia de estilos de la cola no cambia, así que los bloques, el bloque a medias y los grupos movidos quedan igual.
- **Sin reparto por personas.** Si «Repartir turnos» está activo, mezclar lo desactiva. Si no, el orden por rondas se volvería a calcular al leer la cola.

Cómo se hace:
- Migración `0016_movidas_a_mano.sql`: `queue_items.moved_by_hand boolean not null default false`.
  - El PATCH de colocar una canción (`/cola/[id]`, FR-017) la pone a true. Si la columna aún no existe, coloca igual, sin la marca.
  - Solo cuenta lo arrastrado desde que existe la columna.
- En `src/lib/permisos.ts`, una acción nueva `mezclarCola`, para `host` y `admin`.
- Ruta `POST /api/salas/[codigo]/cola/mezclar` con `{ token }`:
  - lee las `queued` por `position`;
  - mezcla con `mezclarCola`, por estilo si el modo por estilos está activo;
  - reparte las mismas `position` con `posicionesReordenadas`, así lo que se añada después sigue yendo al final;
  - si `share_turns` está activo, lo pone a false;
  - responde 200 con `{ mezcladas: number }`. Si quien llama es invitado, 403; con menos de 2 canciones, 400.
- Lógica pura nueva en `src/lib/mezclar.ts`:
  - `mezclarCola<T extends { id: string; estiloId: string | null; movidaAMano: boolean }>(cola: readonly T[], porEstilo: boolean, azar: () => number): T[]`.
    - Devuelve una permutación de `cola`, que llega en orden de `position`.
    - Cada canción con `movidaAMano` se queda en su índice.
    - Las demás se reparten al azar, según `azar`, entre los índices libres.
    - Con `porEstilo`, una canción solo va a un índice que antes ocupaba otra libre de su mismo `estiloId`; `null` cuenta como un estilo más. Así, `cola.map((c) => c.estiloId)` es igual antes y después.
    - No modifica la entrada.
  - `textoConfirmarMezcla(n: number, repartirActivo: boolean): string`, con los textos de arriba.

## Qué debe ser cierto

1. **Se mezcla.** Con 10 canciones, al pulsar «🔀 Mezclar» y confirmar, cambia el orden de la cola, y la que suena sigue sonando.
   - Test: el resultado es una permutación de la entrada. Con dos azares distintos sale un orden distinto. La entrada no cambia.
   - A mano.
2. **Lo movido a mano se queda.** Una canción arrastrada al puesto 3 sigue en el puesto 3 después de mezclar.
   - Test: con `movidaAMano`, cada canción conserva su índice con cualquier azar.
3. **Bloques intactos.** Con «Agrupar por estilo», los bloques siguen igual y solo cambia qué canción de cada estilo va en cada hueco.
   - Test: con `porEstilo`, la secuencia de `estiloId` es la misma antes y después, también con `null` y con canciones movidas a mano.
4. **Reparto apagado.** Con «Repartir turnos» activo, la confirmación lo avisa, y al mezclar se desactiva.
   - Test: el texto de `textoConfirmarMezcla` con y sin reparto.
   - A mano.
5. **Solo anfitrión y administradores.** Los invitados no ven el botón, y por la API el servidor les responde 403.
   - Test: `puede(rol, "mezclarCola")` es true para `host` y `admin`, y false para `guest`.

## Qué no puede pasar

- Que se mueva la canción que suena.
- Que se mueva una canción arrastrada a mano.
- Que, con estilos, una canción cambie de bloque o de estilo.
- Que un invitado mezcle.
- Que se mezcle sin confirmación.
- Cómo se deshace: revertir el PR y, si se quiere, `alter table public.queue_items drop column if exists moved_by_hand;`. Una mezcla hecha no se deshace, pero se puede volver a ordenar arrastrando.

## Cómo sabremos si funcionó

En una fiesta, el anfitrión pulsa «🔀 Mezclar» y la música deja de sonar por orden de llegada, sin perder los bloques ni lo que había colocado a mano. Lo mira Ismael.
