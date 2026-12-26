# Pase de un solo uso

## Objetivo

Que, con la entrada bloqueada (FR-039), cada enlace con pase deje entrar a una sola persona y que reenviarlo no sirva. Ismael lo probó el 26/12: el pase reenviado dejaba entrar a otros. Cambia FR-039 en `docs/spec.md`. Aprobado por Ismael el 26/12. Cada vez que el anfitrión o un administrador abre «Invitar» se genera un pase nuevo, y ya no hay botón «Cambiar pase». Los pases anteriores sin usar siguen valiendo hasta que alguien los use o se desbloquee la entrada.

Diseño acordado:
- Migración `0009_pase_un_uso.sql` (la ejecuta Ismael):
  - crea la tabla `room_invites (pass text primary key, room_id → rooms, created_at, used_at, used_by → participants)`, con RLS y sin políticas, igual que `room_passes`, así que solo la lee el servidor;
  - `room_passes` se queda sin uso, para que la versión anterior no falle mientras se publica. Se borra más adelante.
- Funciones nuevas en `src/lib/pases.ts`:
  - `MENSAJE_PASE_USADO` = «Este pase ya se ha usado. Pide otro al anfitrión.»
  - `crearPase(db, salaId)`: guarda un pase nuevo sin usar (`generarPase`) y lo devuelve, o null si falla.
  - `estadoPase(db, salaId, pase)`: `"libre"`, `"usado"` o `"no-vale"` (no existe, es de otra sala o el texto está vacío), o `"error"` si falla la lectura.
  - `gastarPase(db, salaId, pase, ahora)`: lo marca como usado solo si sigue sin usar, en una sola actualización con `used_at is null`. Devuelve true si lo ha gastado esta llamada. De dos llamadas a la vez, solo una da true.
  - `devolverPase(db, salaId, pase)`: lo vuelve a dejar sin usar si nadie llegó a entrar con él (`used_by` vacío).
  - `apuntarQuienEntro(db, pase, participanteId)`: rellena `used_by`.
  - `anularPases(db, salaId)`: borra los pases sin usar de la sala. Los usados se quedan.
- `unirse`: con la entrada bloqueada y un nombre nuevo, el orden es este:
  1. sin pase, o con un pase que no vale: 403 con `MENSAJE_ENTRADA_BLOQUEADA`;
  2. con un pase ya usado: 403 con `MENSAJE_PASE_USADO`;
  3. si el nombre está cogido, 409 y el pase no se gasta;
  4. `gastarPase`; si otro se ha adelantado, 403 con `MENSAJE_PASE_USADO`;
  5. se crea el invitado. Si falla, `devolverPase`. Si va bien, `apuntarQuienEntro`.

  Entrar con la sesión (`token`) no cambia.
- `PATCH` con `entradaBloqueada`: al bloquear y al desbloquear, `anularPases`.
- `POST /api/salas/[codigo]/pase`: siempre crea un pase nuevo con `crearPase`. `cambiar` deja de existir.
- «Invitar»: al abrirse con la entrada bloqueada, pide un pase nuevo y enseña el enlace y el QR con un aviso: «Este enlace deja entrar a una sola persona.». Desaparece «Cambiar pase».
- Las funciones `leerPase`, `obtenerPase` y `cambiarPase` de `src/lib/entrada.ts` dejan de usarse en la app. Siguen ahí con sus tests sellados hasta que Ismael diga si se borran.

## Qué debe ser cierto

1. **Un pase, una persona.** Dado un pase sin usar, cuando Ana entra con él, entonces queda gastado; cuando Luis abre después el mismo enlace, no entra y ve «Este pase ya se ha usado. Pide otro al anfitrión.». Test: `gastarPase` da true la primera vez y false la segunda; después, `estadoPase` da `"usado"`.
2. **Quien entró sigue dentro.** Ana recarga o vuelve más tarde y entra con su sesión, sin gastar otro pase. Test: la rama del `token` de `unirse` no ha cambiado. A mano: recargar.
3. **Un pase nuevo en cada «Invitar».** Cada vez que el anfitrión o un administrador abre «Invitar» con la entrada bloqueada, recibe un pase distinto y sin usar. Los anteriores sin usar siguen valiendo. Test: dos `crearPase` dan dos pases distintos, y los dos están `"libre"`.
4. **Nombre cogido: el pase no se gasta.** Si alguien entra con un pase y un nombre que ya existe, no entra y el pase sigue sin usar. Si falla la creación del invitado, el pase se devuelve. Test: `devolverPase` lo deja `"libre"` si `used_by` está vacío y no toca uno con `used_by`. A mano: probar con un nombre repetido y luego con otro.
5. **Sin carreras ni otras salas.** Si dos personas usan el mismo pase a la vez, solo entra una. Un pase de otra sala no vale. Al desbloquear o volver a bloquear, los pases sin usar dejan de valer. Test: dos `gastarPase` a la vez dan un solo true; `estadoPase` con otra sala da `"no-vale"`; `anularPases` borra solo los sin usar de esa sala.

## Qué no puede pasar

- Que el pase se pueda leer desde el navegador: `room_invites` no tiene políticas, y solo la ruta `pase` lo devuelve, a quien puede `bloquearEntrada`.
- Que cambie algo para quien ya está dentro, para los expulsados (FR-032) o con la entrada abierta.
- Que la app falle sin la migración: con la entrada abierta todo sigue igual; con ella bloqueada y sin la tabla, nadie nuevo entra (falla cerrado) y «Invitar» avisa de que no se pudo preparar el pase.
- Que se borren los pases ya usados: quedan como registro de quién entró con cada uno.
- Cómo se deshace: revertir el PR y, en Supabase, `drop table if exists public.room_invites;`. `room_passes` sigue ahí, así que la versión anterior vuelve a funcionar.

## Cómo sabremos si funcionó

En una fiesta con la entrada bloqueada, alguien reenvía su enlace por WhatsApp y quien lo recibe no consigue entrar, mientras que cada persona a la que el anfitrión invita entra a la primera. Lo mira Ismael con tres móviles.
