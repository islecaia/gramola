# Fotos bloqueadas hasta una fecha

## Objetivo

Que las fotos de la fiesta empiecen cuando empiece la fiesta. Así los invitados que entran antes (por ejemplo, al recibir la invitación) no suben fotos que no son de la fiesta. Es el nuevo requisito FR-043 de `docs/spec.md`, que amplía FR-041. Lo aprobó Ismael el 27/12.

Diseño acordado:
- En «Gestionar sala» → Ajustes, el anfitrión y los administradores ven «Fotos a partir de», con día y hora. Pueden ponerla, cambiarla y quitarla. Vacío (lo normal) quiere decir que no hay bloqueo.
- Hasta esa hora, los **invitados** no pueden subir fotos. En la ventana «Fotos», en lugar de «Subir fotos», ven el aviso «Podréis subir fotos a partir del jueves 31 de diciembre a las 22:00», en la hora de su dispositivo. Sí pueden ver y descargar las fotos que ya haya.
- El **anfitrión y los administradores** pueden subir fotos siempre, también antes de esa hora.
- Cuando llega la hora, el botón «Subir fotos» aparece solo, sin recargar.
- El servidor también lo comprueba: si un invitado intenta subir una foto antes de la hora, responde 409 y no la guarda.
- Migración `0013_fotos_bloqueadas.sql`, que ejecuta Ismael: columna `rooms.photos_from timestamptz null`.
- Ruta: `PATCH /api/salas/[codigo]` con `{ token, fotosDesde: string | null }` (fecha ISO, o null para quitarla). Solo `cambiarAjustes`.
- En `src/lib/permisos.ts`, una acción nueva `subirFotosSiempre`, para `host` y `admin`.
- En `src/lib/fotos.ts`, tres funciones puras:
  - `fotosBloqueadasPara(rol: Rol, desde: string | null, ahora: number): boolean`. Devuelve true solo si el rol no tiene `subirFotosSiempre`, `desde` es una fecha válida y `ahora` es anterior a ella. Con `desde` null, vacío o no válido, devuelve false.
  - `validarFotosDesde(valor: unknown): string | null | undefined`. Devuelve null si `valor` es null o una cadena vacía. Si es una cadena con una fecha válida, devuelve la fecha en ISO (`toISOString()`). Si no, devuelve undefined.
  - `mensajeFotosBloqueadas(desde: string, zonaHoraria?: string): string`. Devuelve «Podréis subir fotos a partir del {día de la semana} {día} de {mes} a las {HH:MM}», en español, en la zona horaria indicada (por defecto, la del dispositivo). Por ejemplo, con `"2027-01-01T21:00:00Z"` y `"Europe/Madrid"` da «Podréis subir fotos a partir del viernes 1 de enero a las 22:00».

## Qué debe ser cierto

1. **El invitado espera.** Dado «Fotos a partir de» el jueves 31 a las 22:00, cuando un invitado abre «Fotos» antes de esa hora, entonces ve el aviso con la fecha en vez de «Subir fotos», y sí ve y descarga las fotos que ya hay.
   - Test: `fotosBloqueadasPara("guest", desde, antes)` es true, y `mensajeFotosBloqueadas` da el texto del ejemplo.
   - A mano: con un móvil de invitado.
2. **El anfitrión y los administradores no esperan.** Antes de la hora pueden subir fotos y el servidor las guarda.
   - Test: `fotosBloqueadasPara` es false para `host` y `admin` antes de la hora, y `puede(rol, "subirFotosSiempre")` es true solo para `host` y `admin`.
3. **Llega la hora.** Cuando llega, el invitado ve aparecer «Subir fotos» sin recargar, y puede subir.
   - Test: `fotosBloqueadasPara("guest", desde, ahora)` es false justo en la hora y después.
   - A mano: poner la hora un par de minutos más tarde y esperar.
4. **Sin fecha no cambia nada.** Si «Fotos a partir de» está vacío, o se quita, todos suben fotos como hasta ahora.
   - Test: `fotosBloqueadasPara` es false con `desde` null, vacío o no válido. `validarFotosDesde` devuelve null con null y con "", una fecha ISO con una fecha válida, y undefined con un número, un texto que no es fecha o un objeto.
5. **El servidor no se fía del navegador.** Si un invitado sube una foto antes de la hora, llamando a la API a mano, el servidor responde 409 y la foto no se guarda. Un invitado no puede cambiar la fecha: 403.
   - Test: la migración añade `photos_from timestamptz` a `rooms`.
   - A mano.

## Qué no puede pasar

- Que un invitado suba fotos antes de la hora.
- Que alguien deje de poder ver o descargar las fotos por culpa del bloqueo.
- Que se bloquee al anfitrión o a los administradores.
- Que la app falle si la migración aún no está aplicada. Sin la columna, nadie tiene bloqueo, y al guardar la fecha el servidor responde «¿Falta aplicar la migración 0013 en Supabase?».
- Limitación conocida: una sala se cierra sola tras 5 días sin actividad (FR-023). Si la fecha está más lejos y nadie usa la sala, la sala caduca antes.
- Cómo se deshace:
  1. revertir el PR;
  2. en Supabase, `alter table public.rooms drop column if exists photos_from;`.

  Las fotos subidas se quedan.

## Cómo sabremos si funcionó

En una fiesta con invitación enviada días antes, no aparece ninguna foto subida por invitados antes de la hora. Al llegar la hora, los invitados suben fotos sin que nadie toque nada. Lo mira Ismael.
