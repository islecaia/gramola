# «Guardar» de la duración máxima, dentro de la tarjeta en el móvil

## Objetivo

Arreglar un fallo visual: en el móvil, el botón «Guardar» de «Duración máxima de una canción» (Gestionar sala → Lista) se sale de la tarjeta por la derecha, porque la fila «− [minutos] min + Guardar» no cabe. Lo vio y aprobó Ismael el 29/12, con una captura. Es un cambio solo de presentación en `src/components/GestionarSala.tsx`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
1. **Móvil.** «−», los minutos y «+» quedan en una fila, y «Guardar» baja a su propia línea, a todo lo ancho.
2. **Ordenador (lg).** No cambia: «Guardar» sigue a la derecha, en la misma fila.
3. **Revisar los demás ajustes** con filas parecidas («Bloqueo tras sonar», «Fotos a partir de» y los demás de Gestionar sala) para que ninguno se salga de su tarjeta a 360 px de ancho, y arreglar el que se salga.
- No cambia lo que hace ningún botón ni quién lo ve.

## Qué debe ser cierto

1. **Móvil.** A 360 px, «Guardar» de la duración máxima se ve entero, dentro de la tarjeta, debajo de «− [minutos] min +». A mano.
2. **Ordenador.** La tarjeta se ve igual que antes. A mano.
3. **Nada más se sale.** A 360 px, ningún ajuste de Gestionar sala se sale de su tarjeta. A mano.
4. **Mismo comportamiento.** «Guardar», «−», «+» y «Sin límite» funcionan igual que antes. A mano, y la suite completa de tests sigue en verde.

## Qué no puede pasar

- Que cambie lo que guarda el botón o quién puede cambiar la duración.
- Que cambie algo en el ordenador.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

Ismael abre la duración máxima en el móvil y ve «Guardar» entero. Lo mira Ismael.
