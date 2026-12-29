# Volver a escuchar la que suena: ↺ desde el principio (y 🔁 repetir)

## Objetivo

Que el anfitrión y los administradores puedan volver a escuchar la canción que suena sin buscarla: ↺ la pone desde el principio. Petición de Ismael (29/12): «Repetir una canción y/o ponerla al inicio de la canción para volverla a escuchar». Eligió ↺ y 🔁, y aprobó el encargo («aprobado», 29/12).

🔁 «Repetir una vez»: lo aprobado al principio era meter una copia de la que suena como primera de la cola, pero la base de datos no lo permite (el índice `queue_items_no_dup_idx` impide que la misma canción esté a la vez sonando y en la cola). Ismael eligió en su lugar (29/12, tarjeta «Marca en la que suena, sin SQL»): se marca la que suena con `skip_reason = 'repetir'` (un dato que hoy solo sirve para las saltadas); al acabar, vuelve a empezar una vez y después pasa a la siguiente. No aparece en la cola ni suma en el ranking.

## Qué debe ser cierto

1. Dado que soy anfitrión o admin y suena una canción, cuando pulso ↺ «Desde el principio» en «Sonando ahora», entonces la canción vuelve al segundo 0 en el dispositivo reproductor y la barra de todos vuelve a empezar. *Test de la lógica (la que suena pasa a started_at = ahora, sin pausa) y a mano en el reproductor.*
2. Dado que la canción estaba en pausa, cuando pulso ↺, entonces vuelve al principio y sigue sonando. *Test.*
3. Dado que soy invitado, entonces no veo ↺ y el servidor lo rechaza (mismo permiso que «Saltar»). *Test de permiso y a mano.*
4. Dado que la escucha individual está activa, entonces ↺ no sale y el servidor lo rechaza. *A mano y test si se puede.*
5. Dado que la canción ya no es la que suena (otra petición pasó de canción), cuando llega ↺, entonces no cambia nada. *Test.*
6. Dado que soy anfitrión o admin, cuando pulso 🔁 «Repetir una vez», entonces en «Sonando ahora» todos ven «🔁 Se repetirá una vez» y puedo quitarlo. *Test de la marca y a mano.*
7. Dada la marca puesta, cuando la canción acaba, entonces vuelve a empezar desde el principio, sin la marca, y la cola no cambia; cuando acaba otra vez, pasa a la siguiente y queda como sonada. *Test.*
8. Dada la marca puesta, cuando alguien salta la canción o pone otra ya, entonces se salta como siempre (la marca no la retiene). *Test.*
9. Dado que soy invitado o la escucha individual está activa, entonces no veo 🔁 y el servidor lo rechaza. *A mano.*

## Qué no puede pasar

- Que cambie la cola, el orden o el ranking, o que la canción cuente como sonada o saltada.
- Que se reinicie una canción de otra sala o una que no está sonando.

## Cómo sabremos si funcionó

En una fiesta, el anfitrión pulsa ↺ desde su móvil y la canción vuelve a empezar en la tele. Lo decide Ismael.
