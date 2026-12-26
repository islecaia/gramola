# Pasar el anfitrión a otra persona

## Objetivo

Que el anfitrión pueda dejar la sala en manos de otra persona, por ejemplo si se va de la fiesta o si otra persona va a llevar la música. Así nadie tiene que crear una sala nueva ni perder la cola. Es el nuevo requisito FR-042 de `docs/spec.md`. Lo aprobó Ismael el 26/12.

Diseño acordado:
- En «Gestionar sala» → Personas, el anfitrión ve «Hacer anfitrión» en cada persona que está dentro de la sala, sin contarse a sí mismo ni a los expulsados.
- Antes de hacer el cambio, pide confirmación: «¿Pasar el anfitrión a X? Tú pasarás a ser administrador.».
- Al confirmar, X pasa a anfitrión y el anfitrión antiguo pasa a administrador, todo en una sola operación atómica. Nunca puede haber una sala sin anfitrión ni con dos. Todos lo ven al momento.
- Migración `0012_traspasar_anfitrion.sql`, que ejecuta Ismael. Crea la función `public.traspasar_anfitrion(p_sala uuid, p_antiguo uuid, p_nuevo uuid) returns boolean`, que hace los dos cambios dentro de una sola transacción:
  1. el antiguo pasa de `host` a `admin`;
  2. el nuevo pasa a `host`, solo si es de esa sala y no está expulsado.

  Si algo falla, no cambia nada. Solo la puede llamar el servidor: se le quita el permiso a `anon` y `authenticated`. El índice único `participants_one_host_idx` (un solo anfitrión por sala) no se toca.
- Ruta: `PATCH /api/salas/[codigo]/participantes/[id]` con `{ token, anfitrion: true }`, que llama a la función con `rpc`.
- En `src/lib/permisos.ts`:
  - acción nueva `traspasarAnfitrion`, solo para `host`;
  - `motivoNoTraspasar(yo: Participante, otro: { id: string; rol: Rol; fuera: boolean }): string | null`, que devuelve, en este orden:
    1. «Solo el anfitrión puede pasar el anfitrión.» si `yo` no es anfitrión;
    2. «Ya eres el anfitrión.» si `otro` es `yo`;
    3. «No puedes pasar el anfitrión a alguien que está fuera de la sala.» si `otro.fuera`;
    4. null si se puede.

## Qué debe ser cierto

1. **Pasarlo con confirmación.** El anfitrión pulsa «Hacer anfitrión» en Luis y confirma. Entonces Luis aparece como «Anfitrión» y quien lo era como «Administrador», en todos los dispositivos y sin recargar. Si cancela, no cambia nada.
   - Test: `motivoNoTraspasar` devuelve null para el anfitrión con un invitado o un administrador que están dentro.
   - A mano: dos dispositivos.
2. **Solo el anfitrión.** Un administrador o un invitado no ven el botón. Si lo intentan por la API, el servidor responde 403.
   - Test: `puede(rol, "traspasarAnfitrion")` es true solo para `host`, y `motivoNoTraspasar` devuelve el motivo 1 para un administrador y para un invitado.
3. **Ni a sí mismo ni a un expulsado.** El botón no aparece en la propia fila ni en los que están fuera. Si se intenta por la API, el servidor responde 403.
   - Test: los motivos 2 y 3, y el orden de los motivos.
4. **Siempre un solo anfitrión.** Nunca queda la sala con cero o con dos anfitriones, aunque falle algo a mitad.
   - Test: la migración crea la función, hace primero `admin` y después `host` dentro de la función, y quita el permiso de ejecutarla a `anon` y a `authenticated`.
   - A mano: en Supabase, después del traspaso hay exactamente una fila con `role = 'host'` en la sala.
5. **Lo demás sigue igual.** La música no se para, la cola no cambia y el reproductor sigue en el mismo dispositivo. El nuevo anfitrión puede cerrar la sala, quitar administradores y pasar el reproductor, y el antiguo ya no.
   - A mano.

## Qué no puede pasar

- Que una sala se quede sin anfitrión o con dos.
- Que alguien que no es el anfitrión pase el anfitrión.
- Que se pare la música, se pierdan canciones o cambie quién tiene el reproductor.
- Que la app falle si la migración aún no está aplicada: el servidor responde «Falta aplicar la migración 0012 en Supabase» y nada cambia.
- Cómo se deshace:
  1. revertir el PR;
  2. en Supabase, `drop function if exists public.traspasar_anfitrion(uuid, uuid, uuid);`.

  Los traspasos ya hechos se quedan como están.

## Cómo sabremos si funcionó

En una fiesta, el anfitrión se va antes de tiempo, pasa el anfitrión a otra persona y la sala sigue igual, sin parar la música. Lo mira Ismael con dos dispositivos.
