# La ventana de Invitar, por encima del vídeo

## Objetivo

Que la ventana «Invitar» (QR, código y enlace) se vea entera aunque el reproductor de la sala esté en la misma pantalla. Hoy, con un vídeo cargado, el aviso «Pulsa para que empiece a sonar» y el propio vídeo se pintan por encima y tapan la parte de arriba del QR (captura de Ismael, 26/12). Sirve al anfitrión para invitar sin tener que parar la música (HU1, FR-002).

## Qué debe ser cierto

1. Dado el reproductor de la sala con un vídeo (sonando o con «Pulsa para que empiece a sonar»), cuando el anfitrión pulsa «Invitar», entonces la ventana y su fondo oscurecido quedan por encima de todo: el QR se ve entero y se puede escanear. Test: la capa de la ventana está por encima de cualquier capa del reproductor, también de la pantalla grande (`src/lib/capas.test.ts`). A mano: la captura del fallo, repetida.
2. Al abrir y cerrar «Invitar», el vídeo sigue sonando donde iba: no se para ni vuelve a empezar. A mano.
3. Fuera de la ventana, todo sigue igual: «Cerrar» y pulsar en el fondo la cierran. A mano.

## Qué no puede pasar

- Que cambie el reproductor (cuándo suena, pausa o pasa de canción).
- Que la ventana quede por debajo de la pantalla grande si se abre desde ella.
- Nada de base de datos ni de servidor.

## Cómo sabremos si funcionó

En una fiesta, con la música sonando, el anfitrión abre «Invitar» y los invitados escanean el QR a la primera, sin que nadie tenga que parar el vídeo.
