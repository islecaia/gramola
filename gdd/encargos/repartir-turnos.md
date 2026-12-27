# Repartir turnos

## Objetivo

Que nadie acapare la música: si una persona añade diez canciones seguidas, no tienen que sonar las diez antes que la primera de otra. Es el nuevo requisito FR-044 de `docs/spec.md`. Lo aprobó Ismael el 27/12, con una condición: poder seguir arrastrando canciones con el reparto activo.

Diseño acordado:
- En «Gestionar sala» → Ajustes, el anfitrión y los administradores tienen el interruptor «Repartir turnos». Está apagado por defecto.
- **Al activarlo**, la cola que espera se reordena una vez por rondas:
  - primero suena la primera canción de cada persona, después la segunda de cada una, y así;
  - dentro de cada ronda, en el orden en que estaban en la cola;
  - cada persona conserva el orden de sus canciones.
- **Al añadir una canción** con el reparto activo, la canción no va al final. Entra detrás de la última canción de su ronda. Si es la tercera canción en espera de esa persona, va al final de la ronda 3. Si es la primera de alguien, va al final de la ronda 1.
- **Arrastrar sigue funcionando.** Una canción arrastrada se queda donde se suelta: el reparto no la vuelve a mover. Solo coloca las canciones que se añaden después.
- **Al desactivarlo**, la cola se queda como esté. No vuelve al orden de llegada, para no perder lo arrastrado.
- **Con «Agrupar por estilo»** activo, cada bloque coge primero una canción de cada persona distinta de ese estilo, y solo después repite persona. El orden de cada persona se respeta.
- «Poner ya», quitar canciones y la importación funcionan como hasta ahora. La copia importada entra al final.
- Migración `0014_repartir_turnos.sql`, que ejecuta Ismael: columna `rooms.share_turns boolean not null default false`.
- Ruta: `PATCH /api/salas/[codigo]` con `{ token, repartirTurnos: boolean }`. Solo `cambiarAjustes`.
- Lógica pura nueva en `src/lib/reparto.ts`. Las canciones sin `anadidaPor` (null) cuentan cada una como una persona distinta.
  - `ordenPorRondas<T extends { anadidaPor: string | null }>(cola: readonly T[]): T[]`. Devuelve la cola ordenada por rondas, como se ha descrito, sin perder ni repetir ninguna canción y sin modificar el array que recibe.
  - `indiceAlAnadir(cola: readonly { anadidaPor: string | null }[], anadidaPor: string): number`. Devuelve dónde insertar, de 0 a `cola.length`, la canción nueva de `anadidaPor`. Sea k el número de canciones de esa persona que hay en `cola`: la nueva es de la ronda k + 1. Va justo detrás de la última canción de `cola` cuya ronda sea k + 1 o menor. La ronda de una canción es su puesto entre las de su persona, en el orden de `cola`, empezando por 1. Si no hay ninguna, va en 0. Ejemplos: con `[A, B, C, A, B, A]`, una nueva de C va en 5, una de D en 3 y una de A en 6.
- En `src/lib/estilos.ts`, `ordenarPorBloques` y `ordenDeReproduccion` reciben un quinto parámetro opcional, `repartir = false`. Con `repartir` en true, cada bloque elige sus canciones de ese estilo en el orden de `ordenPorRondas` en lugar del de la cola. Para eso, las canciones llevan también `anadidaPor`. Con false (o sin el parámetro), el resultado es el de ahora.

## Qué debe ser cierto

1. **Al activarlo se reparte.** Dada la cola A1, A2, A3, B1, C1 (A, B y C son personas), al activar «Repartir turnos» queda A1, B1, C1, A2, A3.
   - Test: `ordenPorRondas` da ese orden. También conserva todas las canciones, respeta el orden de cada persona y no cambia el array original.
   - A mano.
2. **Lo nuevo entra en su turno.** Con el reparto activo, una canción nueva va al final de su ronda.
   - Test: los ejemplos de `indiceAlAnadir`, con la cola vacía (0) y con canciones de autor null.
   - A mano: dos móviles añadiendo canciones.
3. **Lo arrastrado se queda.** Si el anfitrión arrastra una canción, se queda donde la suelta, y lo que se añade después entra en su ronda sin mover lo arrastrado.
   - Test: `indiceAlAnadir` solo inserta: el orden relativo de las demás canciones no cambia.
   - A mano.
4. **Con estilos, variedad de personas.** Con «Agrupar por estilo» y bloques de 2, si en Pop están A1, A2 y B1, el primer bloque de Pop es A1 y B1.
   - Test: `ordenarPorBloques(…, true)` da bloques con el mayor número de personas distintas. Con `repartir` en false o sin el parámetro, el resultado es el mismo que hoy.
5. **Apagado, todo igual.** Con «Repartir turnos» desactivado, la cola funciona como hasta ahora, y al desactivarlo no se reordena nada.
   - Test: la migración añade `share_turns boolean not null default false` a `rooms`.
   - A mano.

## Qué no puede pasar

- Que se pierda o se duplique una canción al reordenar.
- Que se corte o cambie la canción que está sonando.
- Que arrastrar deje de funcionar o que lo arrastrado se mueva solo.
- Que la app falle sin la migración. Sin la columna, el reparto está desactivado y el modo por estilos sigue funcionando. Al activarlo, el servidor responde «¿Falta aplicar la migración 0014 en Supabase?».
- Cómo se deshace:
  1. revertir el PR;
  2. en Supabase, `alter table public.rooms drop column if exists share_turns;`.

  El orden que ya se repartió se queda como está.

## Cómo sabremos si funcionó

En una fiesta con el reparto activo, la música alterna entre personas y nadie tiene que esperar a que suenen todas las canciones de otro. Lo mira Ismael.
