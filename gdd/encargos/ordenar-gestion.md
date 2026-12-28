# Ordenar «Gestionar sala»

## Objetivo

Que «Gestionar sala» sea más fácil de usar. Hoy la pestaña Ajustes acumula diez apartados seguidos. Se reparten en tres pestañas con sentido: quién está, cómo suena la música y cómo funciona la sala. Lo pidió y lo aprobó Ismael el 28/12. No cambia ningún requisito de `docs/spec.md`: solo dónde está cada cosa.

Diseño acordado (pestañas en este orden):
- **Personas:**
  - la lista de participantes, con roles, administradores, hacer anfitrión, sacar y readmitir (lo de hoy);
  - «Bloquear entrada»;
  - «Nombres ocultos».
- **Sala:**
  - «QR y lista en la pantalla grande»;
  - «Fotos a partir de»;
  - al final y separado, «Cerrar sala».
- **Lista:**
  - «Repartir turnos»;
  - «Bloqueo tras sonar»;
  - «Duración máxima de una canción»;
  - «Escucha individual»;
  - «Importar lista»;
  - al final, el modo por estilos y los estilos de la sala. Es lo que hoy es la pestaña Estilos, que deja de existir.
- Al volver a abrir «Gestionar sala», se abre en la última pestaña usada en ese dispositivo (se guarda en `localStorage`). La primera vez, en Personas.
- Los invitados ven lo mismo que hoy (participantes, reglas y estilos, sin poder cambiarlos), repartido igual. Como en «Sala» no hay nada que puedan ver, a ellos no se les muestra esa pestaña.
- Ningún ajuste cambia de comportamiento, de texto ni de permisos. Sin migración ni cambios en las rutas.
- Lógica pura nueva en `src/lib/pestanas-gestion.ts`:
  - `type PestanaGestion = "personas" | "sala" | "lista"`;
  - `NOMBRE_PESTANA: Record<PestanaGestion, string>`, que da «Personas», «Sala» y «Lista»;
  - `pestanasVisibles(puedeGestionar: boolean): PestanaGestion[]`, que devuelve `["personas", "sala", "lista"]` con true y `["personas", "lista"]` con false;
  - `CLAVE_PESTANA = "gramola-pestana-gestion"`;
  - `pestanaInicial(guardada: string | null, puedeGestionar: boolean): PestanaGestion`, que devuelve la guardada si es una de las visibles para ese permiso y, si no, `"personas"`.

## Qué debe ser cierto

1. **Tres pestañas ordenadas.** El anfitrión abre «Gestionar sala» y ve Personas, Sala y Lista, cada una con lo indicado. Todo lo que había sigue estando en algún sitio.
   - Test: `pestanasVisibles(true)` y `NOMBRE_PESTANA`.
   - A mano: recorrer las tres.
2. **Recuerda la pestaña.** Si el anfitrión deja abierta Lista y vuelve más tarde, se abre en Lista.
   - Test: `pestanaInicial("lista", true)` es `"lista"`. Con null, un valor desconocido o `"estilos"` (la pestaña antigua) da `"personas"`.
   - A mano.
3. **Invitados.** Un invitado ve Personas y Lista, sin botones para cambiar nada, y no ve Sala.
   - Test: `pestanasVisibles(false)`. `pestanaInicial("sala", false)` es `"personas"`.
   - A mano.
4. **Todo funciona igual.** Cada ajuste se guarda y se aplica como antes.
   - Test: los tests de siempre siguen en verde.
   - A mano: cambiar un ajuste de cada pestaña.

## Qué no puede pasar

- Que desaparezca algún ajuste o que alguien vea un botón que antes no veía.
- Que cambie el comportamiento de algún ajuste.
- Que falle si `localStorage` no está disponible (modo privado): entonces se abre en Personas.
- Cómo se deshace: revertir el PR.

## Cómo sabremos si funcionó

El anfitrión encuentra cada ajuste a la primera, sin bajar por una lista larga. Lo mira Ismael.
