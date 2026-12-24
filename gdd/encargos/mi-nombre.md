# Mi nombre: verlo y cambiarlo, sin nombres repetidos

## Objetivo

Que cada persona de la sala (invitado, administrador o anfitrión) vea con qué nombre la ven los demás y pueda cambiarlo, y que en una sala no haya dos personas con el mismo nombre. Amplía HU2 y FR-002/FR-003 de `docs/spec.md` y sustituye el caso límite «los repetidos se admiten con un sufijo». Aprobado por Ismael el 24/12.

Diseño acordado:
- En la cabecera de la sala, «Eres Ana ✎ · Invitado». Al pulsar el lápiz, campo con «Guardar» y «Cancelar».
- Cada uno cambia solo el suyo. De 1 a 27 caracteres (espacios de más se quitan).
- Dos nombres son el mismo sin distinguir mayúsculas, tildes ni espacios de más («Ana», «ana», «ÁNA», « Ana »).
- Si el nombre ya lo tiene otra persona de la sala: «Ese nombre ya lo usa alguien en esta sala. Elige otro.» También al entrar en la sala: ya no se añade el sufijo «Ana 2».
- Funciones nuevas en `src/lib/nombres.ts`: `nombreOcupado(alias, otros, miId?)`, `nombreLibre(db, salaId, alias, miId?)`, `cambiarNombre(db, salaId, yo, crudo)` y la constante `MENSAJE_NOMBRE_OCUPADO`. Ruta nueva `PATCH /api/salas/[codigo]/nombre` con `{ token, alias }`.

## Qué debe ser cierto

1. **Cambiar el propio nombre.** Dado que soy «Ana» en la sala, cuando guardo «Lucía» y nadie se llama así, entonces mi nombre pasa a ser «Lucía», sigo con mi rol y mis canciones, y todos ven «Lucía» sin recargar. Test: `cambiarNombre` actualiza solo mi fila de `participants` en esa sala. A mano: dos navegadores en la misma sala.
2. **Nombre ocupado al cambiar.** Dado que «Luis» ya está en la sala, cuando intento llamarme «luis», «LUÍS» o « Luis », entonces no cambia y veo «Ese nombre ya lo usa alguien en esta sala. Elige otro.» Test: `nombreOcupado`, `nombreLibre` y `cambiarNombre` (409, sin update).
3. **Mi propio nombre no cuenta como ocupado.** Dado que soy «Ana», cuando guardo «Ana» o «ana», entonces no da error («ana» queda guardado tal cual). Test: `cambiarNombre` con `miId`.
4. **Nombre vacío.** Cuando guardo solo espacios, entonces no cambia y veo «Escribe tu nombre.» Test: `cambiarNombre` (400, sin consultas de escritura).
5. **Nombre ocupado al entrar.** Dado que «Luis» ya está en la sala, cuando alguien entra como «luis», entonces no entra y ve el mismo aviso para elegir otro (ya no se le pone «luis 2»). Test: `nombreLibre`. A mano: entrar en la sala con un nombre repetido.

## Qué no puede pasar

- Que alguien cambie el nombre de otra persona: la ruta usa el participante del token, nunca un id que mande el navegador.
- Que se pierda el rol, las canciones puestas o la sesión al cambiar el nombre (solo se actualiza la columna `alias`).
- Que se toquen los nombres que ya existen: si en una sala antigua hay «Ana» y «ana», se quedan así.
- Que alguien expulsado pueda cambiar su nombre (la ruta usa `abrirSalaConSesion`, que lo rechaza).
- Sin cambios en la base de datos: la restricción `unique (room_id, alias)` sigue igual; si salta (dos cambios a la vez), se responde con el mismo aviso. Para deshacerlo basta con revertir el PR.

## Cómo sabremos si funcionó

En la próxima fiesta, nadie pregunta «¿quién es Ana 2?» y quien entró con un nombre raro lo cambia sin salir de la sala. Ismael lo mira en una sala real con varios móviles: el nombre nuevo sale en la cabecera, en «la puso…» de la cola y en «Ya han sonado», y no se puede repetir un nombre.
