# «Gestionar sala» debajo de Fotos e Invitar en el móvil

## Objetivo

En el móvil, tener «Gestionar sala» a mano, sin bajar hasta el final de la sala. Es FR-053 de `docs/spec.md`. Lo pidió y aprobó Ismael el 29/12. Es un cambio solo de presentación en `src/app/sala/[codigo]/SalaCliente.tsx`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
1. **Móvil.** «Gestionar sala» va justo debajo de la fila de «Fotos» e «Invitar», a todo lo ancho y antes de «Sonando ahora». Ya no aparece al final de la sala.
2. **Ordenador (lg).** No cambia nada: sigue en la columna izquierda, debajo del reproductor.
- No cambia quién lo ve, ni lo que hay dentro, ni que vaya plegado.

## Qué debe ser cierto

1. **Móvil.** Debajo de «Fotos» e «Invitar» se ve «Gestionar sala», y al final de la sala ya no está. A mano.
2. **Ordenador.** «Gestionar sala» sigue debajo del reproductor, como antes. A mano.
3. **Una sola vez.** En ningún ancho de pantalla sale dos veces. A mano.
4. **Mismo comportamiento.** Se abre y funciona igual que antes. A mano, y la suite completa de tests sigue en verde.

## Qué no puede pasar

- Que cambie quién ve «Gestionar sala».
- Que cambie algo en el ordenador.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

Ismael abre «Gestionar sala» en el móvil sin bajar hasta el final. Lo mira Ismael.
