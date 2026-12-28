# Aleatorias

## Objetivo

Que la música no se pare cuando nadie añade canciones. El anfitrión o un administrador pulsa un botón y la Gramola añade 5 canciones parecidas a las que ya hay en la sala. Es el nuevo requisito FR-047 de `docs/spec.md`. Lo aprobó Ismael el 28/12, eligiendo «solo con el botón», sin relleno automático.

Diseño acordado:
- En la cola, el anfitrión y los administradores ven el botón «🎲 Aleatorias». Los invitados no lo ven.
- Cada pulsación añade **hasta 5** canciones al final de la cola. Aparecen como puestas por «Gramola», también con «Nombres ocultos» activo, porque no son de nadie.
- **De dónde salen:**
  1. Se toman los artistas de lo que hay en la cola, de lo que suena y de lo que ya sonó (lo más reciente primero).
  2. Se eligen 2 al azar.
  3. Se busca cada uno en YouTube: son 2 búsquedas por pulsación, que gastan 200 unidades de las 10.000 diarias de cuota, y la búsqueda se guarda 6 horas.
  4. De los resultados, solo valen los vídeos cuyo título o canal contienen el nombre del artista, para no colar entrevistas ni otros vídeos.
  5. Se eligen 5 al azar.
  - YouTube ya no ofrece «vídeos relacionados» (lo quitó en 2023), así que se busca por artista. No se usa iTunes para elegir las canciones: con él cada canción costaría una búsqueda en YouTube.
- **Las reglas de siempre:**
  - nada que ya esté en la cola o sonando;
  - nada bloqueado tras sonar;
  - nada más largo que la duración máxima;
  - nada de menos de 1 minuto ni de duración desconocida;
  - con el modo por estilos o con estilos no admitidos, se detecta el estilo como al añadir una canción, y las de estilos no admitidos se descartan.
- **Avisos:**
  - Con la sala sin canciones: «Añade alguna canción primero: las aleatorias se eligen a partir de lo que suena en la sala.».
  - Si no sale ninguna: «No he encontrado canciones nuevas parecidas. Prueba otra vez en un rato.».
  - Si YouTube falla o se queda sin cuota, el mismo aviso que el buscador.
  - Si se añaden: «Añadidas N canciones aleatorias.».
- Sin migración. «Gramola» es `added_by` null: los participantes nunca se borran con canciones, así que una canción sin autor solo puede venir de aquí.
- Ruta: `POST /api/salas/[codigo]/aleatorias` con `{ token }`. Responde 201 con `{ anadidas: number }`.
- En `src/lib/permisos.ts`, una acción nueva `anadirAleatorias`, para `host` y `admin`.
- En `src/lib/nombres-ocultos.ts`, una función nueva `textoAutor(anadidaPor: string | null, alias: string | null, ctx: { yoId: string | null; veNombres: boolean }): string | null`. Devuelve «Gramola» si `anadidaPor` es null, siempre, aunque los nombres estén ocultos. En cualquier otro caso devuelve lo mismo que `textoQuienLaPuso`, que no cambia: sus tests ya fijan otro comportamiento para null. La cola, «Ya sonaron» y la pantalla grande pasan a usar `textoAutor`.
- Lógica pura nueva en `src/lib/aleatorias.ts`:
  - `N_ALEATORIAS = 5` y `MAX_SEMILLAS = 2`.
  - `artistasDeSala(canciones: readonly { titulo: string; canal: string }[]): string[]`. Devuelve el artista de cada canción (`artistaYCancion` de `deteccion-estilo.ts`), sin vacíos ni repetidos, en el orden recibido. Dos nombres son el mismo artista si coinciden sin mayúsculas ni acentos (`normalizarNombre`).
  - `elegirSemillas(artistas: readonly string[], azar: () => number): string[]`. Devuelve hasta `MAX_SEMILLAS` artistas distintos de la lista, elegidos con `azar` (que da números en [0, 1)).
  - `elegirAleatorias<T extends { youtubeId: string; titulo: string; canal: string; duracionS: number | null }>(candidatos: readonly T[], ctx: { artistas: readonly string[]; yaEnSala: ReadonlySet<string>; bloqueados: ReadonlySet<string>; maxMin: number | null }, azar: () => number): T[]`. Devuelve hasta `N_ALEATORIAS` candidatos que cumplen todo esto, sin repetir `youtubeId` y en orden aleatorio según `azar`:
    - no están en `yaEnSala` ni en `bloqueados`;
    - duran 60 s o más y `motivoNoAnadible(duracionS, maxMin)` es null;
    - su título o su canal contienen (normalizados) alguno de los `artistas`.
  - `MENSAJE_SALA_VACIA` y `MENSAJE_SIN_CANDIDATAS`, con los textos de arriba.

## Qué debe ser cierto

1. **Se añaden 5 parecidas.** En una sala con canciones de Rosalía y Bad Bunny, el anfitrión pulsa «🎲 Aleatorias» y se añaden hasta 5 canciones de esos artistas al final de la cola, puestas por «Gramola».
   - Test: `artistasDeSala`, `elegirSemillas` (como mucho 2, distintas, dentro de la lista) y `elegirAleatorias` (como mucho 5, solo de esos artistas).
   - A mano.
2. **Respetan las reglas.** No se añade nada repetido, bloqueado, demasiado largo, de menos de 1 minuto, de duración desconocida ni de un estilo no admitido.
   - Test: cada filtro de `elegirAleatorias`, y que no repite `youtubeId`.
3. **Solo anfitrión y administradores.** Un invitado no ve el botón, y por la API el servidor le responde 403.
   - Test: `puede(rol, "anadirAleatorias")` es true para `host` y `admin`, y false para `guest`.
4. **Sala vacía.** Sin canciones en la sala, sale el aviso y no se gasta ninguna búsqueda.
   - Test: `artistasDeSala([])` es `[]` y el texto de `MENSAJE_SALA_VACIA`.
5. **«Gramola».** Las aleatorias aparecen como puestas por «Gramola» para todos, también con nombres ocultos.
   - Test: `textoAutor(null, null, …)` es «Gramola», con nombres visibles y ocultos. Con un autor, `textoAutor` da lo mismo que `textoQuienLaPuso`.

## Qué no puede pasar

- Que se gasten más de 2 búsquedas de YouTube por pulsación.
- Que un invitado añada aleatorias.
- Que se salten las reglas de la sala (repetidas, bloqueo, duración, estilos no admitidos).
- Que cambie cómo se ven las canciones de las personas.
- Cómo se deshace: revertir el PR. Las aleatorias ya añadidas se quitan de la cola como cualquier canción.

## Cómo sabremos si funcionó

En una fiesta, cuando la cola se queda corta, el anfitrión pulsa el botón y las canciones que entran encajan con lo que estaba sonando. Lo mira Ismael.
