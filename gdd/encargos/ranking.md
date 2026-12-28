# Ranking

## Objetivo

Un poco de pique sano en la fiesta: ver quién pone más canciones, con el top 3 en la tele. Es el nuevo requisito FR-051 de `docs/spec.md`. Lo aprobó Ismael el 28/12, con su propio interruptor en Gestionar sala.

Diseño acordado:
- **Qué cuenta.** Por cada persona, sus canciones en cola, sonando, sonadas y saltadas, incluidas las del historial vaciado.
- **Qué no cuenta:**
  - las quitadas (`removed`);
  - las de «Gramola» (`added_by` null, las aleatorias);
  - las de una persona que está fuera de la sala (expulsada ahora).
  - Quien tiene 0 canciones no sale.
- **Orden.** De más a menos canciones. Si dos personas empatan, va antes quien llegó antes a esa cifra, es decir, la que añadió antes su N-ésima canción. Si aun así empatan, se ordena por alias.
- **Tele.** «🏆 Top 3», con 🥇🥈🥉, alias y número, en la franja lateral de la pantalla grande, debajo del QR y de la lista. Se actualiza en tiempo real. Solo sale si se cumplen las tres cosas:
  - «QR y lista en la pantalla grande» está activo;
  - el interruptor nuevo «Ranking en la pantalla grande» está activo;
  - «Nombres ocultos» está apagado.
- **Móvil.** El ranking completo va en Gestionar sala → Personas, y lo ven todos. Con «Nombres ocultos» activo, los invitados no lo ven; el anfitrión y los admins sí (`veNombres`).
- **Interruptor.** «Ranking en la pantalla grande» va en Gestionar sala → Sala, debajo de «QR y lista en la pantalla grande». Lo cambian el anfitrión y los admins, con la acción `cambiarAjustes`, que ya existe.

Cómo se hace:
- **Migración** `0017_ranking.sql`: `rooms.show_ranking boolean not null default true`.
- **API.** `PATCH /api/salas/[codigo]` acepta `{ token, mostrarRanking: boolean }`.
- **Ajustes.** `AjustesSala.mostrarRanking: boolean` sale de `show_ranking`. Sin la columna, vale true.
- **Lógica pura nueva** en `src/lib/ranking.ts`:
  - `TOP_TELE = 3` y `MEDALLAS = ["🥇", "🥈", "🥉"]`.
  - `calcularRanking(canciones: readonly { anadidaPor: string | null; estado: EstadoCancion; anadidaEl: string }[], personas: readonly { id: string; alias: string; fuera: boolean }[]): { id: string; alias: string; canciones: number }[]` calcula la lista con las reglas de arriba. Una persona que no está en `personas` no sale. No modifica la entrada.
  - `rankingEnTele(a: { mostrarFranja: boolean; mostrarRanking: boolean; nombresOcultos: boolean }): boolean` es true solo si la franja y el ranking están activos y los nombres no están ocultos.

## Qué debe ser cierto

1. **Cuenta bien.** Si Ana tiene 3 canciones (una sonada, una saltada y una en cola), una quitada y Gramola 2, Ana sale con 3 y Gramola no sale.
   - Test: `calcularRanking` con todos los estados, null, una persona fuera y una que no está en la lista.
2. **Orden y empates.** Si Ana y Luis tienen 2 cada uno y Luis añadió su segunda antes, Luis va primero.
   - Test: el orden por número, el desempate por quién llegó antes y luego por alias, y que no modifica la entrada.
3. **Top 3 en la tele.** Con 5 personas, la franja enseña las 3 primeras con 🥇🥈🥉.
   - Test: `TOP_TELE` y `MEDALLAS`.
   - A mano.
4. **Se puede apagar.** Con «Ranking en la pantalla grande» apagado, o con la franja oculta, o con nombres ocultos, no sale en la tele.
   - Test: `rankingEnTele` en sus combinaciones.
   - A mano el interruptor.
5. **En el móvil.** En Gestionar sala → Personas se ve el ranking completo. Con nombres ocultos, un invitado no lo ve. A mano.

## Qué no puede pasar

- Que cuenten las quitadas o las de Gramola.
- Que salgan nombres en la tele con «Nombres ocultos» activo.
- Que un invitado cambie el interruptor (el servidor responde 403 por `cambiarAjustes`).
- Cómo se deshace: revertir el PR y, si se quiere, `alter table public.rooms drop column if exists show_ranking;`.

## Cómo sabremos si funcionó

En una fiesta, la gente mira el top 3 en la tele y comenta quién va ganando. Lo mira Ismael.
