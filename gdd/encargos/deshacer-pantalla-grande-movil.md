# Deshacer la pantalla grande en el móvil (FR-056)

## Objetivo

Volver a que el vídeo se vea en el móvil. Tras fusionar el PR #52, Ismael vio en producción, con su móvil, el reproductor en negro y sin poder darle al play. El 29/12 eligió «Deshacerlo ya» mientras se busca el fallo.

## Qué debe ser cierto

- Dado el PR #52 en main, cuando se fusiona este cambio, entonces `globals.css`, `PanelReproductor.tsx` y `youtube-iframe.ts` quedan igual que antes del PR #52, es decir, como en FR-055. Se mira con `git diff 00e4dc7 -- <esos tres ficheros>`, que debe salir vacío.
- spec y plan dicen que FR-056 queda retirado y pendiente de rehacer.
- Los 755 tests siguen en verde.

## Qué no puede pasar

- Que cambie algo fuera de esos tres ficheros de código y de la nota en spec y plan.
- Que se toquen los tests o el encargo del PR #52.
- Cómo se deshace: con un revert de este PR.

## Cómo sabremos si funcionó

En gramola.isleca.com, con el móvil de Ismael, el vídeo de la sala vuelve a verse y se le puede dar al play.
