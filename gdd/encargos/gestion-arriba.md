# Orden de la sala en el móvil: el buscador primero

## Objetivo

En el móvil, que buscar una canción, que es lo principal de la app, sea lo primero después de la cabecera, y tener «Gestionar sala» a mano sin bajar hasta el final. Es FR-053 de `docs/spec.md`. Lo pidió Ismael el 29/12. Primero pidió «Gestionar sala» debajo de Fotos e Invitar. Después, probándolo, pidió que la caja de buscar fuera lo primero tras el nombre de la sala y los participantes, y aprobó este texto. Es un cambio solo de presentación en `src/app/sala/[codigo]/SalaCliente.tsx`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
1. **Móvil**, de arriba abajo:
   1. Cabecera: nombre de la sala, «Código X · N en la sala» y «Eres X · rol».
   2. La caja de buscar canción, con sus resultados debajo.
   3. «Fotos» e «Invitar», a media anchura cada uno.
   4. «Gestionar sala», a todo lo ancho. Ya no aparece al final de la sala.
   5. El aviso «Sin conexión» / «Reconectando…», si lo hay.
   6. El reproductor, para quien reproduce.
   7. «Sonando ahora» (o la escucha individual).
   8. La cola y «Ya sonaron».
2. **Ordenador (lg).** No cambia nada.
- No cambia quién ve cada cosa ni lo que hace.

## Qué debe ser cierto

1. **Móvil.** Se ve el orden de arriba. A mano.
2. **Ordenador.** Todo sigue donde estaba. A mano.
3. **Una sola vez.** En ningún ancho de pantalla sale algo dos veces ni falta algo. A mano.
4. **Mismo comportamiento.** Buscar y añadir, «Fotos», «Invitar» y «Gestionar sala» funcionan igual que antes. A mano, y la suite completa de tests sigue en verde.

## Qué no puede pasar

- Que cambie quién ve «Gestionar sala» o cualquier otra cosa.
- Que cambie algo en el ordenador.
- Que los resultados de la búsqueda queden separados de la caja.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

Ismael abre la sala en el móvil y lo primero que encuentra tras el nombre es la caja de buscar. Lo mira Ismael.
