# Escucha individual: una lista entre todos, cada uno la escucha a su ritmo

## Objetivo

Que en una sala con «Escucha individual» activa todos sigan añadiendo canciones a la misma lista, pero cada persona la escuche en su propio dispositivo, con su play, pausa, anterior y siguiente, sin interferir con los demás. Nuevo requisito FR-040 en `docs/spec.md`. Lo aprobó Ismael el 26/12. Ese día se acordó lo siguiente:
- la reproducción común y la pantalla grande se paran;
- cada uno recorre la lista y puede empezar por la canción que elija;
- al desactivarla, la sala vuelve a sonar como hoy desde donde estaba.

Limitación de YouTube: en el móvil, la música se para al bloquear la pantalla o cambiar de app, y así se avisa en la propia pantalla.

Diseño acordado:
- Migración `0010_escucha_individual.sql` (la ejecuta Ismael): `rooms.solo_listening boolean not null default false`.
- Interruptor «Escucha individual» en «Gestionar sala». Lo usa quien puede `cambiarAjustes` (anfitrión y administradores). Llama a `PATCH /api/salas/[codigo]` con `{ token, escuchaIndividual: boolean }`. Al activarla, la canción que suena en la sala se queda en pausa en su segundo (`pausarParaEscucha`).
- Funciones nuevas en `src/lib/escucha-individual.ts`:
  - `EstadoEscucha = { actual: string | null; escuchadas: string[] }`, que se guarda en el dispositivo.
  - `claveEscucha(codigo)`: la clave de `localStorage`, `gramola:escucha:CODIGO`.
  - `leerEstadoEscucha(texto)`: lee lo guardado. Si falta o está mal, devuelve `{ actual: null, escuchadas: [] }`.
  - `listaIndividual(sonando, cola)`: la canción que estaba sonando en la sala (si hay) y después la cola en el orden de la sala, sin repetidas.
  - `inicioIndividual(lista, estado)`: por dónde se empieza:
    1. `estado.actual`, si sigue en la lista;
    2. si no, la primera de la lista que no esté escuchada;
    3. si no, la primera;
    4. con la lista vacía, null.
  - `siguienteIndividual(lista, actual, escuchadas)`: la siguiente después de `actual`, o null si es la última. Si `actual` ya no está en la lista, la primera sin escuchar.
  - `anteriorIndividual(lista, actual)`: la de antes, o null si es la primera o si `actual` ya no está en la lista.
  - `marcarEscuchada(estado, id)`: añade `id` a `escuchadas` sin repetirlo y devuelve un estado nuevo.
  - `pausarParaEscucha(db, salaId, ahora)`: si en la sala suena una canción sin pausa, la deja en pausa en el segundo en que va, usando `cambiosPosicion` de `reproductor.ts`. Si ya estaba en pausa o no suena nada, no hace nada.
- En la sala, con la escucha individual activa:
  - En lugar de «Sonando ahora», cada uno ve su propio reproductor de YouTube con ▶/⏸, ⏮ y ⏭.
  - Al terminar una canción, pasa sola a la siguiente y la marca como escuchada. Si una no se puede reproducir, salta a la siguiente.
  - En «A continuación», cada canción tiene un ▶ personal y una marca «✓» en las ya escuchadas. Desaparecen el ▶ de «Poner ya» y el botón «Saltar».
- El reproductor de la sala sigue en su dispositivo, pero parado: no carga vídeos ni pasa a la siguiente. En la pantalla grande cambia el vídeo por «Escucha individual: cada uno escucha la lista en su móvil», con el QR y «A continuación» en la franja.

## Qué debe ser cierto

1. **Desactivada por defecto.** Dada una sala nueva o una que ya existía, cuando nadie toca el interruptor, entonces todo suena como hoy. Test: la migración añade `solo_listening boolean not null default false`. A mano: sala sin tocar.
2. **Cada uno a su ritmo.** Con la escucha activa, cuando Ana pulsa ▶ en la tercera canción y Luis en la primera, cada uno oye la suya. Pausar, saltar o volver atrás en un móvil no cambia nada en el otro ni en la cola común. Test: `inicioIndividual`, `siguienteIndividual` y `anteriorIndividual` con listas y estados de ejemplo. Las funciones no escriben en la base. A mano: dos móviles.
3. **La lista crece y no se gasta.** Una canción añadida aparece al final de la lista de todos, y escuchar una no la quita de la lista de nadie. Test: `listaIndividual` pone primero la que sonaba, después la cola en su orden y sin repetidas; `marcarEscuchada` no repite.
4. **Sigue donde iba.** Al recargar, cada dispositivo sigue en su canción y conserva las marcadas como escuchadas. Si quitaron la canción en la que iba, empieza por la primera sin escuchar. Test: `leerEstadoEscucha` con un texto válido, vacío o roto; `inicioIndividual` cuando `actual` ya no está.
5. **Se para la sala y vuelve donde estaba.** Al activarla, la canción que sonaba en la sala se queda en pausa en su segundo. Al desactivarla, el reproductor de la sala sigue desde ahí, como hoy. Solo el anfitrión y los administradores cambian el interruptor. Test: `pausarParaEscucha` pausa solo la que suena sin pausa, en el segundo correcto, y no toca nada más. A mano: activar y desactivar con la pantalla grande abierta.

## Qué no puede pasar

- Que la escucha de uno cambie el estado de la cola común. Lo escuchado se guarda solo en el dispositivo.
- Que se pierdan o se gasten canciones al activar o desactivar la escucha.
- Que un invitado active o desactive la escucha: el servidor comprueba `cambiarAjustes` (403).
- Que la app falle si la migración aún no está aplicada: sin la columna, la escucha se comporta como desactivada.
- Que cambien las reglas al añadir canciones (bloqueo, duración, estilos, entrada bloqueada) ni «Ya han sonado».
- Limitación asumida: en el móvil, la música se para con la pantalla bloqueada, porque así funciona YouTube incrustado.
- Cómo se deshace: revertir el PR y, en Supabase, `alter table public.rooms drop column if exists solo_listening;`.

## Cómo sabremos si funcionó

En una sala con la escucha individual activa, varias personas añaden canciones y cada una las escucha con cascos en su móvil, a su ritmo, sin pisarse. Al desactivarla, la sala vuelve a sonar donde estaba. Lo mira Ismael con dos o tres móviles.
