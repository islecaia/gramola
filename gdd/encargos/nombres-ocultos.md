# Nombres ocultos: solo anfitrión y administradores ven quién pone cada canción

## Objetivo

Que en una fiesta la gente ponga canciones sin miedo a que los demás sepan quién las puso. El anfitrión o un administrador activa «Nombres ocultos» en «Gestionar sala» (apagado por defecto) y, mientras está activo, los invitados no ven quién puso cada canción. Anfitrión y administradores lo siguen viendo todo. Nuevo requisito FR-037 en `docs/spec.md`; quita de «Fuera de alcance» de FR-035 «ocultar los nombres a invitados». Aprobado por Ismael el 26/12 con la opción A: se oculta en pantalla, no en la base de datos.

Diseño acordado:
- Columna nueva `rooms.hide_names boolean not null default false` (migración `0007_nombres_ocultos.sql`, la ejecuta Ismael).
- Interruptor «Nombres ocultos» en «Gestionar sala», solo para quien puede cambiar ajustes. `PATCH /api/salas/[codigo]` con `{ token, nombresOcultos: boolean }`.
- Acción nueva `verNombresOcultos` en `src/lib/permisos.ts`: anfitrión y administradores sí, invitados no.
- Funciones nuevas en `src/lib/nombres-ocultos.ts`:
  - `veNombres(rol, ocultos)`: true si no están ocultos o si el rol puede `verNombresOcultos`.
  - `textoQuienLaPuso(anadidaPor, alias, { yoId, veNombres })`: «Tú» si es mía; null si no veo nombres; si no, el alias o «Alguien».
  - `sinNombres(canciones)`: las canciones exportadas con `puestaPor: null`.

## Qué debe ser cierto

1. **Apagado por defecto.** Dado una sala nueva o una que ya existía, cuando nadie toca el interruptor, entonces todos ven «la puso Ana» como hasta ahora. Test: `veNombres(rol, false)` es true para los tres roles. A mano: sala sin tocar.
2. **Invitado con nombres ocultos.** Dado que «Nombres ocultos» está activo, cuando un invitado mira «Sonando ahora», la cola o «Ya han sonado», entonces no ve quién puso las canciones de otros, pero en las suyas sigue viendo «Tú». Test: `veNombres("guest", true)` es false; `textoQuienLaPuso` devuelve null para las de otros y «Tú» para las mías. A mano: dos navegadores.
3. **Anfitrión y administradores lo ven todo.** Con el interruptor activo, ellos siguen viendo «Ana» o «Alguien». Test: `veNombres("host"|"admin", true)` es true; tabla de `permisos.test.ts` con `verNombresOcultos`.
4. **Exportar sin nombres.** Con el interruptor activo, cuando un invitado exporta a Excel o hace una copia, la columna «Puesta por» va vacía (y `puestaPor` null en el .json). Anfitrión y administradores exportan con nombres. Test: `sinNombres` + `aCsv` deja vacía la columna y no cambia el resto.
5. **Pantalla grande y cambio en directo.** Con el interruptor activo, la pantalla grande (que mira todo el mundo) no enseña «la puso…» aunque la controle el anfitrión. Al activarlo o desactivarlo, todos lo ven sin recargar. Test: `textoQuienLaPuso(…, { yoId: null, veNombres: false })` es null. A mano: activar y desactivar con la pantalla grande abierta.

## Qué no puede pasar

- Que un invitado active o desactive el interruptor: la ruta comprueba `cambiarAjustes` en el servidor (FR-017).
- Que se borre o cambie quién puso cada canción: solo cambia lo que se enseña; `queue_items.added_by` no se toca.
- Que un invitado deje de poder quitar o corregir el estilo de sus propias canciones.
- Que cambien las salas que ya existen: la columna nace a `false`.
- Que la app falle si la migración aún no está aplicada: sin la columna, se comporta como apagado.
- Limitación asumida (opción A): alguien con conocimientos técnicos puede ver los nombres con las herramientas del navegador.
- Cómo se deshace: revertir el PR y, en Supabase, `alter table public.rooms drop column if exists hide_names;`.

## Cómo sabremos si funcionó

En una fiesta con el interruptor activo, los invitados ponen canciones sin preguntar «¿quién ha puesto esto?» en la pantalla, y el anfitrión sigue sabiendo quién puso cada una. Lo mira Ismael en una sala real con varios móviles y la pantalla grande.
