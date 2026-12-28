# Cabecera de la cola en dos filas

## Objetivo

Que la cabecera de la cola se lea mejor. El resumen y las acciones van en una fila propia, debajo del buscador, y el título «A continuación» va en otra fila debajo. Es FR-050 de `docs/spec.md`. Lo pidió y aprobó Ismael el 28/12. Es un cambio solo de presentación en `src/app/sala/[codigo]/SalaCliente.tsx`, sin lógica nueva, sin permisos y sin SQL.

Diseño acordado:
1. **Fila 1, justo debajo del buscador.**
   - A la izquierda va «N canciones · X min», igual que ahora. Solo aparece si hay canciones esperando.
   - A la derecha van «Vaciar» (anfitrión y admins, si hay canciones esperando) y «Exportar» (si hay algo que exportar), igual que ahora.
   - Si no hay nada que enseñar, la fila no aparece.
2. **Fila 2.** El título «A continuación».
3. **Debajo, la lista**, como ahora.
- No cambian:
  - los «Vaciar» de cada bloque y el de «Ya sonaron»;
  - lo que hace cada botón;
  - quién ve cada cosa.

## Qué debe ser cierto

1. **Dos filas.** En el móvil y en el ordenador, debajo del buscador se ve primero la fila con «N canciones · X min», «Vaciar» y «Exportar», y debajo el título «A continuación». A mano.
2. **Mismo comportamiento.** «Vaciar» y «Exportar» funcionan igual que antes, y un invitado sigue sin ver «Vaciar». A mano, y la suite completa de tests sigue en verde.
3. **Sin huecos.** Con la cola vacía y nada que exportar, no queda ninguna fila vacía encima del título. A mano.

## Qué no puede pasar

- Que cambie quién ve «Vaciar».
- Que se pierda algún dato del resumen.
- Que la confirmación de «Vaciar» o el menú de «Exportar» queden tapados o cortados.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

Ismael ve la cabecera en dos filas y la lee de un vistazo. Lo mira Ismael.
