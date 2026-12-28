# Borrar todas las fotos

## Objetivo

Que el anfitrión pueda vaciar las fotos de la sala de una sola vez, por ejemplo tras una prueba o si se han subido fotos que no tocaban. Así no tiene que borrarlas una a una. Amplía FR-041 de `docs/spec.md` con el nuevo requisito FR-045. Lo aprobó Ismael el 28/12.

Diseño acordado:
- En la ventana «Fotos», **solo el anfitrión** ve el botón «Borrar todas», y solo si hay fotos. Ni los administradores ni los invitados lo ven.
- Al pulsarlo, pide confirmación: «¿Borrar las N fotos de la sala? No se pueden recuperar.», con «Sí, borrar todas» y «Cancelar». Con una sola foto: «¿Borrar la foto de la sala? No se puede recuperar.».
- Al confirmar, se borran las filas de `room_photos` y los archivos del bucket de esa sala, y desaparecen al momento para todos. Después se pueden volver a subir fotos como siempre.
- Ruta: `DELETE /api/salas/[codigo]/fotos` con `{ token }`. Solo quien tiene la acción nueva. Reutiliza `borrarFotosDeSala` de `src/lib/fotos-servidor.ts`.
- En `src/lib/permisos.ts`, una acción nueva `borrarTodasLasFotos`, solo para `host`.
- En `src/lib/fotos.ts`, una función pura `textoBorrarTodas(n: number): string` que devuelve el texto de la confirmación (plural con n ≥ 2, singular con n = 1).
- Sin migración.

## Qué debe ser cierto

1. **El anfitrión las borra todas.** Dadas 12 fotos, cuando el anfitrión pulsa «Borrar todas» y confirma, desaparecen las 12 en todos los dispositivos, sin recargar.
   - Test: `textoBorrarTodas(12)` es «¿Borrar las 12 fotos de la sala? No se pueden recuperar.» y `textoBorrarTodas(1)` es «¿Borrar la foto de la sala? No se puede recuperar.».
   - A mano: dos dispositivos.
2. **Solo el anfitrión.** Un administrador o un invitado no ven el botón. Si lo intentan por la API, el servidor responde 403 y no se borra nada.
   - Test: `puede(rol, "borrarTodasLasFotos")` es true solo para `host`.
3. **Cancelar no borra.** Si pulsa «Cancelar», no cambia nada.
   - A mano.
4. **Se puede seguir.** Después de borrarlas, cualquiera puede volver a subir fotos, con las mismas reglas de siempre.
   - A mano.

## Qué no puede pasar

- Que un administrador o un invitado borre todas las fotos.
- Que se borren fotos de otra sala.
- Que se pierda algo más que las fotos: la cola, la música y los ajustes siguen igual.
- Que se dispare una lectura por cada foto borrada en cada dispositivo: los avisos de borrado se agrupan.
- Cómo se deshace: revertir el PR. Las fotos borradas no se recuperan, y por eso hay confirmación.

## Cómo sabremos si funcionó

Tras una prueba o una fiesta, el anfitrión vacía las fotos en un paso y nadie más puede hacerlo. Lo mira Ismael.
