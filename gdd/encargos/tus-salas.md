# Cambiar de sala y «Tus salas»

## Objetivo

Poder salir de una sala para ir a otra sin perder la primera, y volver a cualquiera de ellas de un toque. Es FR-054 de `docs/spec.md`. Lo pidió y aprobó Ismael el 29/12: un texto «Cambiar de sala» al lado del nombre de la sala.

Diseño acordado:
- **Enlace «Cambiar de sala».** En la cabecera de la sala, al lado del nombre, en el móvil y en el ordenador. Es texto pequeño en color acento, con un objetivo táctil de 44 px o más. Lleva a la portada (`/`).
- **No borra nada.** La sesión de este dispositivo en esa sala se queda guardada y el servidor no cambia: la persona sigue en Personas, con sus canciones y su rol. Si era quien reproducía la música, la música para en ese dispositivo como cuando se cierra la pestaña.
- **«Tus salas» en la portada.** Encima de «Crear sala», si hay alguna, la lista de las salas con sesión guardada en este dispositivo, la más reciente primero. Cada una enseña el nombre, el código y «como Alias». Al tocarla se entra directamente, sin pedir alias.
- **Salas terminadas.** La portada pregunta si cada sala sigue activa (`GET /api/salas/[codigo]`). Si responde 404, la sala sale marcada «Terminada» y con «Quitar de la lista», que borra solo la sesión de este dispositivo. Sin conexión, la sala sale como siempre y no se marca.
- No se guarda nada nuevo en el servidor ni hay SQL. En el dispositivo solo se guardan, como hasta ahora, el token, el participante y los datos públicos de la sala, y además cuándo se guardó la sesión.

Cómo se hace:
- **`SesionSala.guardadaEl?: string`** (ISO). `guardarSesion` la rellena con la hora actual.
- **Lógica pura nueva** en `src/lib/tus-salas.ts`:
  - `PREFIJO_SESION = "gramola:sala:"`.
  - `salasRecordadas(entradas: readonly (readonly [clave: string, valor: string | null])[]): SalaRecordada[]`, con `SalaRecordada = { codigo: string; nombre: string; alias: string; guardadaEl: string | null }`.
    - Solo cuentan las claves que empiezan por `PREFIJO_SESION`. El código es lo que va detrás del prefijo.
    - Se ignoran los valores null, los que no son JSON y los que no tienen `token` y `participante.alias`.
    - El nombre es `sala.nombre`. Si no hay, es el código.
    - Orden: de `guardadaEl` más reciente a más antigua; las que no tienen fecha van al final, ordenadas por código.
    - No modifica la entrada.
- **`listarSalasRecordadas()`** en `src/lib/sesion.ts` lee `localStorage` y llama a `salasRecordadas`. Sin almacenamiento, devuelve una lista vacía.

## Qué debe ser cierto

1. **Lista las salas guardadas.** Con dos sesiones guardadas y otras claves (`gramola:alias`, `gramola:expulsion:X`), la lista tiene solo esas dos salas, con su nombre, código y alias.
   - Test: `salasRecordadas` con claves de otros tipos, valores rotos, sin `sala` (nombre = código) y que no modifica la entrada.
2. **La más reciente primero.** Si entré en A el lunes y en B el martes, B va antes. Las que no tienen fecha van al final.
   - Test: el orden por `guardadaEl` y el de las que no tienen fecha.
3. **Cambiar de sala no borra la sesión.** Tras tocar «Cambiar de sala» y volver a la sala desde «Tus salas», entro directamente con el mismo alias y rol, sin que me pida alias. A mano.
4. **Salas terminadas.** Una sala cerrada sale marcada «Terminada» y «Quitar de la lista» la quita; las demás se quedan. A mano.
5. **El enlace.** Se ve al lado del nombre de la sala en el móvil y en el ordenador, con 44 px o más de objetivo táctil. A mano.
6. **Nada más cambia.** La suite completa de tests sigue en verde.

## Qué no puede pasar

- Que «Cambiar de sala» borre la sesión, saque a la persona de la sala o cambie algo en el servidor.
- Que «Quitar de la lista» borre algo que no sea la sesión de esa sala en este dispositivo.
- Que en «Tus salas» salga algo de otra persona: solo lo guardado en este dispositivo.
- Que se guarde algún dato personal nuevo: solo el alias, que ya se guardaba.
- Cómo se deshace: revertir el PR. Las sesiones guardadas siguen valiendo, porque `guardadaEl` es opcional.

## Cómo sabremos si funcionó

Ismael entra en dos salas desde el mismo móvil y pasa de una a otra con «Cambiar de sala» y «Tus salas», sin volver a escribir su alias. Lo mira Ismael.
