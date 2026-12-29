# La pantalla grande, bien en el móvil

## Objetivo

Que la pantalla grande se vea bien en el móvil, en vertical y en horizontal. Ahora, en vertical, la franja queda estrechísima a la izquierda (título partido, QR diminuto, «A continuación», top 3 y «Siguiente» cortados), y en horizontal no cabe «A continuación». Es FR-056 de `docs/spec.md`. Lo vio Ismael con capturas y lo aprobó el 29/12 («aprobado con horizontal»). Es un cambio solo de presentación en `src/components/PanelReproductor.tsx` y `src/app/globals.css`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
1. **Móvil en vertical** (orientación vertical y ancho menor de 768 px):
   - El vídeo arriba, a todo lo ancho y en 16:9, con «Sonando ahora» más pequeño encima.
   - La franja debajo, a todo lo ancho, con el QR (escaneable) al lado del título y del código, y después «A continuación», el top 3 y los botones.
2. **Pantallas bajas** (orientación horizontal y alto de 500 px o menos, como un móvil girado):
   - La franja sigue a la izquierda, pero compacta: el QR al lado del título y del código, menos márgenes, para que quepan «A continuación» y los botones.
   - «Sonando ahora» encima del vídeo, más pequeño.
3. **Tele y ordenador.** No cambia nada.
- No cambian el contenido de la franja, el interruptor que la oculta ni lo que hacen los botones. Sin franja, el vídeo ocupa toda la pantalla como antes.

## Qué debe ser cierto

1. **Vertical.** En un móvil en vertical, a pantalla completa, el vídeo va arriba a todo lo ancho y debajo la franja con QR, código, «A continuación», top 3 y botones, sin textos ni botones cortados. A mano.
2. **Horizontal bajo.** En un móvil girado, la franja compacta deja ver «A continuación» y los botones. A mano.
3. **Tele y ordenador.** La pantalla grande se ve igual que antes. A mano.
4. **Lo demás igual.** El interruptor de la franja y los botones funcionan como antes; la suite completa de tests sigue en verde.

## Qué no puede pasar

- Que cambie la pantalla grande en la tele o en el ordenador.
- Que cambie el interruptor que oculta la franja.
- Que el QR deje de poder escanearse.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

En el móvil, en vertical y en horizontal, a pantalla completa, se lee todo. Lo mira Ismael.
