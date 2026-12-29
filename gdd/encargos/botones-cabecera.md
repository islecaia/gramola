# Fotos e Invitar debajo de la cabecera en el móvil

## Objetivo

En el móvil, que la cabecera de la sala se lea entera. Ahora los botones «Fotos» e «Invitar» van a su derecha y la estrujan. Es FR-052 de `docs/spec.md`. Lo pidió y aprobó Ismael el 29/12. Es un cambio solo de presentación en `src/app/sala/[codigo]/SalaCliente.tsx`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
1. **Móvil.**
   - La cabecera ocupa todo el ancho: nombre de la sala, «Código X · N en la sala» y «Eres X · rol».
   - Debajo, una fila con «Fotos» e «Invitar», cada uno a media anchura.
2. **Ordenador (lg).** No cambia nada: los botones siguen a la derecha de la cabecera.
- No cambia lo que hace cada botón ni quién los ve.

## Qué debe ser cierto

1. **Móvil.** Debajo de la cabecera, «Fotos» e «Invitar» van en una fila a media anchura cada uno, con 44 px o más de alto, y la cabecera ya no se corta. A mano.
2. **Ordenador.** La cabecera se ve igual que antes. A mano.
3. **Mismo comportamiento.** «Fotos» abre las fotos e «Invitar» abre el panel de invitar, igual que antes. A mano, y la suite completa de tests sigue en verde.

## Qué no puede pasar

- Que el nombre de la sala o el «Eres X» queden tapados o cortados por los botones en el móvil.
- Que cambie algo en el ordenador.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

Ismael ve en el móvil la cabecera entera y los dos botones debajo. Lo mira Ismael.
