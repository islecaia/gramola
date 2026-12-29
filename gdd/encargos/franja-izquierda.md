# La franja del QR, a la izquierda en la pantalla grande

## Objetivo

En la pantalla grande, que la franja con el QR quede a la izquierda del vídeo. Es FR-055 de `docs/spec.md`. Lo pidió y aprobó Ismael el 29/12. Es un cambio solo de presentación en `src/components/PanelReproductor.tsx`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
- La franja (`LateralPantallaGrande`) pasa de la derecha a la izquierda del vídeo, y el vídeo ocupa el resto.
- No cambian su contenido (QR, «A continuación», top 3 y botones), su tamaño ni el interruptor que la oculta.

## Qué debe ser cierto

1. **A la izquierda.** Al abrir la pantalla grande con la franja activa, la franja sale a la izquierda y el vídeo ocupa el resto. A mano.
2. **Lo demás igual.** El contenido, el tamaño y el interruptor «QR y lista en la pantalla grande» no cambian; sin franja, el vídeo ocupa toda la pantalla como antes. A mano, y la suite completa de tests sigue en verde.

## Qué no puede pasar

- Que cambie la sala normal en el móvil o en el ordenador.
- Que el vídeo se corte.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

Ismael abre la pantalla grande y el QR está a la izquierda. Lo mira Ismael.
