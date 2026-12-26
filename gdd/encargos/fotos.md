# Fotos de la fiesta: subir, ver y descargar entre todos

## Objetivo

Compartir con toda la sala las fotos que se hacen durante la fiesta. Cada sala tiene una sección «Fotos»:
- cualquiera que esté dentro sube fotos desde la galería o la cámara;
- todos las ven al momento;
- cualquiera descarga una o todas.

Nuevo requisito FR-041 en `docs/spec.md`. Lo aprobó Ismael el 26/12.

Diseño acordado:
- Migración `0011_fotos.sql`, que ejecuta Ismael:
  - tabla `room_photos` con `id`, `room_id`, `participant_id`, `path`, `thumb_path`, `created_at`, con lectura pública y en tiempo real como la cola;
  - bucket **privado** `fotos` en Supabase Storage, que solo acepta `image/jpeg`.
- **En el móvil, antes de subir:**
  - solo se admiten imágenes de 15 MB como máximo;
  - se reducen a 2000 px de lado como máximo, en JPEG y por debajo de 1 MB, bajando la calidad si hace falta;
  - se hace también una miniatura de 400 px para la cuadrícula;
  - al redibujar la imagen se pierden los metadatos EXIF, también la posición GPS.
- **Rutas** en `src/app/api/salas/[codigo]/fotos`, todas con la clave de servicio:
  - `POST`, en multipart con `token`, `foto` y `miniatura`: comprueba quién sube, que es JPEG por sus primeros bytes y el tamaño (foto ≤ 1 MB, miniatura ≤ 200 KB), y guarda;
  - `GET ?token=`: lista las fotos de la sala, de la más nueva a la más antigua, con enlaces firmados que caducan en 1 hora;
  - `DELETE /fotos/[id]`: borra la foto.
- **Límite por sala:** 300 fotos, para no llenar el 1 GB gratuito de Supabase.
- **Funciones nuevas** en `src/lib/fotos.ts`:
  - `medidasReducidas(ancho, alto, max)`: las medidas finales, sin agrandar ni deformar;
  - `motivoOrigenNoValido(tipo, bytes)`: si el archivo de origen no se puede subir y por qué;
  - `esJpeg(bytes)`: si los primeros bytes son de un JPEG;
  - `motivoSubidaNoValida(...)`: lo que comprueba el servidor antes de guardar;
  - `rutasFoto(salaId, fotoId)`: dónde se guardan la foto y su miniatura;
  - `nombreDescarga(codigo, n)` y `nombreZip(codigo)`.
  Firmas exactas (para los tests):
  - `MAX_LADO_FOTO = 2000`, `MAX_LADO_MINIATURA = 400`, `MAX_BYTES_ORIGEN = 15 * 1024 * 1024`, `MAX_BYTES_FOTO = 1024 * 1024`, `MAX_BYTES_MINIATURA = 200 * 1024`, `MAX_FOTOS_SALA = 300`;
  - `medidasReducidas(ancho: number, alto: number, max: number): { ancho: number; alto: number }`: enteros redondeados, mantiene la proporción y nunca agranda;
  - `motivoOrigenNoValido(tipo: string, bytes: number): string | null`: «Solo se pueden subir fotos.» si `tipo` no empieza por `image/`, y un texto que nombra «15 MB» si pasa del máximo;
  - `esJpeg(bytes: Uint8Array): boolean`: empieza por `FF D8 FF`;
  - `motivoSubidaNoValida(s: { foto: Uint8Array; miniatura: Uint8Array; fotosEnSala: number }): string | null`, que comprueba en este orden:
    1. que la sala no esté llena: con `fotosEnSala >= MAX_FOTOS_SALA`, un texto que nombra «300»;
    2. que la foto y la miniatura sean JPEG;
    3. que la foto no pase de `MAX_BYTES_FOTO`;
    4. que la miniatura no pase de `MAX_BYTES_MINIATURA`;
    5. que ninguna de las dos esté vacía.
  - `rutasFoto(salaId: string, fotoId: string): { foto: string; miniatura: string }`: `${salaId}/${fotoId}.jpg` y `${salaId}/${fotoId}-m.jpg`;
  - `nombreDescarga(codigo: string, n: number): string`: `gramola-CODIGO-001.jpg`, con el número a 3 cifras;
  - `nombreZip(codigo: string): string`: `gramola-CODIGO-fotos.zip`;
  - `puedeBorrarFoto(yo: Participante, subidaPor: string | null): boolean`.
- **Quién borra:** en `permisos.ts`, la acción `borrarCualquierFoto` (anfitrión y administradores) y `puedeBorrarFoto(yo, subidaPor)`.
- **En la sala:** la sección «Fotos» tiene:
  - «Subir fotos», que abre la galería o la cámara y admite varias a la vez;
  - una cuadrícula con la más nueva primero y quién la subió, con `textoQuienLaPuso`, que respeta «Nombres ocultos»;
  - la vista en grande, con «Descargar» y, si te deja, «Borrar»;
  - «Descargar todas», que crea un .zip en el propio navegador con la librería `fflate`.
- **Al cerrar o caducar la sala**, se borran sus fotos del bucket y de la tabla. Se borran:
  - al cerrarla;
  - cuando caduca a los 5 días, en el momento en que se detecta;
  - y, por si nadie vuelve a abrirla, al crear cualquier sala nueva se borran las fotos de las salas cerradas o caducadas.

## Qué debe ser cierto

1. **Subir y ver al momento.** Dado un invitado dentro de la sala, cuando sube dos fotos de la galería, entonces aparecen en la cuadrícula de todos en pocos segundos, la más nueva primero, con su alias, o sin él si «Nombres ocultos» está activo y quien mira es invitado.
   - Test: `motivoSubidaNoValida` acepta un JPEG de menos de 1 MB y rechaza lo que no es JPEG, la foto de más de 1 MB, la miniatura de más de 200 KB y la sala con 300 fotos.
   - A mano: dos móviles.
2. **Reducidas y sin datos ocultos.** Una foto de 4000×3000 se guarda en 2000×1500 y por debajo de 1 MB. Una de 800×600 no se agranda. Un vídeo, un PDF o una imagen de más de 15 MB no se sube y se dice por qué.
   - Test: `medidasReducidas` y `motivoOrigenNoValido`.
   - A mano: la foto descargada no lleva GPS.
3. **Descargar.** Cualquiera de la sala descarga una foto, o todas en un .zip llamado `gramola-CODIGO-fotos.zip`.
   - Test: `nombreDescarga` y `nombreZip`.
   - A mano: en el móvil y en el ordenador.
4. **Borrar.** Quien subió una foto la borra. El anfitrión y los administradores borran cualquiera. Un invitado no borra la de otro: el servidor responde 403.
   - Test: `puedeBorrarFoto` y `borrarCualquierFoto`.
5. **Solo la sala, y se van con ella.** Nadie de fuera ve ni sube fotos: sin sesión válida, 401, y el bucket es privado. Al cerrar o caducar la sala, sus fotos desaparecen.
   - Test: `rutasFoto` guarda todo bajo la carpeta de la sala, `salaId/`, para poder borrar la sala entera.
   - A mano: cerrar una sala de prueba y comprobar en Supabase que su carpeta queda vacía.

## Qué no puede pasar

- Que alguien sin sesión en la sala, o expulsado, vea, suba o borre fotos.
- Que una foto se pueda abrir con un enlace permanente: los enlaces firmados caducan.
- Que se rompan la cola, el reproductor, la escucha individual o la pantalla grande.
- Que la app falle si la migración aún no está aplicada: sin la tabla o el bucket, la sección «Fotos» dice que aún no está disponible y el resto de la sala va como siempre.
- Que se llene el almacenamiento gratuito: fotos reducidas, límite de 300 por sala y borrado al terminar la sala.
- Cómo se deshace:
  1. revertir el PR;
  2. en Supabase, `drop table if exists public.room_photos;`;
  3. vaciar y borrar el bucket `fotos` desde Storage.

## Cómo sabremos si funcionó

En una fiesta, varios invitados suben fotos desde el móvil y todos las ven al momento. Al final, cualquiera descarga las que quiere, o todas en un .zip. Cuando la sala se cierra, sus fotos ya no ocupan espacio en Supabase. Lo mira Ismael con dos o tres móviles.
