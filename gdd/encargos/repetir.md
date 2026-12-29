# Volver a escuchar la que suena: ↺ desde el principio (y 🔁 repetir)

## Objetivo

Que el anfitrión y los administradores puedan volver a escuchar la canción que suena sin buscarla: ↺ la pone desde el principio. Petición de Ismael (29/12): «Repetir una canción y/o ponerla al inicio de la canción para volverla a escuchar». Eligió ↺ y 🔁, y aprobó el encargo («aprobado», 29/12).

🔁 «Repetir una vez» queda fuera de este encargo por ahora. Lo aprobado era meter una copia de la que suena como primera de la cola, pero la base de datos no lo permite: el índice `queue_items_no_dup_idx` impide que la misma canción esté a la vez sonando y en la cola. Ismael decide cómo hacerlo; cuando lo haga, se añade aquí con su visto bueno.

## Qué debe ser cierto

1. Dado que soy anfitrión o admin y suena una canción, cuando pulso ↺ «Desde el principio» en «Sonando ahora», entonces la canción vuelve al segundo 0 en el dispositivo reproductor y la barra de todos vuelve a empezar. *Test de la lógica (la que suena pasa a started_at = ahora, sin pausa) y a mano en el reproductor.*
2. Dado que la canción estaba en pausa, cuando pulso ↺, entonces vuelve al principio y sigue sonando. *Test.*
3. Dado que soy invitado, entonces no veo ↺ y el servidor lo rechaza (mismo permiso que «Saltar»). *Test de permiso y a mano.*
4. Dado que la escucha individual está activa, entonces ↺ no sale y el servidor lo rechaza. *A mano y test si se puede.*
5. Dado que la canción ya no es la que suena (otra petición pasó de canción), cuando llega ↺, entonces no cambia nada. *Test.*

## Qué no puede pasar

- Que cambie la cola, el orden o el ranking, o que la canción cuente como sonada o saltada.
- Que se reinicie una canción de otra sala o una que no está sonando.

## Cómo sabremos si funcionó

En una fiesta, el anfitrión pulsa ↺ desde su móvil y la canción vuelve a empezar en la tele. Lo decide Ismael.
