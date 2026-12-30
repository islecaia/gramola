# Plan técnico: Gramola (MVP)

Basado en `spec.md`. Este documento sí decide el CÓMO. Todo el código lo genera Claude Code a partir de prompts (bases del hackathon, punto 3.2).

## Stack

| Pieza | Elección | Por qué |
|---|---|---|
| App web | Next.js (App Router) + TypeScript + Tailwind | Un solo proyecto para el front y la API, y se despliega gratis en Vercel |
| Datos y tiempo real | Supabase (Postgres + Realtime) | La cola se actualiza en todos los móviles sin recargar (FR-007); tiene plan gratis |
| Identidad | Alias + token anónimo en `localStorage` | Sin registro ni datos personales (FR-002, FR-003, FR-020) |
| Música | Reproductor embebido de YouTube (IFrame API) solo en el dispositivo reproductor | Gratis y oficial |
| Búsqueda | YouTube Data API v3 (`search.list` + `videos.list` para la duración), llamada desde el servidor | La clave no se expone; hay caché de búsquedas para ahorrar cuota (unas 100 búsquedas al día) |
| Detección de estilo | 1) Género del catálogo de Apple Music (iTunes Search API, gratis y sin clave) mapeado a los estilos de la sala → 2) si iTunes no la encuentra o falla, clasificación con Claude Haiku a partir del título y el canal → 3) «Otros» | Cumple FR-025 (automático y corregible). Cambio del 17/12: iTunes sustituye a Last.fm (no necesita clave) |
| QR | Librería `qrcode` en el cliente | Sin servicios externos |
| Despliegue | Vercel (app) + Supabase (BD) | Requisito del entregable 2 |

## Modelo de datos (Supabase)

- `rooms`: id, code (6 letras), name, cooldown_mode (`minutes` / `permanent`), cooldown_minutes (60), style_mode (bool), block_size (5), player_participant_id, player_device_id, player_seen_at, status (`active` / `closed`), last_activity_at, created_at
- `participants`: id, room_id, alias (único por sala), role (`host` / `admin` / `guest`), last_seen_at. El anfitrión es el participante con rol `host`.
- `participant_tokens`: participant_id, token_hash (SHA-256 del token anónimo). El navegador no puede leer esta tabla.
- `styles`: id, room_id, name, position
- `queue_items`: id, room_id, youtube_id, title, channel, duration_s, thumbnail, style_id, added_by, added_at, status (`queued` / `playing` / `played` / `skipped` / `removed`), started_at, played_at, skip_reason, position
- Reglas en el servidor (rutas API o funciones de Postgres), no en el cliente: duplicados (FR-010), bloqueo (FR-011/012), duración máxima de la sala (FR-021), permisos por rol (FR-015 a FR-018) y el orden por bloques de estilo (FR-028).
- Seguridad: el navegador (clave `anon`) solo lee `rooms`, `participants`, `styles` y `queue_items` (RLS) y recibe sus cambios por Realtime. Todas las escrituras pasan por rutas API (`src/app/api/`) con la clave `service_role`, que comprueban el token del participante.
- Esquema en `supabase/migrations/` (se aplica en el SQL Editor de Supabase). Un índice único parcial impide duplicados en la cola incluso si dos personas añaden a la vez.
- Caducidad (FR-023): una sala con más de 5 días sin actividad (`last_activity_at`) se cierra la primera vez que alguien la pide (`buscarSalaActiva`, en todas las rutas API). Así no hace falta una tarea programada (Vercel Cron) ni un secreto más; para quien abre el enlace el resultado es el mismo: «Esta sala no existe o ha terminado». (Cambio del 16/12, tarea 7.)

## Búsqueda y cola (tarea 3)

- `POST /api/salas/[codigo]/buscar` { token, q }: solo para participantes de la sala (protege la cuota). Hace `search.list` (12 resultados, solo vídeos embebibles) y `videos.list` para la duración. Caché en memoria de 6 h por búsqueda. Si `q` es un enlace de YouTube (watch, youtu.be, shorts, embed, music), devuelve ese vídeo.
- `POST /api/salas/[codigo]/cola` { token, youtubeId }: el servidor vuelve a pedir los datos del vídeo a YouTube (no se fía del navegador), rechaza los de más de 10 min y los directos, e inserta al final de la cola. Un duplicado (índice único) devuelve 409 «Ya está en la cola (posición N)».
- `DELETE /api/salas/[codigo]/cola/[id]` { token }: el invitado quita solo las suyas; anfitrión y admin, cualquiera. Marca la canción como `removed`.
- Sin `YOUTUBE_API_KEY` o sin cuota, la búsqueda responde 503 con un mensaje claro y se puede pegar un enlace: sus datos salen de oEmbed de YouTube (gratis, sin duración; se guarda 0 = duración desconocida).
- El navegador lee la cola (`playing` + `queued`, por `position`) con la clave anon y se suscribe por Realtime a `queue_items` de la sala; ante cualquier cambio vuelve a leer. Si se pierde la conexión, muestra «Reconectando…».
- Interfaz: la búsqueda es una sección dentro de la sala (debajo de «Sonando ahora» y encima de la cola), no una pantalla aparte. Tiene un campo «Artista, canción o enlace», un botón «Buscar» y, debajo, los resultados con su botón «Añadir». Si se pega un enlace, aparece ese vídeo con su botón «Añadir». Con resultados o un aviso a la vista aparece «Cerrar búsqueda» (arriba y, si la lista es larga, también al final; o la tecla Escape), que oculta los resultados y vacía el campo para volver a ver la cola. (Cambios pedidos tras probar la tarea 3 el 15/12.)
- El bloqueo «Ya sonó» queda para la tarea 5.

## Reproductor (tarea 4)

- Migración `supabase/migrations/0002_reproductor.sql`: `queue_items.started_at` y `skip_reason`; `rooms.player_device_id` y `player_seen_at`.
- Un solo reproductor por sala (FR-022): lo es un dispositivo concreto (identificador aleatorio por pestaña en `sessionStorage`, sobrevive a recargar) de un anfitrión o admin. Late cada 30 s; si pasa 90 s sin latir, otro puede tomarlo. Si hay uno activo, a un admin se le dice dónde suena; el anfitrión puede «Pasar el reproductor aquí».
- `POST /api/salas/[codigo]/reproductor` { token, dispositivo, accion }: `tomar` (con `forzar` solo el anfitrión), `soltar`, `latido`, `siguiente` { terminada?, motivo? } y `posicion` { cancion, segundos, pausada }. `siguiente` cierra la canción que sonaba (`played`, o `skipped` con motivo) y pone a sonar la primera `queued` por `position` (orden de llegada, FR-008). El índice «una sonando por sala» evita dos a la vez. Solo el dispositivo reproductor puede llamarla.
- El reproductor usa la YouTube IFrame API: al terminar un vídeo (`ENDED`) pide la siguiente; si YouTube da error (100, 101, 150…) la salta con su motivo (FR-009) y la cola muestra «Se saltó «…» porque no se puede reproducir». Si no suena nada y hay cola, pide la primera. Con la cola vacía muestra «Añade una canción».
- Al recargar la página del reproductor (o al tomarlo otro dispositivo) se retoma la canción por donde iba (`started_at`). Si por el tiempo transcurrido ya tendría que haber terminado (no había reproductor), se marca como sonada y empieza la siguiente, en vez de volver a empezarla. Un vigilante comprueba cada segundo el estado del vídeo: si hay canción y lleva 2 s sin sonar (sin empezar, preparada o en pausa, sea porque el navegador no deja sonar sin un toque o porque alguien la pausó en el propio vídeo), aparece encima «Pulsa para que empiece a sonar»; al pulsar sigue desde el segundo que marca la cola.
- El vídeo real manda sobre la barra: cuando el vigilante detecta el vídeo parado, el reproductor envía una sola vez `posicion` { cancion, segundos, pausada: true } con el segundo exacto del vídeo; al volver a sonar, otra vez con `pausada: false`. El servidor pone `started_at` = ahora − segundos y, mientras está parada, usa `played_at` (que en una canción `playing` no se usa para nada más) como marca de pausa: la barra de «Sonando ahora» de todos se queda fija en `played_at − started_at`, sin avanzar ni saltar. Al reanudar, `played_at` vuelve a null y la barra sigue desde ese segundo. Una canción parada no se da por terminada. No hace falta columna nueva.
- «Sonando ahora» para todos: título, canal, quién la puso y barra de progreso calculada con `started_at` y la duración (sin pausa todavía: pausar y saltar a mano son la tarea 7).

## Reglas de la cola (tarea 5)

- Sin duplicados (FR-010): índice único parcial en `queue_items` (`queued` o `playing`); el servidor responde 409 «Ya está en la cola (posición N)» o «Ya está sonando».
- Duración máxima (FR-021): por sala, en `rooms.max_duration_min` (1–180, 10 por defecto; null = sin límite; migración 0006, que también quita el tope fijo `duration_s` ≤ 600 de `queue_items`). El servidor la lee con `leerDuracionMaxima` (si falta la columna, 10) y rechaza al añadir, en «Otra vez» y al importar; el buscador marca los resultados con el mismo límite (`motivoNoAnadible(duración, maxMin)`). Se cambia con `PATCH /api/salas/[codigo]` `{ token, duracionMaximaMin }`. Los directos nunca se pueden añadir.
- Bloqueo tras sonar (FR-011, FR-012), en `src/lib/bloqueo.ts`: con `cooldown_mode = minutes`, una canción que sonó (`played`) hace menos de `cooldown_minutes` (60 por defecto; 0 = sin bloqueo) se rechaza con «Ya sonó, podrás volver a ponerla en X min»; con `permanent`, «Ya sonó en esta sala y no se puede volver a poner». Las que se saltaron por error no cuentan. Se comprueba al añadir, antes de pedir datos a YouTube.
- En la búsqueda (HU5 escenario 4), el servidor marca cada resultado bloqueado (`yaSono`: «Ya sonó · disponible en 42 min») y la pantalla lo muestra con candado y sin botón «Añadir», igual que los que ya están en la cola o duran más de 10 min.
- Cambiar el tipo y el tiempo de bloqueo en pantalla es la tarea 7 (ajustes). Sin cambios de esquema: las columnas ya existían.

## Saltar y «Ya sonaron» (adelantado de la tarea 7, 15/12)

- Saltar (FR-017): acción `saltar` { cancion } en `POST /api/salas/[codigo]/reproductor`, solo anfitrión y admins, desde cualquier dispositivo. Marca la canción como `skipped` con `skip_reason = 'manual'` y pone a sonar la siguiente; el dispositivo reproductor se entera por Realtime y carga el vídeo nuevo. Una saltada a mano no bloquea (solo cuentan las `played`) ni muestra el aviso de «no se puede reproducir».
- Botón «Saltar canción» en «Sonando ahora», solo para anfitrión y admins.
- «Ya sonaron» (HU10, FR-030): sección plegable para todos debajo de la cola, con las últimas 50 canciones `played` o `skipped` por `played_at` descendente: título, quién la puso, hora y «saltada». Se lee junto con la cola y se actualiza con el mismo canal de Realtime.

## Pantalla grande (tarea 6)

- Solo en el dispositivo reproductor (anfitrión o admin): botón «Pantalla grande» bajo el vídeo (HU6, FR-013).
- El vídeo de YouTube no se mueve ni se vuelve a crear: solo cambia el aspecto del contenedor que lo envuelve (pasa a ocupar toda la ventana) y ese contenedor se pone a pantalla completa con la Fullscreen API. Así entrar y salir no corta la música. En navegadores sin Fullscreen API (iPhone) se queda ocupando toda la ventana.
- Encima del vídeo (en el móvil en vertical con franja, debajo): «Sonando ahora», título grande, canal, quién la puso y barra de progreso. A la izquierda (FR-055, 29/12; antes a la derecha): «Escanea y pon tu canción» con el QR del enlace de la sala, el código y las 3 siguientes con quién las puso. Todo sale de la misma cola en directo (Realtime).
- Cola vacía: «Añade una canción» en lugar del vídeo, junto al QR.
- En el móvil (FR-056, 29/12), con dos variantes propias de Tailwind en `globals.css`: `vertical-movil` (vertical y menos de 768 px de ancho: vídeo arriba a todo lo ancho, que crece con el alto que sobra y como mínimo mide min(56,25vw, 26vh); «Sonando ahora» va debajo del vídeo y la franja debajo de todo) y `horizontal-bajo` (horizontal y 500 px de alto o menos: franja compacta). En las dos, el QR va a la izquierda del título y del código y «Sonando ahora» es más pequeño. El iframe de YouTube lleva `block size-full` para llenar siempre su caja, y un `ResizeObserver` le pasa el tamaño con `setSize` (también en `onReady`).
- Salir: botón «Salir» al pie de la franja (sin franja, arriba a la derecha) o Escape (también al salir de la pantalla completa del navegador).
- FR-058 (29/12): ↺ y 🔁 en «Sonando ahora» (SalaCliente), acciones «reiniciar» y «repetir» de la ruta del reproductor con el permiso de «saltar». ↺: `reiniciarCancion` pone `started_at = ahora` y `played_at = null` a la que suena. 🔁: `marcarRepetir` pone `skip_reason = "repetir"` (`MARCA_REPETIR`) en la que suena, porque el índice `queue_items_no_dup_idx` no deja meter una copia en la cola; `pasarALaSiguiente` solo la cierra si no tiene la marca y, si la tiene, la reinicia una vez quitándola. El reproductor salta al segundo nuevo cuando cambia `started_at` de la misma canción (más de 3 s de diferencia o vídeo terminado).

## Roles, ajustes y cerrar sala (tarea 7, 16/12)

- Sin cambios de esquema: `participants.role`, `rooms.cooldown_mode`, `cooldown_minutes` y `status` ya existían.
- `PATCH /api/salas/[codigo]/participantes/[id]` { token, rol }: «Hacer admin» (`admin`) lo pueden hacer el anfitrión y los admins, solo a un invitado; «Quitar admin» (`guest`) solo el anfitrión, solo a un admin (FR-016, decisiones 1 y 7). Al anfitrión no se le cambia el rol. El cambio solo se aplica si el participante sigue con el rol comprobado.
- `PATCH /api/salas/[codigo]` { token, modoBloqueo, minutosBloqueo }: ajustes del bloqueo tras sonar (HU8, FR-012), anfitrión y admins. Fuera de 0–240 responde «El bloqueo tras sonar tiene que estar entre 0 y 240 minutos.». Se aplica a las nuevas peticiones porque `bloqueo.ts` ya lee la sala en cada una.
- `DELETE /api/salas/[codigo]` { token }: cerrar la sala, solo el anfitrión (FR-023). Pone `status = 'closed'` y suelta el reproductor.
- Todos los permisos se comprueban en el servidor con el rol que hay en la base de datos en ese momento, no con el que recuerda el navegador. El navegador sigue sin poder escribir (RLS).
- En directo para todos (Realtime): la lista de participantes con su rol (FR-019), el propio rol (si te hacen admin aparecen al momento los controles; si te lo quitan, desaparecen), los ajustes y el cierre: con la sala cerrada todos pasan a «Esta sala no existe o ha terminado».
- Interfaz «Gestionar sala» (diseño, pantalla 4), plegable, con dos pestañas:
  - Participantes: inicial con color, alias («(tú)»), rol (Anfitrión en rosa, Admin en ámbar, Invitado en gris) y los botones «Hacer admin» / «Quitar admin» solo a quien puede usarlos.
  - Ajustes: «Por tiempo» / «Definitivo», minutos con campo numérico (0 a 240) y deslizador (de 5 en 5), texto de la regla y «Guardar». Un invitado ve la regla sin poder cambiarla (HU8 escenario 3). Al final, solo para el anfitrión, «Cerrar sala» con confirmación.
  - Para un invitado se titula «Participantes y reglas».
- Dónde: en el ordenador, en la columna izquierda debajo del reproductor; en el móvil, debajo del buscador y de «Fotos» e «Invitar», antes de «Sonando ahora» (FR-053, 29/12).
- Pendiente de FR-017 (no entra en esta tarea): reordenar la cola y pausar/reanudar. Reordenar se hizo el 17/12 (ver «Reordenar la cola»).

## Sala en el ordenador (16/12)

- En el móvil la sala es una sola columna (máx. 448 px). Desde 1024 px de ancho (`lg`) pasa a dos columnas en un contenedor de hasta 1152 px (`max-w-6xl`), con el mismo tema:
  - Izquierda, más ancha (3/5): la sala y el reproductor: cabecera (nombre, código, Invitar), vídeo con «Pantalla grande» y «Dejar de reproducir», y «Gestionar sala» (tarea 7).
  - Derecha (2/5): todo lo de las canciones: arriba del todo «Sonando ahora» con «Saltar canción», y debajo el buscador, «A continuación» con sus avisos y «Ya sonaron».
- El orden en el móvil (FR-053): cabecera, buscador, Fotos e Invitar, «Gestionar sala», aviso de conexión, reproductor, sonando ahora, cola y ya sonaron. Las dos columnas son `contents` en el móvil y el orden lo dan clases `order` negativas (lo demás queda en 0, en el orden del DOM); en `lg` se quitan con `lg:order-none`.

## Calidad: tests e integración continua (17/12)

- Primer paso de la refactorización. Los tests se ponen antes de tocar el código, para que vigilen que nada cambia de comportamiento.
- **Vitest** (`npm test`) prueba la lógica pura que no necesita claves: enlaces de YouTube y duraciones, formato de tiempos, códigos y tokens de sala, la barra de «Sonando ahora» (`segundoActual`), los motivos de error del reproductor, el bloqueo tras sonar y, en `api.ts`, la caducidad de 5 días y la autenticación por hash del token.
- Las consultas a Supabase se prueban con un cliente falso (`src/test/supabase-falso.ts`) que apunta cada consulta y devuelve lo que pide el test.
- Los tests viven junto al código (`src/lib/*.test.ts`) y citan la historia o el requisito que protegen.
- **GitHub Actions** (`.github/workflows/ci.yml`) ejecuta en cada PR: lint, tipos (`next typegen` + `tsc`), tests y build. No necesita claves.
- Siguientes pasos de la refactorización (informe del 17/12): helper común para las rutas API, permisos y reglas de la cola compartidos entre cliente y servidor, cliente de API único, hook de tiempo real genérico y componentes de menos de 200 líneas.

## Forma de trabajo: Gate-Driven Development (24/12)

- Desde el 24/12 los cambios siguen [docs/gdd.md](gdd.md): lo que debe ser cierto se escribe y se aprueba antes de construir, y lo comprueban puertas que quien construye no debe tocar.
- Zonas en `gdd/zonas.json`, encargos en `gdd/encargos/`, puerta propia en `gdd/sello.mjs` (reglas en `gdd/reglas-sello.mjs`) con su examen (`npm run test:puertas`) y agentes `comprobador` y `vigilante` en `.claude/agents/`.
- `.github/workflows/sello.yml` usa el evento `pull_request`, con el script y las zonas de `main`, y solo lee git. El propio `sello.yml` sale del PR: si un PR lo cambia, podría saltarse la puerta, así que esos cambios se miran con lupa (ver «Lo que todavía no garantiza» en `docs/gdd.md`). La primera versión usaba `pull_request_target` y no arrancaba: GitHub lo bloquea por defecto en los repositorios públicos desde el 2/12/2026.
- Desde el 25/12 `main` está protegida con una regla de GitHub, sin excepciones: solo se entra por PR y con `sello` y `comprobar` en verde.
- Fallos que salieron al montarlo:
  - El sello no arrancaba en GitHub. Lo descubrió un PR de prueba (25) y se arregló en el PR 26.
  - Con versiones antiguas de Node 22 no comprobaba nada y terminaba bien. Se vio en el PC de Ismael y se arregló en el mismo PR: ahora siempre comprueba e imprime.
- Visto funcionar en el PR 26: el sello lo rechazó sin la etiqueta `rojo-aprobado` y se abrió cuando Ismael la puso.

## Refactor del servidor (17/12)

- Segundo paso de la refactorización. No cambia el comportamiento: mismos mensajes, códigos HTTP y consultas.
- `lib/api.ts`: `abrirSala(codigo)` hace el arranque de todas las rutas de una sala (Supabase configurado, código válido, sala activa) y `abrirSalaConSesion(request, codigo)` añade leer el cuerpo (`leerCuerpo`) y autenticar el token. Devuelven los datos o la respuesta de error lista. `unirse` reutiliza `autenticar` y `marcarActividad`.
- `lib/permisos.ts`: una sola tabla de quién puede qué (`puede(rol, accion)`, `puedeQuitarCancion`, `motivoNoCambiarRol`). La usan las rutas y también la interfaz para mostrar u ocultar botones, así no pueden dejar de coincidir.
- `lib/reglas-cola.ts`: qué no se puede añadir (más de 10 min, directos) con su texto corto y su mensaje, y la validación de los minutos de bloqueo (0–240). Lo comparten el buscador, «Gestionar sala» y las rutas.
- `lib/reproductor.ts`: la lógica del reproductor sacada de la ruta (quién está activo, mensaje de ocupado, posición y pausa, pasar a la siguiente canción).
- Tests nuevos para permisos, reglas de la cola, reproductor y las ayudas de rutas (130 en total).
- Pendiente (opcional, si hay tiempo): cliente de API único en el navegador, hook de tiempo real genérico, componentes más pequeños y tipos generados de Supabase.

## Modo por estilos (tarea 8, 17/12)

- **Detección** (`lib/deteccion-estilo.ts`, solo servidor), al añadir con el modo activo:
  1. Se limpia el título de YouTube (fuera «(Official Video)», «[Lyrics]», «ft. …», «| Canal», emojis) y se separa en artista y canción («Artista - Canción»; si no hay guion, el artista sale del canal sin «- Topic» ni «VEVO»).
  2. **iTunes Search API** (`itunes.apple.com/search?term=…&entity=song&limit=3&country=ES`, campo `primaryGenreName`). Su género se mapea a los estilos de la sala (`mapearGenero`): nombre igual, luego familias en orden de prioridad (Latin/Latina/Reggaeton/Urbano/Salsa… → Latino antes que Pop; Electronic/Dance/House → Electrónica; Rock/Alternative/Metal/Indie → Rock; Pop), y si la sala tiene estilos propios, por nombre. Un género que no encaja en ninguno (p. ej. «Banda sonora») → «Otros».
  3. Si iTunes no la encuentra o falla: **Claude Haiku** (`claude-haiku-5-5`, SDK oficial `@anthropic-ai/sdk`, salida JSON con `enum` de los estilos de la sala, esfuerzo bajo), solo si hay `ANTHROPIC_API_KEY`.
  4. Si no: «Otros». La detección nunca rompe el añadir.
  - iTunes admite unas 20 peticiones por minuto: caché en memoria por `youtube_id` (1000 vídeos) y, si responde 403/429, un minuto sin preguntarle.
- **Corrección** (FR-025b, FR-029): `PATCH /api/salas/[codigo]/cola/[id]` con `{ token, estiloId }`. Quien añadió la canción corrige su estilo; anfitrión y admins, el de cualquiera (`puedeCambiarEstilo`, permiso `cambiarEstilo`). La canción entra directamente con el estilo detectado, sin confirmar, y el buscador solo dice ««título» añadida» (decisión de Ismael, 17/12: fuera la fila «Estilo detectado · ¿No es? Cambiar» de la pantalla 3). El estilo se corrige con el selector de cada canción en la cola; el cambio la recoloca en su bloque.
- **Rotación** (`lib/estilos.ts`, pura y con tests): `ordenarPorBloques(cola, estilos, N, turno)`. El turno (estilo del bloque en curso y cuántas suyas han sonado) no se guarda: se deduce de lo último que sonó (`turnoActual`: la que suena y las sonadas o saltadas, de la más reciente a la más antigua; las seguidas del mismo estilo son el bloque en curso). Sin migración nueva: el esquema ya tenía `styles`, `style_mode`, `block_size` y `style_id`.
  - El servidor elige la siguiente con eso (`primeraEnCola` en `lib/modo-estilos.ts`, usada por `pasarALaSiguiente`) y la interfaz enseña la cola con el mismo cálculo, agrupada por bloques (escenario 8), así lo que se ve es lo que suena. Las «próximas 3» de la pantalla grande y las posiciones del buscador usan ese orden.
  - Canciones sin estilo o con un estilo borrado → «Otros». Al activar el modo, las que ya esperaban se clasifican después de responder (`after` de Next.js, como mucho 15; el resto a «Otros»).
- **Ajustes** (FR-024, FR-026, FR-027): pestaña «Estilos» en «Gestionar sala» (pantalla 6): interruptor, canciones por bloque (1–20, botones − y +), añadir y quitar estilos (máx. 12; «Otros» no se puede quitar) y «Así sonará». Ruta `PATCH /api/salas/[codigo]/estilos` con `{ token, activo?, tamanoBloque?, estilos? }`. Al quitar un estilo, sus canciones pasan a «Otros».

## Reordenar la cola (FR-017, 17/12)

- Siempre activo, sin botón ni modo aparte: anfitrión y admins (permiso `reordenar`) pueden arrastrar cualquier fila o cabecera de grupo cuando hay 2 canciones o más. Los invitados no ven el asa ni pueden arrastrar. La X y el selector de estilo siguen ahí y funcionan con un clic o una tecla normal: el arrastre no empieza sobre botones ni selects, con el ratón hace falta mover 4 px, y con teclado solo se coge con espacio o Intro sobre la propia fila.
- Arrastre con `@dnd-kit/core` + `@dnd-kit/sortable` (`components/ListaCola.tsx`). Un sensor de puntero propio decide cómo empieza: con el ratón, pulsar en cualquier parte de la fila o de la cabecera y mover 4 px; en el móvil, solo desde el asa ≡ (44 px, `touch-action: none`), para que deslizar el dedo por la lista siga desplazando la página. Teclado: Tab hasta la fila, espacio para coger, flechas, espacio para soltar, Escape cancela; con avisos en español para lector de pantalla. Las flechas de subir/bajar de la primera versión se quitaron.
- Canciones: solo se sueltan dentro de su bloque. Al soltar, `vecinasAlSoltar` (`lib/reglas-cola.ts`, con tests) dice entre qué dos canciones queda —con el modo por estilos, entre dos de su mismo estilo, que es el orden que cuenta dentro de los bloques—, y `PATCH /api/salas/[codigo]/cola/[id]` con `{ token, colocar: { despuesDe, antesDe } }` le da una `position` entre las de esas dos (`posicionEntre`; `position` es numérica, así que no hay que renumerar). Si una vecina ya no está en la cola, 409 «La cola ha cambiado».
- Grupos de estilo (cambiado el 23/12, ver «Estilos por orden de llegada»): se arrastra la cabecera de cada grupo en su primera aparición (no el del estilo que está sonando, que se completa primero, FR-028). Antes, `rotacionTrasMoverGrupos` (`lib/estilos.ts`, con tests) convierte el orden soltado en la rotación nueva —el estilo del turno pasa detrás de los movidos para que la cola empiece por el primero— y se guarda con la misma ruta que «Gestionar sala → Estilos» (`PATCH /api/salas/[codigo]/estilos`).
- Lo soltado se ve al momento (estado optimista) hasta que llega la cola nueva por Realtime (cambios en `queue_items` y `styles`), que es lo que ven los demás.

## Pulido y estados de error (tarea 9, 23/12)

- Páginas propias en español: `app/not-found.tsx` (cualquier dirección que no existe, con «Ir al inicio»), `app/error.tsx` (error inesperado en una pantalla, con «Reintentar» —la prop `retry` de Next 16, que vuelve a pedir el segmento— e «Ir al inicio») y `app/global-error.tsx` (error en el propio layout; lleva sus estilos en línea porque sustituye al documento entero).
- Conexión (`lib/useConexion.ts`): `useSinRed` lee `navigator.onLine` con `useSyncExternalStore` y la sala muestra «Sin conexión. Cuando vuelva, la cola se pondrá al día sola.»; si hay red pero se cae el tiempo real, «Reconectando…» como antes. `usePonerseAlDia` vuelve a leer cola, sala, participantes, estilos y reproductor al recuperar la red y al volver a mostrar la pantalla (con el móvil bloqueado el navegador corta el tiempo real y se pierden cambios).
- Sin variables obligatorias de Supabase, las rutas API responden 503 «La base de datos aún no está configurada…» y la sala muestra ese texto en vez de una pantalla en blanco. Comprobado con `next build` + `next start` sin `SUPABASE_SERVICE_ROLE_KEY` y sin `ANTHROPIC_API_KEY` (opcional: sin ella la detección de estilo usa solo iTunes).
- Despliegue (23/12): proyecto `gramola` en Vercel conectado a `islecaia/gramola` (rama `main`), en https://gramola-nu.vercel.app. Variables en Vercel: las 4 obligatorias de `.env.example`; `ANTHROPIC_API_KEY` sin poner (es opcional). Cada fusión en `main` vuelve a desplegar sola.
- Dominio propio (26/12): https://gramola.isleca.com (subdominio de `isleca.com`, registro CNAME en Namecheap hacia Vercel). La dirección https://gramola-nu.vercel.app sigue funcionando. El QR y los enlaces de invitación usan la dirección desde la que se abre la app, así que no hubo que tocar código.
- Móvil (360 px): el campo del código en el inicio empujaba «Entrar» fuera de la pantalla; ahora el campo encoge (`min-w-0`) y el botón no.
- Repaso con una sala de prueba a 375 px (cerrada al acabar):
  - Cola: el título ocupa hasta 2 líneas en vez de cortarse en una. Con el modo por estilos el selector de estilo va debajo del título, junto a quién la puso, y en el móvil se quita la miniatura; si no, el título no cabía junto al selector, la X y el asa.
  - Gestionar sala: la pestaña «Participantes» pasa a «Personas» (se cortaba). En «Estilos», el número de canciones va debajo del nombre (los nombres se cortaban) y el campo de estilo nuevo dice solo «Nuevo estilo».
  - Buscador: el texto de ayuda pasa a «Canción o artista» (se cortaba; el título ya dice que se puede pegar un enlace).
  - Pantalla grande: en una tele de 720p no cabía la tercera canción de «A continuación». El QR, los textos y los espacios de la columna derecha se ajustan ahora a la altura de la pantalla (`vh`, `clamp`); comprobado a 1280×720 y 1920×1080.

## App más rápida (23/12)

Medido en https://gramola-nu.vercel.app antes del cambio: la portada tarda unos 0,45 s en llegar, pero cada llamada a la API (entrar, buscar, añadir) tarda 0,8 a 1,4 s. La causa principal: las funciones de Vercel corrían en Washington (`iad1`, por defecto) y Supabase está en Irlanda (`eu-west-1`), así que cada consulta a la base de datos cruzaba el Atlántico (unos 80 ms ida y vuelta) y una búsqueda hacía 4 consultas seguidas.

- Región: `vercel.json` fija las funciones en Dublín (`"regions": ["dub1"]`), junto a Supabase. (`preferredRegion` está obsoleto en Next 16 y en Vercel solo acepta `auto`/`global`/`home`.) En el plan Hobby se permite una región.
- Menos esperas en serie en el servidor:
  - `abrirSalaConSesion` y `/unirse` buscan la sala y el token a la vez y después comprueban que el token es de esa sala (antes, uno detrás de otro).
  - `/buscar` pide los ajustes de bloqueo de la sala mientras YouTube responde (`bloqueosTrasSonar` acepta los ajustes ya pedidos).
  - `POST /cola` pide a la vez el bloqueo, los datos del vídeo y el modo por estilos. Comprobar el vídeo cuesta 1 unidad de cuota aunque luego esté bloqueado.
  - `marcarActividad` se hace con `after()`, después de responder.
  - La caché de búsquedas en memoria (6 h) ya existía.
- Menos JavaScript al entrar en la sala: «Invitar», el reproductor y «Gestionar sala» se cargan aparte (`next/dynamic`) y la librería del QR solo al abrir «Invitar» o la pantalla grande. La sala pasa de unos 299 KB a 281 KB comprimidos.
- Volver a una sala en la que ya estabas es instantáneo: la sesión guardada en el dispositivo incluye la sala y se pinta al momento mientras el token se comprueba por detrás. Si la sala ha terminado o el token ya no vale, la pantalla cambia sola; sin red, se sigue en la sala con el aviso «Sin conexión».
- `npm run dev` siempre será lento (compila cada pantalla la primera vez); la velocidad real se mide en Vercel.

## Estilos por orden de llegada (23/12)

Ismael pidió que, tras un bloque, suene el estilo de la siguiente canción de la cola en vez de seguir un orden de rotación fijo (FR-028, HU9).

- `ordenarPorBloques` (`lib/estilos.ts`, lo usan el servidor al pasar de canción, la cola en pantalla, las 3 siguientes de la pantalla grande, «Ya está en la cola (posición N)» y «Así sonará»): el primer bloque es del estilo de la primera canción; tras cada bloque, el de la siguiente canción de otro estilo; si solo quedan del mismo, sigue con ellas. El bloque a medias (`turnoActual`) se completa primero, como antes.
- La posición de los estilos en la sala ya no ordena nada: solo ordena la lista y da el color. En «Gestionar sala → Estilos» se quitan las flechas y «Orden de rotación» pasa a «Estilos de la sala»; «Así sonará» enseña los próximos bloques.
- Arrastrar un grupo en la cola ya no cambia la rotación: guarda la cola entera en el orden nuevo (`colaTrasMoverGrupos` + `PATCH /api/salas/[codigo]/cola` con `{ token, orden }`, que reparte las `position` de ahora con `posicionesReordenadas`; 409 si la cola cambió entretanto). Con ese orden, `ordenarPorBloques` da los grupos tal como se soltaron. El bloque a medias del turno se queda primero y no se arrastra.
- «Ya está en la cola (posición N)» al añadir usa el orden en que va a sonar (`ordenEnCola` en el servidor).

## Estilos no admitidos (HU11, FR-031, 23/12)

- Migración `supabase/migrations/0003_estilos_no_admitidos.sql`: `styles.excluded boolean not null default false`. Compatible hacia atrás (la versión anterior no la lee). Hay que ejecutarla en el SQL Editor de Supabase antes de desplegar este cambio.
- Ajustes: en «Gestionar sala → Estilos», cada estilo (menos «Otros») tiene un botón «No admitir» / «Admitir». Se guarda con la lista (`PATCH /api/salas/[codigo]/estilos`, `estilos: [{ id, nombre, excluido }]`; `validarListaEstilos` no deja excluir «Otros»). Al guardar, las canciones que esperan con un estilo no admitido pasan a `removed`; antes de guardar se avisa de cuáles saldrán.
- Al añadir (`POST /cola`): si la sala tiene algún estilo no admitido, se detecta el estilo aunque el modo por estilos esté apagado. Si sale uno no admitido, 422 «En esta sala no se admite X» (`avisoEstiloNoAdmitido`). Anfitrión y admins ven «Añadirla igualmente» (`admitir: true`): entra como «Otros», porque lo normal es que la detección se haya equivocado.
- El selector de estilo de la cola no ofrece estilos no admitidos y `PATCH /cola/[id]` los rechaza.

## Expulsar (HU12, FR-032, 23/12)

- Migración `supabase/migrations/0004_expulsar.sql`: `participants.expelled_at` y `participants.expelled_until` (timestamptz, null). Expulsado = `expelled_at` puesto y `expelled_until` null (sin límite) o en el futuro. Compatible hacia atrás; hay que ejecutarla en el SQL Editor antes de desplegar.
- Reglas en `lib/expulsion.ts` (minutos de 1 a 1440 que se escriben en un campo con − y +, por defecto 15, o «Sin límite»; el servidor lo valida con `validarDuracionExpulsion`; `expulsionVigente`, texto del aviso) y `motivoNoExpulsar` en `lib/permisos.ts`: el anfitrión expulsa a invitados y admins; un admin, solo a invitados. Decisión: el anfitrión sí puede expulsar a un admin, igual que es el único que le quita el permiso.
- `PATCH /api/salas/[codigo]/participantes/[id]` con `{ token, expulsar: { minutos } }` o `{ token, readmitir: true }`. Al expulsar, sus canciones `queued` pasan a `removed` (decisión de Ismael).
- Todas las rutas con sesión pasan por `abrirSalaConSesion`, que devuelve 403 `{ expulsado, hasta }` si la expulsión sigue; `/unirse` igual al volver con el token, y borra una expulsión ya acabada.
- En directo: `useParticipantes` ya escucha `participants` por Realtime; si mi fila pasa a expulsada, la sala cambia a la pantalla «Un administrador te ha sacado de esta sala». El dispositivo guarda la expulsión en `localStorage` (`gramola:expulsion:CODIGO`) para no dejar entrar con otro alias desde el mismo navegador mientras dure.
- La pantalla del expulsado escucha su fila de `participants` (Realtime, y además la lee cada 20 s por si Realtime falla): al readmitirle, o al acabar el tiempo, vuelve a entrar sola con su token, sin recargar. Si el navegador no tiene sesión (intentó entrar con otro alias), al acabar el tiempo recarga y pide alias.
- «Personas» separa «Sacados de la sala» (con «Readmitir»); el contador «N en la sala» no los cuenta.

## Otra vez (HU13, FR-033, 23/12)

- «Ya sonaron» pasa a `components/YaSonaron.tsx`. Cada canción lleva «Otra vez», que hace el mismo `POST /api/salas/[codigo]/cola` que el buscador (con su `youtube_id`, que ahora lee `useCola`): mismas reglas de duplicados, duración y estilos no admitidos.
- La regla de bloqueo tras sonar se separa en una función pura, `calcularBloqueos` (`lib/bloqueo.ts`), que usan el servidor y la lista para apagar el botón con el motivo (`etiquetaBloqueo`), con lo que ya se tiene en el navegador (ajustes de la sala e historial).
- Nueva acción `saltarBloqueo` (anfitrión y admins): con `saltarBloqueo: true`, el `POST /cola` deja pasar una canción bloqueada; a los invitados se les sigue respondiendo 409.

## «Siguiente» junto al vídeo y en la pantalla grande (FR-017, 23/12)

- `PanelReproductor` recibe `onSaltar` y `saltando` de la sala (la misma función que «Saltar canción»: `POST /reproductor` con `accion: "saltar"`, solo anfitrión y admins). Pinta «Siguiente» ⏭ al lado de «Pantalla grande» y, en la pantalla grande, abajo de la franja del QR junto a «Salir» (así no tapan el vídeo; la lista «A continuación» cede sitio en pantallas bajas).

## Ocultar la franja de la pantalla grande (HU6 escenario 4, FR-034, 24/12)

- Migración `supabase/migrations/0005_ocultar_franja.sql`: `rooms.show_sidebar boolean not null default true`. Compatible hacia atrás; hay que ejecutarla en el SQL Editor antes de desplegar.
- Gestionar sala → Ajustes: interruptor «QR y lista en la pantalla grande» (anfitrión y admins). Se guarda al pulsar con `PATCH /api/salas/[codigo]` `{ token, mostrarFranja }`; `useAjustesSala` ya escucha `rooms` por Realtime, así que la tele cambia al momento.
- `PanelReproductor` recibe `mostrarFranja`. Sin franja, el contenedor del vídeo ocupa toda la pantalla (el iframe de YouTube encaja el vídeo sin estirarlo) y «Siguiente» y «Salir» quedan arriba a la derecha, pequeños y semitransparentes. No se esconden solos: el movimiento del ratón sobre el iframe de YouTube no llega a la página, así que no habría forma fiable de volver a enseñarlos.

## Exportar e importar (HU14, FR-035, 24/12)

- Lógica pura en `lib/exportar.ts` (con tests): qué canciones salen y en qué orden (`cancionesDeParte`), el .csv (`aCsv`: «;», UTF-8 con BOM para que Excel lea las tildes, CRLF, comillas dobladas y sin fórmulas), la copia .json (`aJson`, versión 1), las fechas en hora de Madrid, el nombre `gramola-CODIGO-aaaa-mm-dd`, leer una copia (`leerCopia`) y qué entra al importar (`planImportacion`).
- Exportar (`components/ExportarLista.tsx`, en la cabecera de «A continuación»): se hace en el navegador. La cola sale en el orden en que va a sonar (con bloques de estilo si están activos); las que ya sonaron se leen todas de `queue_items` (`played`). En la columna Estilo, sin estilo sale «Otros». La cola lleva ahora `added_at` (`anadidaEl`) para la fecha.
- FR-057 (29/12): «Exportar» con `hover:text-texto` como `BotonVaciar`; las opciones van en una ventana (`role=dialog`, capa `CAPA_VENTANA` de `lib/capas.ts`, centrada también en el móvil) con «Cancelar», Escape y clic fuera para cerrar. El contador de la fila lleva `whitespace-nowrap`.
- Importar (`POST /api/salas/[codigo]/importar`, acción `importar`: anfitrión y admins): con `probar: true` devuelve el resumen sin añadir nada; si no, inserta en un solo lote al final de la cola, en el orden del archivo, a nombre de quien importa. No llama a YouTube: título, canal y duración vienen de la copia; la miniatura se rehace con el id. Máximo 200 canciones por importación.
- También acepta las copias de GramolaILC (`app: "GramolaILC"`, `version: 1`: `videoId`, `title`, `channel`, `style`; se ignoran `styleOrigen`, `marca`, `by` y `at`). No traen duración: el servidor la pide a YouTube en bloque (`duracionesVideos`, 50 ids por llamada, 1 unidad de cuota cada 50); las que YouTube ya no tiene se saltan, y si YouTube no responde entran con duración desconocida. El estilo, igual que en las propias: por nombre o «Otros».

## Mi nombre (FR-036, 24/12)

- `src/lib/nombres.ts`: `nombreOcupado` compara con `normalizarNombre` (sin mayúsculas, tildes ni espacios de más) y excluye al propio participante; `nombreLibre` lee los nombres de la sala; `cambiarNombre` limpia el texto (1–27), comprueba que esté libre y actualiza solo la columna `alias` de la fila del participante del token. Si salta la restricción `unique (room_id, alias)` (dos cambios a la vez), el mismo aviso con 409.
- `PATCH /api/salas/[codigo]/nombre` con `{ token, alias }`: el participante sale del token (`abrirSalaConSesion`, que también rechaza a quien está expulsado). `POST …/unirse` responde 409 con el aviso si el nombre está cogido, en vez del sufijo «Ana 2».
- Pantalla: «Eres Ana ✎ · Invitado» en la cabecera (`MiNombre.tsx`). El nombre se sigue en directo con `useParticipantes`; la cola y «Ya han sonado» ya se releen cuando cambia `participants`. El nombre nuevo se guarda en la sesión del dispositivo.
- Sin cambios en la base de datos. Encargo: `gdd/encargos/mi-nombre.md`.

## Cambiar de sala y «Tus salas» (FR-054, 29/12)

- `tus-salas.ts` (puro): `PREFIJO_SESION` y `salasRecordadas`, que saca de los pares de localStorage las sesiones `gramola:sala:*` válidas, la más reciente primero (`SesionSala.guardadaEl`, que rellena `guardarSesion`).
- `sesion.ts`: `listarSalasRecordadas()` y el evento `gramola:sesiones` al guardar o borrar una sesión. `TusSalas` (portada) lo lee con `useSyncExternalStore`, pregunta a `GET /api/salas/[codigo]` si cada sala sigue activa y marca «Terminada» las que dan 404, con «Quitar de la lista» (`borrarSesion`).
- En la cabecera de la sala, un `Link` «Cambiar de sala» a `/` al lado del nombre. Sin SQL ni rutas nuevas. Encargo: `gdd/encargos/tus-salas.md`.

## Ranking (FR-051, 28/12)

- `ranking.ts` (puro): `calcularRanking`, `rankingEnTele`, `TOP_TELE` y `MEDALLAS`.
- `useCancionesRanking` (`useRanking.ts`) lee de `queue_items` quién, estado y cuándo de lo que cuenta, con su propio canal de Realtime. SalaCliente calcula el ranking con los participantes (fuera = `estaFuera`) y lo pasa a GestionarSala (Personas, `ListaRanking`) y a la franja de `PanelReproductor` (top 3).
- `rooms.show_ranking` (migración 0017), `PATCH /api/salas/[codigo]` con `{mostrarRanking}` (acción `cambiarAjustes`) y el interruptor `RankingPantallaGrande` en Gestionar sala → Sala. Encargo: `gdd/encargos/ranking.md`.

## Mezclar la cola (FR-049, 28/12)

- `mezclar.ts` (puro): `mezclarCola` (las movidas a mano conservan su índice; las demás se barajan en los huecos libres, por estilo si hay modo por estilos) y `textoConfirmarMezcla`.
- `POST /api/salas/[codigo]/cola/mezclar` (acción `mezclarCola`): lee las `queued` con `select("*")`, mezcla, reparte las mismas `position` (`posicionesReordenadas`) y apaga `share_turns`.
- `queue_items.moved_by_hand` (migración 0016): la pone a true colocar una canción arrastrándola (PATCH `/cola/[id]`); sin la columna, se coloca sin marca. Mover un grupo no marca. Botón: `BotonMezclar`, junto a `BotonAleatorias` en la sección «Cola» de Gestionar sala → Lista (no en la cabecera de la cola, a petición de Ismael). Encargo: `gdd/encargos/mezclar.md`.

## Vaciar y borrar (FR-048, 28/12)

- `vaciar.ts` (puro): `validarVaciado`, `textoConfirmarVaciado` e `historialVisible`.
- `DELETE /api/salas/[codigo]/cola` (acción `vaciarListas`): `{lista:"cola", estiloId?}` pasa las `queued` a `removed`; `{lista:"historial"}` pone `rooms.history_cleared_at` (migración 0015).
- `useSala` lee la marca en `AjustesSala.historialVaciadoEl`. SalaCliente filtra con `historialVisible` lo que ve «Ya sonaron»; `ExportarLista` filtra con `played_at > marca`. El turno de estilos, el bloqueo tras sonar y las aleatorias leen todo. Botón con confirmación: `BotonVaciar`. Encargo: `gdd/encargos/vaciar.md`.

## Aleatorias (FR-047, 28/12)

- `aleatorias.ts` (puro): `artistasDeSala`, `elegirSemillas` (2 artistas al azar) y `elegirAleatorias` (filtros de la sala y que el título o el canal lleven el artista; hasta 5).
- `POST /api/salas/[codigo]/aleatorias` (acción `anadirAleatorias`): mira las 40 canciones más recientes de la sala (en cola, sonando o ya sonadas; las quitadas no cuentan), busca 2 artistas en YouTube (`buscarVideos`, con caché de 6 h), aplica bloqueo y duración máxima, detecta el estilo como al añadir y descarta los no admitidos. Inserta al final con `added_by` null. YouTube ya no tiene «relacionados» (2023), por eso se busca por artista.
- «Gramola» = `added_by` null: `textoAutor` (en `nombres-ocultos.ts`) lo muestra siempre; `textoQuienLaPuso` no cambia. Botón: `BotonAleatorias`. Encargo: `gdd/encargos/aleatorias.md`.

## Ordenar «Gestionar sala» (FR-046, 28/12)

- `pestanas-gestion.ts` (puro): `pestanasVisibles` (invitados sin «Sala») y `pestanaInicial` (la guardada en `localStorage` con `CLAVE_PESTANA`, si sigue siendo visible; si no, Personas).
- `GestionarSala.tsx`: el componente `Ajustes` recibe `parte` y enseña lo de cada pestaña; `ModoEstilos` va al final de Lista. Ningún ajuste cambia. Encargo: `gdd/encargos/ordenar-gestion.md`.

## Borrar todas las fotos (FR-045, 28/12)

- `DELETE /api/salas/[codigo]/fotos` con `{ token }`: solo la acción `borrarTodasLasFotos` (`host`). Reutiliza `borrarFotosDeSala` y comprueba con `contarFotos` que no queda ninguna. Sin migración.
- Interfaz: «Borrar todas» en la ventana «Fotos», con confirmación (`textoBorrarTodas`). `useFotos` agrupa los avisos de borrado de Realtime (uno por foto) en una sola lectura. Encargo: `gdd/encargos/borrar-todas-fotos.md`.

## Repartir turnos (FR-044, 27/12)

- Migración `0014_repartir_turnos.sql`: columna `rooms.share_turns boolean not null default false`.
- `reparto.ts` (puro): `ordenPorRondas` (la k-ésima canción de cada persona, por rondas) e `indiceAlAnadir` (una canción nueva va al final de su ronda). El reparto se guarda en `position`, no se calcula al leer: así lo que se arrastra se queda donde se suelta.
- `PATCH /api/salas/[codigo]` con `{ token, repartirTurnos }`: al activarlo, `repartirCola` reordena una vez la cola que espera reutilizando sus `position`; al desactivarlo no se toca nada. `POST /cola` usa `posicionRepartida` (`posicionEntre` de sus vecinas). La importación sigue entrando al final.
- Con el modo por estilos, `ordenarPorBloques(…, repartir)` elige las canciones de cada bloque por rondas de personas y las deja en el orden de la cola. `leerModoEstilos` lee `rooms` con `*` para que sin la columna no falle. Encargo: `gdd/encargos/repartir-turnos.md`.

## Fotos a partir de una hora (FR-043, 27/12)

- Migración `0013_fotos_bloqueadas.sql`: columna `rooms.photos_from timestamptz` (null = sin bloqueo).
- `fotos.ts`: `fotosBloqueadasPara`, `validarFotosDesde` y `mensajeFotosBloqueadas` (puras, las usan el navegador y el servidor). `permisos.ts`: acción `subirFotosSiempre` (`host` y `admin`).
- `PATCH /api/salas/[codigo]` con `{ token, fotosDesde: string | null }` (`cambiarAjustes`). `POST …/fotos` lee `photos_from` (`fotosDesdeDeSala`) y responde 409 a un invitado antes de la hora. Sin la columna, nadie tiene bloqueo.
- Interfaz: «Fotos a partir de» en Ajustes (`<input type="datetime-local">`, en la hora del dispositivo; llega en ISO). En «Fotos», el invitado ve el aviso en lugar de «Subir fotos»; se mira cada 15 s (`useAhora`), así que el botón aparece solo al llegar la hora. Encargo: `gdd/encargos/fotos-bloqueadas.md`.

## Pasar el anfitrión (FR-042, 26/12)

- Migración `0012_traspasar_anfitrion.sql`: función `traspasar_anfitrion(p_sala, p_antiguo, p_nuevo)` (plpgsql, `security definer`, solo `service_role`). En una transacción pasa al antiguo de `host` a `admin` y al nuevo a `host` si es de la sala y no está expulsado; si no, `raise exception` y se deshace todo. El índice `participants_one_host_idx` no se puede diferir (es parcial), por eso el orden: primero quitar, después poner.
- `permisos.ts`: acción `traspasarAnfitrion` (solo `host`) y `motivoNoTraspasar`.
- `PATCH /api/salas/[codigo]/participantes/[id]` con `{ token, anfitrion: true }` llama a la función con `rpc`. Sin la migración responde 503 («Falta aplicar la migración 0012»).
- Interfaz: «Hacer anfitrión» en Personas (`GestionarSala`), con confirmación en la fila. Los roles se siguen en directo con `useParticipantes`, así que todos lo ven al momento. Encargo: `gdd/encargos/traspasar-anfitrion.md`.

## Fotos de la fiesta (FR-041, 26/12)

- Migración `0011_fotos.sql`: tabla `room_photos (id, room_id, participant_id, path, thumb_path, created_at)` con lectura pública y en `supabase_realtime`, y bucket **privado** `fotos` (solo `image/jpeg`, 1 MB). Sin políticas en `storage.objects`: solo el servidor lee y escribe.
- `src/lib/fotos.ts` (puro, con tests): límites (2000 px, 400 px, 15 MB de origen, 1 MB por foto, 200 KB por miniatura, 300 por sala), `medidasReducidas`, `motivoOrigenNoValido`, `esJpeg`, `motivoSubidaNoValida`, `rutasFoto` (todo bajo `salaId/`), `nombreDescarga`, `nombreZip`. `permisos.ts`: `borrarCualquierFoto` y `puedeBorrarFoto`.
- `src/lib/reducir-foto.ts` (navegador): `createImageBitmap` con `imageOrientation: "from-image"` y canvas a JPEG, bajando la calidad hasta caber; al redibujar se pierden EXIF y GPS.
- `src/lib/fotos-servidor.ts`: `fotosDeSala` (enlaces firmados de 1 hora), `contarFotos`, `borrarFotosDeSala` (carpeta del bucket y filas) y `limpiarFotosDeSalasTerminadas`. Se borran al cerrar la sala (`DELETE /api/salas/[codigo]`), al detectar que caducó (`buscarSalaActiva`) y, por si nadie vuelve a abrirla, al crear una sala nueva.
- Rutas: `POST /api/salas/[codigo]/fotos` (multipart: `token`, `foto`, `miniatura`), `POST …/fotos/lista` (`{ token }`; es POST y no GET para que el token no quede en ninguna URL ni en los registros) y `DELETE …/fotos/[id]` (`{ token }`).
- Interfaz: botón «Fotos» en la cabecera, junto a «Invitar» (idea de Ismael al probarlo), que abre `FotosSeccion.tsx` como ventana a pantalla completa (`CAPA_VENTANA`, «Cerrar» o Escape): «Subir fotos» (galería o cámara, varias), cuadrícula de miniaturas con la más nueva primero y quién la subió, vista en grande (`CAPA_VENTANA`) con quién la subió (`textoQuienLaPuso`), «Descargar» y «Borrar», y «Descargar todas» en un .zip hecho en el navegador con `fflate` (nivel 0). `useFotos` relee la lista ante INSERT/DELETE en `room_photos` y renueva los enlaces cada 45 min. Sin la migración, la sección solo dice que las fotos aún no están disponibles. Encargo: `gdd/encargos/fotos.md`.

## Capas de la pantalla (26/12)

- `src/lib/capas.ts`: `CAPA_VENTANA` (`z-60`) para las ventanas modales y `CAPAS_REPRODUCTOR` (`z-10`, `z-20`, `z-50`). La ventana de «Invitar» usa `CAPA_VENTANA`, así queda por encima del vídeo, de sus avisos y de la pantalla grande. `capas.test.ts` comprueba el orden leyendo los componentes. Encargo: `gdd/encargos/invitar-encima.md`.

## Escucha individual (FR-040, 26/12)

- Migración `0010_escucha_individual.sql`: `rooms.solo_listening boolean not null default false`. Sin ella, `useAjustesSala` lee `false`.
- `src/lib/escucha-individual.ts`: `listaIndividual` (la que sonaba + la cola en su orden), `inicioIndividual`, `siguienteIndividual`, `anteriorIndividual`, `marcarEscuchada`, `leerEstadoEscucha`/`claveEscucha` (estado por dispositivo en localStorage, `gramola:escucha:CODIGO`) y `pausarParaEscucha` (deja en pausa la que suena con `cambiosPosicion`, que pasa a `src/lib/posicion.ts` para poder usarse en el navegador; `reproductor.ts` la reexporta).
- `PATCH /api/salas/[codigo]` con `{ token, escuchaIndividual }` (`cambiarAjustes`): primero guarda `solo_listening` y, al activarla, `pausarParaEscucha`.
- `reproductor/route.ts` lee `escuchaActiva`: con la escucha activa, «siguiente», «saltar» y «ponerYa» devuelven 409 y «posicion» guarda siempre en pausa (así un «sigue sonando» que llegue tarde no reanuda la sala).
- Interfaz: `EscuchaIndividual.tsx` (hook `useEscuchaIndividual` + reproductor de YouTube propio, sin sonar hasta el primer toque) sustituye a «Sonando ahora»; `ListaCola` recibe `escucha` (▶ personal, «Escuchando» en la actual y «✓ Escuchada» atenuada; una canción cuenta como escuchada al terminar o al dejarla por otra después de sonar; el reproductor muestra «Llevas X de Y · te faltan Z» con una barra). La que sonaba en la sala sale como primera fila («En pausa en la sala», `FilaSalaEnPausa` en `SalaCliente`), para que el total cuadre con las filas y deja de enseñar «Poner ya»; «Saltar» se oculta. `PanelReproductor` recibe `parado`: apunta en pausa el segundo real, para el vídeo, no pasa canciones y enseña «Escucha individual» (con QR y lista en la pantalla grande). Encargo: `gdd/encargos/escucha-individual.md`.

## Pase de un solo uso (FR-039, 26/12)

- Migración `0009_pase_un_uso.sql`: tabla `room_invites (pass, room_id, created_at, used_at, used_by)` con RLS y sin políticas. `room_passes` (0008) se queda sin uso para no romper la versión anterior; se puede borrar más adelante.
- `src/lib/pases.ts`: `crearPase`, `estadoPase` (libre / usado / no-vale / error), `gastarPase` (una sola actualización con `used_at is null`, así que de dos a la vez solo gana una), `devolverPase`, `apuntarQuienEntro` y `anularPases` (borra los sin usar).
- `unirse` con la entrada bloqueada: pase que no vale → 403 `MENSAJE_ENTRADA_BLOQUEADA`; usado → 403 `MENSAJE_PASE_USADO`; nombre cogido → 409 sin gastar el pase; luego `gastarPase` y crear el invitado (si falla, `devolverPase`).
- `POST /pase` crea siempre un pase nuevo; «Invitar» pide uno cada vez que se abre y ya no tiene «Cambiar pase». `PATCH` con `entradaBloqueada` llama a `anularPases` al bloquear y al desbloquear.
- `leerPase`, `obtenerPase` y `cambiarPase` de `entrada.ts` ya no se usan; siguen con sus tests sellados hasta que Ismael diga si se borran. Encargo: `gdd/encargos/pase-un-uso.md`.

## Bloquear entrada (FR-039, 26/12)

- Migración `0008_bloquear_entrada.sql`: `rooms.entry_locked boolean not null default false` (pública, como el resto de `rooms`) y la tabla `room_passes (room_id, pass)` con RLS y sin políticas, que solo lee el servidor. Sin la migración, `entradaBloqueada` devuelve false y la entrada queda abierta.
- `src/lib/entrada.ts`: `generarPase` (12 caracteres, Web Crypto), `paseValido`, `puedeEntrarNuevo`, `enlaceDeSala`, `leerPase`, `obtenerPase` y `cambiarPase` (upsert: el anterior deja de valer) y `entradaBloqueada`.
- `PATCH /api/salas/[codigo]` con `{ token, entradaBloqueada }` (cada vez que se bloquea, pase nuevo). `POST /api/salas/[codigo]/pase` con `{ token[, cambiar] }` devuelve el pase. Las dos requieren la acción `bloquearEntrada` (anfitrión y admins).
- `unirse`: entrar con un nombre nuevo y la entrada bloqueada exige el `pase` correcto; si no, 403 `{ entradaBloqueada: true }`. Con la sesión (`token`) se entra igual que antes. La página lee `?pase=` de la URL, lo envía al entrar y, ya dentro, lo quita de la barra de direcciones.
- Interfaz: interruptor en «Gestionar sala»; «Invitar» enseña el enlace y el QR con pase y «Cambiar pase» (sin el código, que solo no deja entrar); a un invitado, solo el aviso. La pantalla grande cambia el QR por «Entrada cerrada». Encargo: `gdd/encargos/bloquear-entrada.md`.

## Poner ya (FR-038, 26/12)

- `ponerYa` en `src/lib/reproductor.ts`: comprueba que la elegida sigue «en cola» en esta sala (si no, null y no toca nada), marca la que suena como `skipped` con motivo `manual` y pone la elegida a `playing` solo si sigue `queued`. Si no puede (otra petición se adelantó), llama a `pasarALaSiguiente`: nunca se queda sin música.
- `POST /api/salas/[codigo]/reproductor` con `{ accion: "ponerYa", cancion }`, desde cualquier dispositivo, con el permiso de `saltar`. El reproductor cambia de vídeo por Realtime, igual que al saltar.
- Botón ▶ en cada fila de `ListaCola` (prop `onPonerYa`, solo para quien puede saltar). Encargo: `gdd/encargos/poner-ya.md`.

## Nombres ocultos (FR-037, 26/12)

- Migración `0007_nombres_ocultos.sql`: `rooms.hide_names boolean not null default false`. Sin ella, `useAjustesSala` lee `false` y todo se ve como antes.
- `PATCH /api/salas/[codigo]` con `{ token, nombresOcultos }`; lo permite `cambiarAjustes` (anfitrión y admins).
- `src/lib/nombres-ocultos.ts`: `veNombres(rol, ocultos)` (acción `verNombresOcultos` en `permisos.ts`), `textoQuienLaPuso` («Tú» en las mías, null si no se ven los nombres) y `sinNombres` para exportar. Lo usan «Sonando ahora», `ListaCola`, `YaSonaron`, `ExportarLista` y la pantalla grande (`PanelReproductor`, con `yoId: null`: allí no se ven aunque la controle el anfitrión).
- Opción A: se oculta en pantalla; la cola se sigue leyendo con `participants(alias)`. Encargo: `gdd/encargos/nombres-ocultos.md`.

## Icono (24/12)

- Disco oscuro con un play rosa sobre fondo rosa #FF6B93 (opción «A4 · Fondo rosa», elegida por Ismael). Fuente: `src/app/icon.svg`; de ella salen `favicon.ico` (16, 32 y 48 px), `apple-icon.png` (180 px, cuadrado entero en rosa: iOS redondea las esquinas) y `public/icon-192.png`, `icon-512.png` e `icon-maskable-512.png` (Android, con margen de seguridad). `src/app/manifest.ts` permite instalar la web como app. En la portada, el mismo icono (44 px) sustituye a la nota musical junto al nombre. La app se llama «Gramola» (antes «GramolaIsleca»; el importador sigue aceptando copias de antes y de GramolaILC).

## Orden de construcción (≈1 h al día)

| # | Tarea | Historias | Días aprox. |
|---|---|---|---|
| 1 | Esqueleto Next.js + Supabase + despliegue en Vercel con «hola mundo» | — | 1 |
| 2 | Crear sala y unirse (código, enlace, QR, alias recordado) | HU1, HU2 | 2 |
| 3 | Buscador de YouTube + añadir a la cola + cola en tiempo real | HU3 | 2 |
| 4 | Reproductor: orden de llegada, avance automático, saltar vídeos rotos, un solo reproductor | HU4 | 2 |
| 5 | Reglas: sin duplicados, bloqueo por tiempo o definitivo, límite de 10 min | HU5 | 1 |
| 6 | Pantalla grande con QR y próximas 3 | HU6 | 1 |
| 7 | Roles y ajustes, cerrar sala, caducidad a los 5 días | HU7, HU8 | 2 |
| 8 | Modo por estilos: detección, corrección, rotación por bloques | HU9 | 3 |
| 9 | Pulido del diseño en el móvil, estados de error, prueba real con amigos | SC-001 a SC-006 | 2 |

Total: unas 16 sesiones, con margen hasta el 5 de enero. Del 6 al 10 de enero, entregables.

## Cuentas y claves que necesitas (todas gratis)

1. **Supabase**: proyecto nuevo → URL y `anon key` (o la nueva `publishable key`) y la `secret key` (o `service_role`) solo para el servidor.
2. **Vercel**: cuenta conectada a GitHub.
3. **Google Cloud**: proyecto con *YouTube Data API v3* activada → API key.
4. **Anthropic** (opcional, para el respaldo de la detección de estilo): API key con un poco de saldo. La fuente principal, iTunes Search API, no necesita clave.

Las claves van en variables de entorno (`.env.local` y Vercel), nunca en el repo.

## Evidencia para el jurado (empezar ya)

- Guarda el enlace de cada sesión de Claude Code y exporta las transcripciones: son el **historial de prompts** (entregable 4).
- Apunta en una nota corta, por sesión, qué pediste, qué falló y cómo lo resolviste: es la sección «Proceso iterativo» y «Challenges» del doc técnico.
- Haz capturas según avances.
