# Poner ya cualquier canción de la cola

## Objetivo

Que el anfitrión o un administrador pueda hacer sonar al momento cualquier canción de «A continuación» (por ejemplo, la que pide el cumpleañero) sin esperar a que le toque. Si suena otra, pasa a «Ya han sonado» como saltada (igual que con «Siguiente») y empieza la elegida. Amplía HU4 y FR-017 de `docs/spec.md` con el requisito nuevo FR-038. Aprobado por Ismael el 26/12. La que sonaba queda como «saltada», según el encargo propuesto; si Ismael prefiere «sonada», se cambia.

Diseño acordado:
- Botón ▶ «Poner ya» en cada canción de «A continuación», solo para anfitrión y administradores (mismo permiso que «Saltar»: `puede(rol, "saltar")`).
- Acción nueva del reproductor: `POST /api/salas/[codigo]/reproductor` con `{ token, accion: "ponerYa", cancion }`, desde cualquier dispositivo de anfitrión o admin (como «saltar»).
- Función nueva en `src/lib/reproductor.ts`:
  - `ponerYa(db, salaId, participanteId, cancionId, ahora)` devuelve el id de la canción que suena;
  - devuelve null si esa canción ya no está en la cola de esta sala;
  - devuelve `undefined` si no se pudo.

## Qué debe ser cierto

1. **Con una sonando.** Dado que suena la canción A y en la cola están B, C y D, cuando el anfitrión pulsa ▶ en C, entonces A queda saltada con motivo «manual» (y `played_at`), C empieza a sonar, y B y D siguen en la cola en su orden. Test: `ponerYa` con el cliente falso.
2. **Sin ninguna sonando.** Dado que no suena nada y en la cola están B y C, cuando un admin pulsa ▶ en C, entonces empieza C y no se marca nada como saltado. Test: `ponerYa`.
3. **Canción que ya no está en la cola.** Si la elegida ya sonó, se quitó o es de otra sala, entonces no cambia nada (ni se salta la que suena) y se avisa «Esa canción ya no está en la cola.». Test: `ponerYa` devuelve null sin escrituras.
4. **La música no se para.** Si la elegida no se puede poner a sonar (otra petición se adelantó), entonces suena la siguiente de la cola como siempre, nunca nada. Test: `ponerYa` recurre a la lógica de «siguiente».
5. **Solo anfitrión y administradores.** Un invitado no ve el botón, y si llama al servidor se rechaza con 403. Test: tabla de permisos (`saltar`) ya existente. A mano: el botón no aparece en el móvil de un invitado.

## Qué no puede pasar

- Que suenen dos canciones a la vez: el índice «una sonando por sala» sigue igual y la elegida solo empieza si sigue «en cola».
- Que se pierda o se duplique una canción de la cola: solo cambian de estado la que sonaba y la elegida.
- Que cambie el bloqueo tras sonar: la que sonaba queda «saltada con motivo manual», que no cuenta para el bloqueo, igual que «Saltar».
- Que un invitado lo haga: se comprueba en el servidor con `puede(rol, "saltar")`.
- Sin cambios en la base de datos ni en `permisos.ts`. Para deshacerlo basta con revertir el PR.

## Cómo sabremos si funcionó

En una fiesta, cuando alguien pide «pon esta ya», el anfitrión la pone con un toque y la música no se corta más que el cambio de vídeo. Lo mira Ismael con el reproductor abierto en un dispositivo y pulsando ▶ desde otro móvil de admin.
