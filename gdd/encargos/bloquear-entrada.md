# Bloquear entrada: no entra nadie nuevo sin pase

## Objetivo

Que el anfitrión pueda cerrar la puerta de una fiesta: con «Bloquear entrada» activo, el enlace y el QR normales ya no dejan entrar a nadie nuevo, y solo entra quien recibe el pase (un enlace y un QR con un código secreto). Quien ya está dentro sigue igual. Nuevo requisito FR-039 en `docs/spec.md`. No confundir con «Cerrar sala» (FR-023), que termina la fiesta. Aprobado por Ismael el 26/12 (opción A). En la pantalla grande se aplica la opción 2: con la entrada bloqueada no se enseña ningún QR, porque el pase saldría en la tele a la vista de todos.

Diseño acordado:
- Migración `0008_bloquear_entrada.sql` (la ejecuta Ismael):
  - columna `rooms.entry_locked boolean not null default false`, de lectura pública como el resto de `rooms`;
  - tabla `room_passes (room_id primary key → rooms, pass text)` con RLS y sin políticas, así que solo la lee el servidor. El pase no puede ir en `rooms`, porque cualquiera la lee.
- Acción nueva `bloquearEntrada` en `src/lib/permisos.ts`: anfitrión y administradores sí, invitados no.
- Funciones nuevas en `src/lib/entrada.ts`:
  - `MENSAJE_ENTRADA_BLOQUEADA` = «Esta sala no admite a nadie más ahora mismo. Pide un pase al anfitrión.»
  - `generarPase()`: 12 caracteres aleatorios y seguros para una URL.
  - `paseValido(guardado, traido)`: true solo si los dos son textos no vacíos e iguales.
  - `puedeEntrarNuevo(bloqueada, guardado, traido)`: true si no está bloqueada o si `paseValido`.
  - `enlaceDeSala(origen, codigo, pase?)`: `/sala/CODIGO`, o `/sala/CODIGO?pase=…` si hay pase.
  - `leerPase(db, salaId)`: el pase guardado, o null.
  - `obtenerPase(db, salaId)`: el guardado o uno nuevo, que se guarda.
  - `cambiarPase(db, salaId)`: guarda y devuelve uno nuevo, y el anterior deja de valer.
  - `entradaBloqueada(db, salaId)`: lee `entry_locked`; si falla la lectura (migración sin aplicar), devuelve false.
- `PATCH /api/salas/[codigo]` con `{ token, entradaBloqueada: boolean }` (requiere `bloquearEntrada`).
- `POST /api/salas/[codigo]/pase` con `{ token }`: devuelve `{ pase }`. Con `{ token, cambiar: true }` lo cambia. Requiere `bloquearEntrada`.
- `unirse`: al entrar con un nombre nuevo y la entrada bloqueada, exige el `pase` correcto. Si no, responde 403 `{ entradaBloqueada: true }` con el mensaje. Entrar con la sesión (`token`) no cambia.
- La página de la sala lee `?pase=` de la URL y lo envía al entrar.
- Interfaz:
  - interruptor «Bloquear entrada» en «Gestionar sala»;
  - «Invitar», con la entrada bloqueada: el anfitrión y los administradores ven el enlace y el QR con pase y el botón «Cambiar pase»; un invitado no ve QR ni enlace, solo «La entrada está bloqueada. Pide un pase al anfitrión.»;
  - la pantalla grande, con la entrada bloqueada, cambia el QR por «Entrada cerrada».

## Qué debe ser cierto

1. **Abierta por defecto.** Dada una sala nueva o una que ya existía, cuando nadie toca el interruptor, entonces se entra como hasta ahora con el enlace o el QR normales. Test: `puedeEntrarNuevo(false, null, undefined)` es true; `entradaBloqueada` devuelve false si la lectura falla. A mano: una sala sin tocar.
2. **Bloqueada sin pase.** Dado que la entrada está bloqueada, cuando alguien nuevo abre el enlace normal y escribe su nombre, entonces no entra y ve «Esta sala no admite a nadie más ahora mismo. Pide un pase al anfitrión.». Test: `puedeEntrarNuevo(true, "abc…", undefined | "" | "otro")` es false. A mano: un navegador nuevo.
3. **Bloqueada con pase.** Con la entrada bloqueada, cuando alguien abre el enlace con pase, entonces entra con su nombre como invitado. Test: `puedeEntrarNuevo(true, p, p)` es true; `enlaceDeSala` pone `?pase=` codificado. A mano: el QR de «Invitar».
4. **Cambiar pase.** Cuando el anfitrión o un administrador pulsa «Cambiar pase», entonces el enlace anterior deja de valer y el nuevo sí vale. Test: `cambiarPase` guarda uno distinto del anterior; `obtenerPase` reutiliza el guardado; `generarPase` da 12 caracteres de URL y no repite.
5. **Quien ya está dentro sigue.** Con la entrada bloqueada, quien ya estaba en la sala sigue dentro y vuelve a entrar al recargar sin pase. Quien está expulsado sigue fuera. Solo el anfitrión y los administradores bloquean, ven y cambian el pase. Test: tabla de `permisos.test.ts` con `bloquearEntrada`. A mano: recargar en el móvil de un invitado.

## Qué no puede pasar

- Que el pase se pueda leer desde el navegador: va en `room_passes`, sin políticas de lectura, y solo lo devuelve la ruta `pase` a quien puede `bloquearEntrada`.
- Que la pantalla grande o un invitado enseñen el pase.
- Que un invitado bloquee, desbloquee o pida o cambie el pase: se comprueba en el servidor (403).
- Que bloquear saque a alguien o borre canciones: solo cambia quién puede entrar con un nombre nuevo.
- Que la app falle si la migración aún no está aplicada: sin la columna, la entrada se comporta como abierta.
- Que cambie «Cerrar sala» (FR-023) o las expulsiones (FR-032).
- Limitación asumida: quien tiene el pase lo puede reenviar. Para eso está «Cambiar pase».
- Cómo se deshace: revertir el PR y, en Supabase, `drop table if exists public.room_passes; alter table public.rooms drop column if exists entry_locked;`.

## Cómo sabremos si funcionó

En una fiesta con la entrada bloqueada, alguien que recibe el enlace normal por un grupo de WhatsApp no consigue entrar, quien recibe el pase entra a la primera y los que ya estaban no notan nada. Lo mira Ismael en una sala real con dos o tres móviles.
