# Vaciar y borrar

## Objetivo

Que el anfitrión o un administrador quiten muchas canciones de una vez, en lugar de una a una. Es el nuevo requisito FR-048 de `docs/spec.md`. Lo aprobó Ismael el 28/12, y en la tarjeta eligió que vaciar el historial no quita el bloqueo tras sonar.

Diseño acordado (solo `host` y `admin`, siempre con confirmación):
1. **Vaciar la cola.** Un botón «Vaciar» en la cabecera de «A continuación» quita todas las canciones que esperan. La que suena se queda. Confirmación: «¿Quitar las N canciones de la cola?».
2. **Vaciar un bloque.** Con «Agrupar por estilo» activo, cada bloque tiene su «Vaciar», que quita las canciones que esperan de ese estilo. El estilo sigue existiendo. Confirmación: «¿Quitar las N canciones de «Estilo»?».
3. **Vaciar «Ya han sonado».** Un «Vaciar» en esa lista la deja vacía. Las canciones siguen contando para el bloqueo tras sonar, para el turno de estilos y para las aleatorias: solo dejan de verse en la lista y en la exportación. Confirmación: «¿Vaciar «Ya han sonado» (N canciones)? Seguirán sin poder repetirse mientras dure el bloqueo.».
- Con una sola canción, el texto va en singular: «¿Quitar la canción de la cola?», «¿Quitar la canción de «Estilo»?», «¿Vaciar «Ya han sonado» (1 canción)? …».
- Quitar aquí deja las canciones en el mismo estado que quitarlas una a una (`removed`).

Cómo se hace:
- Migración `0015_vaciar_historial.sql`: `rooms.history_cleared_at timestamptz`, a null por defecto.
- En `src/lib/permisos.ts`, una acción nueva `vaciarListas`, para `host` y `admin`.
- Ruta `DELETE /api/salas/[codigo]/cola` con `{ token, lista: "cola", estiloId?: string }` o `{ token, lista: "historial" }`:
  - `cola` pasa a `removed` las canciones `queued` de la sala, o solo las de ese estilo, y responde 200 con `{ quitadas: number }`;
  - `historial` pone `history_cleared_at = now()` y responde 200 con `{ vaciadoEl: string }`;
  - si el cuerpo no vale, 400; si quien llama es invitado, 403.
- `AjustesSala.historialVaciadoEl: string | null` sale de `history_cleared_at`. La lista «Ya han sonado» y la exportación usan el historial filtrado; el turno de estilos sigue usando el historial entero.
- Lógica pura nueva en `src/lib/vaciar.ts`:
  - `type PeticionVaciar = { lista: "cola"; estiloId: string | null } | { lista: "historial" }`.
  - `validarVaciado(cuerpo: unknown): PeticionVaciar | null`. Acepta `{ lista: "cola" }` (con `estiloId: null`), `{ lista: "cola", estiloId: "<texto no vacío>" }` y `{ lista: "historial" }`. Lo demás da null: otra lista, `estiloId` que no es texto o está vacío, o `estiloId` junto a `historial`.
  - `textoConfirmarVaciado(peticion: PeticionVaciar, n: number, nombreEstilo?: string | null): string`, con los textos de arriba. Si el estilo no tiene nombre, sale «Otros».
  - `historialVisible<T extends { cuando: string }>(historial: readonly T[], vaciadoEl: string | null): T[]`. Sin marca, devuelve todo. Con marca, solo las de `cuando` estrictamente posterior, en el mismo orden. Si una fecha no se puede leer, esa canción se enseña.

## Qué debe ser cierto

1. **Vaciar la cola.** El anfitrión pulsa «Vaciar» en «A continuación», confirma, y la cola queda vacía mientras la que suena sigue.
   - Test: `validarVaciado({ lista: "cola" })` da `{ lista: "cola", estiloId: null }`, y el texto de la confirmación en plural y en singular.
   - A mano.
2. **Vaciar un bloque.** Con estilos, «Vaciar» en el bloque Rock quita solo las de Rock que esperan.
   - Test: `validarVaciado` con `estiloId`, y el texto con el nombre del estilo o «Otros».
   - A mano.
3. **Historial vacío, bloqueo intacto.** Tras vaciar «Ya han sonado», la lista se ve vacía, pero una canción que sonó sigue bloqueada al buscarla.
   - Test: `historialVisible` (sin marca, con marca, igualdad estricta, fecha ilegible) y el texto de la confirmación.
   - A mano.
4. **Solo anfitrión y administradores.** Los invitados no ven los botones, y por la API el servidor les responde 403.
   - Test: `puede(rol, "vaciarListas")` es true para `host` y `admin`, y false para `guest`.
5. **Peticiones raras.** El servidor rechaza cuerpos que no encajan.
   - Test: `validarVaciado` devuelve null con null, `{}`, otra lista, `estiloId` vacío o que no es texto, y `historial` con `estiloId`.

## Qué no puede pasar

- Que se quite la canción que suena.
- Que vaciar el historial desbloquee canciones.
- Que un invitado vacíe nada.
- Que vaciar un bloque quite canciones de otro estilo.
- Que se vacíe sin confirmación.
- Cómo se deshace: revertir el PR y, si se quiere, `alter table public.rooms drop column if exists history_cleared_at;`. Las canciones quitadas no vuelven, igual que al quitarlas una a una.

## Cómo sabremos si funcionó

Al terminar una fiesta, o para empezar otra con la misma sala, el anfitrión limpia la cola y el historial en unos segundos, sin ir canción a canción. Lo mira Ismael.
