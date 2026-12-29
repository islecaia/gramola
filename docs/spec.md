# Especificación de Feature: Gramola, sala de música colaborativa para fiestas (MVP)

**Rama**: `001-sala-musica-colaborativa`
**Creada**: 2026-12-13
**Estado**: Lista para planificar
**Input**: Descripción del usuario: "Una aplicación colaborativa para fiestas en la que cualquiera se puede conectar a la misma sesión a través de internet y va poniendo a la cola la canción que quiere escuchar. La lista se va reproduciendo en el orden en el que se van metiendo las canciones. Buscar canciones con un buscador de YouTube. Botón para poner en pantalla grande los vídeos con el código QR para que cualquiera se pueda conectar. Se puede enviar el link de la sala. El anfitrión puede convertir invitados en administradores. Que no se repitan las canciones. Que no se pueda reproducir una canción durante un tiempo configurable en los ajustes de la sala."

## Contexto

- **Problema**: en una fiesta la música la controla una sola persona y su móvil; el resto tiene que pedirle canciones, pelearse por el altavoz o quedarse sin elegir.
- **Personas**:
  - **Anfitrión**: organiza la fiesta, tiene el dispositivo conectado al altavoz o a la tele y quiere que la música fluya sin estar pendiente.
  - **Invitado**: asistente con su móvil que quiere poner sus canciones sin instalar nada ni registrarse.
  - **Administrador**: invitado de confianza al que el anfitrión da poder para gestionar la cola.
- **Resultado deseado**: cualquiera en la fiesta añade canciones desde su móvil en segundos y suenan en orden justo de llegada, sin repeticiones.

### Otros casos de uso

El problema de fondo no es solo de fiestas: aparece siempre que **varias personas comparten un mismo altavoz** y solo una controla la música. La app sirve igual en estos casos, sin cambios en el MVP:

| Caso | Quién reproduce | Qué aporta la app |
|---|---|---|
| **Viaje en coche o furgoneta** | El móvil conectado al coche (Bluetooth o cable) | Los pasajeros añaden canciones desde su móvil y el conductor no toca nada; el bloqueo evita que la misma canción suene diez veces en el viaje. |
| **Piso compartido, residencia o barbacoa** | Un portátil o un móvil con altavoz | Todos ponen música sin pasarse el móvil; el anfitrión hace admins a los de confianza. |
| **Bodas, cumpleaños y eventos pequeños** | El ordenador conectado a la tele o al proyector | La pantalla grande con el QR invita a pedir canciones; los admins quitan lo que no encaja. |
| **Karaoke en casa** | La tele en pantalla grande | Se buscan vídeos de karaoke en YouTube y se cantan por turnos, en orden de llegada. |
| **Oficina o coworking** | Un ordenador con altavoz | Música de fondo elegida entre todos, con el bloqueo para no repetir. |
| **Gimnasio, clase dirigida o equipo deportivo** | El equipo de sonido de la sala | El monitor o el entrenador es el anfitrión y filtra; los alumnos proponen. |
| **Aula o taller** | El ordenador del aula | El profesor modera (admins) y el grupo propone música para trabajar. |
| **Bar pequeño o local de ensayo** | El ordenador del local | Los clientes piden por QR sin instalar nada; el bloqueo y el límite de 10 min mantienen la variedad. |

**Límites a tener en cuenta** (no cambian el MVP):
- En el **coche**, el móvil que reproduce necesita datos móviles y la pantalla encendida: los navegadores paran el vídeo de YouTube con la pantalla bloqueada o en segundo plano. Los pasajeros nunca deben pedir al conductor que use la app.
- En **locales abiertos al público**, poner música en un negocio puede requerir licencias (SGAE u otras); es responsabilidad del local.
- En todos los casos la música viene de YouTube, con su publicidad si la hay.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de Usuario 1 - Crear una sala (Prioridad: P1)

Como anfitrión, quiero crear una sala de música en un par de toques, para tener un espacio común donde mis invitados pongan canciones.

**Por qué esta prioridad**: sin sala no existe nada más.

**Test independiente**: crear una sala y comprobar que se obtiene un código, un enlace y un QR únicos, y que el creador queda como anfitrión.

**Escenarios de aceptación**:
1. **Dado** que estoy en la página de inicio, **Cuando** pulso "Crear sala" e indico un nombre de sala y mi alias, **Entonces** entro en la sala como anfitrión y veo su código, su enlace y su QR.
2. **Dado** que dejo el nombre de sala vacío, **Cuando** pulso "Crear sala", **Entonces** se crea con un nombre por defecto.

### Historia de Usuario 2 - Unirse a una sala por enlace, QR o código (Prioridad: P1)

Como invitado, quiero entrar en la sala escaneando un QR, abriendo un enlace o tecleando un código, para participar sin instalar nada ni registrarme.

**Por qué esta prioridad**: el valor de la app es colaborativo; sin invitados no hay fiesta.

**Test independiente**: con una sala creada, abrir su enlace desde otro dispositivo, poner un alias y ver la cola.

**Escenarios de aceptación**:
1. **Dado** que tengo el enlace de una sala activa, **Cuando** lo abro e introduzco un alias, **Entonces** entro como invitado y veo la canción actual y la cola.
2. **Dado** que estoy en la pantalla de inicio, **Cuando** introduzco un código de sala válido, **Entonces** se me pide alias y entro en la sala.
3. **Dado** que el código o enlace no corresponde a ninguna sala activa, **Cuando** intento entrar, **Entonces** veo un mensaje "Esta sala no existe o ha terminado" y la opción de crear una.
4. **Dado** que estoy en la sala, **Cuando** pulso "Compartir", **Entonces** puedo copiar el enlace o enviarlo con las opciones de compartir de mi dispositivo.

### Historia de Usuario 3 - Buscar en YouTube y añadir a la cola (Prioridad: P1)

Como invitado, quiero buscar una canción en YouTube y añadirla a la cola, para que suene cuando llegue su turno.

**Por qué esta prioridad**: es la acción principal de la app.

**Test independiente**: buscar un término, añadir un resultado y verlo al final de la cola en todos los dispositivos de la sala.

**Escenarios de aceptación**:
1. **Dado** que estoy en una sala, **Cuando** busco "bad bunny", **Entonces** veo una lista de resultados de YouTube con miniatura, título, canal y duración.
2. **Dado** que veo los resultados, **Cuando** pulso "Añadir" en uno, **Entonces** la canción se añade al final de la cola con mi alias y todos los participantes la ven aparecer sin recargar.
3. **Dado** que la búsqueda no devuelve resultados, **Cuando** termino de buscar, **Entonces** veo "No hay resultados" y una sugerencia de probar otros términos.
4. **Dado** que el servicio de búsqueda no está disponible o ha superado su límite diario, **Cuando** busco, **Entonces** veo un mensaje claro y puedo añadir la canción pegando un enlace de YouTube.

### Historia de Usuario 4 - Reproducción en orden de llegada (Prioridad: P1)

Como anfitrión, quiero que las canciones suenen solas en el orden en que se añadieron, para no tener que estar pendiente de la música.

**Por qué esta prioridad**: sin reproducción automática la cola no sirve.

**Test independiente**: añadir tres canciones y comprobar que suenan una tras otra en ese orden en el dispositivo reproductor.

**Escenarios de aceptación**:
1. **Dado** que hay canciones en la cola y el dispositivo del anfitrión está en modo reproductor, **Cuando** termina la canción actual, **Entonces** empieza automáticamente la siguiente y todos ven la cola actualizada.
2. **Dado** que la cola está vacía, **Cuando** termina la canción actual, **Entonces** el reproductor muestra "Añade una canción" junto al QR.
3. **Dado** que un vídeo no se puede reproducir (eliminado, bloqueado o con restricciones), **Cuando** le llega el turno, **Entonces** se salta automáticamente y se avisa en la cola.

### Historia de Usuario 5 - Sin canciones repetidas y bloqueo tras sonar (Prioridad: P1)

Como anfitrión, quiero que no se repitan canciones y que una canción que ya ha sonado no se pueda volver a poner durante un tiempo, para que la fiesta no se vuelva monótona.

**Por qué esta prioridad**: es una regla pedida explícitamente y diferencia la app de una simple cola.

**Test independiente**: intentar añadir una canción que ya está en la cola, y otra que acaba de sonar, y comprobar que ambas se rechazan con su motivo.

**Escenarios de aceptación**:
1. **Dado** que una canción ya está en la cola, **Cuando** alguien intenta añadirla, **Entonces** se rechaza con "Ya está en la cola (posición N)".
2. **Dado** que una canción sonó hace menos tiempo del bloqueo configurado, **Cuando** alguien intenta añadirla, **Entonces** se rechaza con "Ya sonó, podrás volver a ponerla en X minutos".
3. **Dado** que ha pasado el tiempo de bloqueo, **Cuando** alguien añade esa canción, **Entonces** se añade con normalidad.
4. **Dado** que estoy viendo resultados de búsqueda, **Cuando** un resultado está en la cola o bloqueado, **Entonces** aparece marcado y sin botón de añadir.

### Historia de Usuario 6 - Pantalla grande con QR (Prioridad: P1)

Como anfitrión, quiero poner la sala en pantalla grande (tele o proyector) con el vídeo y el QR visible, para que todos vean lo que suena y cualquiera se una escaneando.

**Por qué esta prioridad**: es el escaparate en la fiesta y la vía principal para que se unan invitados.

**Test independiente**: activar el modo pantalla grande y comprobar que se ve el vídeo a pantalla completa, el QR, la canción actual y las próximas.

**Escenarios de aceptación**:
1. **Dado** que soy anfitrión o administrador en el dispositivo reproductor, **Cuando** pulso "Pantalla grande", **Entonces** el vídeo ocupa toda la pantalla con un QR de la sala, el título actual, quién la puso y las 3 siguientes.
2. **Dado** que estoy en pantalla grande, **Cuando** escaneo el QR con un móvil, **Entonces** se abre el enlace de unirse a esa sala.
3. **Dado** que estoy en pantalla grande, **Cuando** pulso Escape o el botón de salir, **Entonces** vuelvo a la vista normal sin cortar la música.
4. **Dado** que soy anfitrión o administrador, **Cuando** apago «QR y lista en la pantalla grande» en Gestionar sala → Sala (desde cualquier dispositivo), **Entonces** la pantalla grande quita al momento la franja del QR y el vídeo ocupa toda la pantalla sin deformarse; quedan «Salir» (y «Siguiente») en una esquina. Al encenderlo, vuelve la franja. (Pedido por Ismael el 24/12.)

### Historia de Usuario 7 - Roles: hacer administradores a invitados (Prioridad: P2)

Como anfitrión, quiero convertir a invitados de confianza en administradores, para que me ayuden a gestionar la cola.

**Por qué esta prioridad**: muy útil en fiestas grandes, pero la app ya entrega valor sin ello.

**Test independiente**: promover a un invitado y comprobar que puede saltar y quitar canciones; degradarlo y comprobar que ya no puede.

**Escenarios de aceptación**:
1. **Dado** que soy anfitrión, **Cuando** abro la lista de participantes y pulso "Hacer admin" en un invitado, **Entonces** ese invitado pasa a administrador y lo ve reflejado al instante.
2. **Dado** que soy administrador, **Cuando** salto la canción actual, quito una canción o la muevo en la cola, **Entonces** el cambio se aplica para todos.
3. **Dado** que soy invitado, **Cuando** miro la cola, **Entonces** no veo controles de saltar, quitar ni reordenar (salvo quitar mis propias canciones).
4. **Dado** que soy anfitrión, **Cuando** pulso "Quitar admin" en un administrador, **Entonces** sus permisos se revocan y vuelve a ser invitado al instante.
5. **Dado** que soy administrador, **Cuando** pulso "Hacer admin" en un invitado, **Entonces** ese invitado pasa a administrador.
6. **Dado** que soy administrador, **Cuando** miro a otros administradores o al anfitrión, **Entonces** no puedo quitarles permisos: solo el anfitrión puede quitar permisos de administrador.

### Historia de Usuario 8 - Ajustes de la sala (Prioridad: P2)

Como anfitrión o administrador, quiero configurar las reglas de la sala, para adaptarla a cada fiesta.

**Por qué esta prioridad**: el bloqueo funciona con un valor por defecto; poder cambiarlo es una mejora.

**Test independiente**: cambiar el tiempo de bloqueo y comprobar que se aplica a nuevas peticiones.

**Escenarios de aceptación**:
1. **Dado** que soy anfitrión o administrador, **Cuando** cambio el "tiempo de bloqueo tras sonar" a 30 minutos, **Entonces** las canciones que sonaron hace menos de 30 minutos quedan bloqueadas.
2. **Dado** que soy anfitrión o administrador, **Cuando** elijo bloqueo "definitivo", **Entonces** ninguna canción que ya haya sonado puede volver a pedirse en esa sala.
3. **Dado** que soy invitado, **Cuando** abro la sala, **Entonces** puedo ver las reglas pero no cambiarlas.
4. **Dado** que introduzco un valor fuera de rango, **Cuando** guardo, **Entonces** se me indica el rango permitido.

### Historia de Usuario 9 - Modo por estilos: bloques por orden de llegada (Prioridad: P2)

Como anfitrión, quiero agrupar las canciones por estilo musical y que suenen en bloques de N canciones por estilo, pasando de un estilo a otro según el orden de la cola, para que la fiesta tenga variedad y no se quede atascada en un solo género.

**Por qué esta prioridad**: diferencia mucho la app y aporta valor en fiestas con gustos variados, pero la cola en orden de llegada (P1) funciona sin ella.

**Test independiente**: con el modo activado y 5 canciones por bloque, añadir 15 canciones de 3 estilos mezcladas (la primera de latino, luego una de pop, luego una de rock…) y comprobar que suenan 5 de latino, 5 de pop y 5 de rock: cada bloque es del estilo de la siguiente canción de la cola.

**Escenarios de aceptación**:
1. **Dado** que el modo por estilos está activado, **Cuando** añado una canción, **Entonces** el sistema le asigna automáticamente uno de los estilos de la sala y me muestra cuál.
1b. **Dado** que añadí una canción y el estilo asignado no corresponde, **Cuando** lo cambio por otro de la lista desde la cola, **Entonces** la canción pasa al bloque del estilo que elegí. Al añadir no se pregunta ni se muestra nada más: la canción entra directamente con el estilo detectado.
1c. **Dado** que el sistema no logra identificar el estilo, **Cuando** añado la canción, **Entonces** se le asigna «Otros» y puedo cambiarlo.
2. **Dado** que hay 15 canciones (pop, rock, latino) y el bloque es de 5, **Cuando** se reproduce la cola, **Entonces** el primer bloque es del estilo de la primera canción de la cola, y dentro de cada bloque suenan en el orden de la cola.
3. **Dado** que termina un bloque, **Cuando** toca la siguiente canción, **Entonces** suena el estilo de la siguiente canción de la cola que sea de otro estilo (si solo quedan canciones del mismo estilo, sigue con ellas).
4. **Dado** que a un estilo le quedan menos canciones que el tamaño del bloque, **Cuando** le toca su turno, **Entonces** suenan las que tenga y se pasa a otro estilo sin esperar.
5. **Dado** que un estilo de la sala no tiene canciones en la cola, **Cuando** se reproduce la cola, **Entonces** no aparece ni hace esperar.
6. **Dado** que soy anfitrión o administrador, **Cuando** cambio el estilo de una canción de la cola, **Entonces** se recoloca en el bloque correspondiente.
7. **Dado** que el modo por estilos está desactivado, **Cuando** se reproduce la cola, **Entonces** suena en orden de llegada sin agrupar (comportamiento por defecto).
8. **Dado** que estoy en la sala, **Cuando** miro la cola con el modo activo, **Entonces** la veo agrupada por bloques con el nombre del estilo.

### Historia de Usuario 10 - Ver lo que ya ha sonado (Prioridad: P2)

Como participante, quiero ver qué canciones han sonado ya en la sala, para recordar una canción que me gustó y saber por qué alguna está bloqueada.

**Por qué esta prioridad**: pedida tras probar la app (15/12/2026); da contexto a la regla de bloqueo, pero la fiesta funciona sin ella.

**Test independiente**: dejar sonar dos canciones y saltar otra, y comprobar que las tres aparecen en «Ya sonaron» en orden inverso, con la saltada marcada.

**Escenarios de aceptación**:
1. **Dado** que han sonado canciones en la sala, **Cuando** abro «Ya sonaron», **Entonces** veo las canciones de la más reciente a la más antigua, con título, quién la puso y la hora.
2. **Dado** que una canción se saltó (a mano o porque no se podía reproducir), **Cuando** miro «Ya sonaron», **Entonces** aparece marcada como «saltada».
3. **Dado** que todavía no ha sonado nada, **Cuando** miro la sala, **Entonces** no aparece la lista.

### Historia de Usuario 11 - Estilos no admitidos (Prioridad: P3)

Como anfitrión, quiero marcar estilos que no se admiten en mi fiesta (por ejemplo, reggaetón), para que esas canciones no entren en la cola.

**Por qué esta prioridad**: lo pidió Ismael el 23/12, cuando el resto ya funcionaba. Depende de la detección de estilo (HU9), que a veces falla.

**Test independiente**: marcar «Latino» como no admitido, intentar añadir una canción de Karol G y comprobar que no entra y que se ve «En esta sala no se admite Latino»; las latinas que ya esperaban han salido de la cola.

**Escenarios de aceptación**:
1. **Dado** que soy anfitrión o administrador, **Cuando** marco un estilo de la sala como «No admitido» y guardo, **Entonces** las canciones de ese estilo que esperan salen de la cola.
2. **Dado** que un estilo no se admite, **Cuando** alguien añade una canción que se detecta de ese estilo, **Entonces** no entra y ve «En esta sala no se admite [estilo]». Funciona aunque «Agrupar por estilo» esté apagado.
3. **Dado** que soy anfitrión o administrador y una canción se ha rechazado por un estilo mal detectado, **Cuando** pulso «Añadirla igualmente», **Entonces** entra como «Otros» y puedo ponerle su estilo desde la cola.
4. **Dado** que una canción espera en la cola, **Cuando** abro su selector de estilo, **Entonces** los estilos no admitidos no aparecen.
5. **Dado** que miro los estilos de la sala, **Cuando** intento marcar «Otros» como no admitido, **Entonces** no se puede (es donde van las canciones que no se reconocen).

### Historia de Usuario 12 - Expulsar a alguien de la sala (Prioridad: P3)

Como anfitrión, quiero sacar de la sala a quien la esté liando, un rato o del todo, para que la fiesta siga bien.

**Por qué esta prioridad**: lo pidió Ismael el 23/12, cuando el resto ya funcionaba. En una fiesta casi nunca hace falta, pero cuando hace falta no hay otra forma de pararlo.

**Test independiente**: con dos dispositivos, el anfitrión saca al invitado durante 15 minutos; la pantalla del invitado cambia al momento a «Un administrador te ha sacado de esta sala», sus canciones que esperaban salen de la cola y no puede volver a entrar hasta que pase el tiempo o el anfitrión le readmita.

**Escenarios de aceptación**:
1. **Dado** que soy anfitrión, **Cuando** en «Personas» pulso «Expulsar» en un invitado o un administrador y escribo los minutos (de 1 a 1440; por defecto 15) o elijo «Sin límite», **Entonces** sale de la sala y sus canciones que esperan salen de la cola.
2. **Dado** que soy administrador, **Cuando** miro «Personas», **Entonces** puedo expulsar a invitados, pero no al anfitrión ni a otros administradores.
3. **Dado** que me han expulsado, **Cuando** estoy en la sala, **Entonces** mi pantalla cambia al momento a «Un administrador te ha sacado de esta sala» y, si es temporal, cuánto falta para poder volver. No puedo buscar, añadir ni ver la cola.
4. **Dado** que me han expulsado, **Cuando** recargo o vuelvo a abrir el enlace desde el mismo navegador, aunque intente entrar con otro alias, **Entonces** veo el mismo aviso mientras dure la expulsión.
5. **Dado** que la expulsión era temporal, **Cuando** pasa el tiempo, **Entonces** vuelvo a entrar solo, con mi alias de antes, sin recargar.
6. **Dado** que soy anfitrión (o administrador, si el expulsado era invitado), **Cuando** pulso «Readmitir» en «Sacados de la sala», **Entonces** su pantalla vuelve a la sala sola, sin recargar.

### Historia de Usuario 13 - Otra vez: volver a poner una canción que ya sonó (Prioridad: P3)

Como participante, quiero volver a poner con un toque una canción de «Ya sonaron», para repetir la que más ha gustado sin tener que buscarla.

**Por qué esta prioridad**: lo pidió Ismael el 23/12, cuando el resto ya funcionaba. Ahorra una búsqueda; la fiesta funciona sin ello.

**Test independiente**: con el bloqueo de la sala en 0 minutos, dejar sonar una canción, pulsar «Otra vez» en «Ya sonaron» y comprobar que vuelve al final de la cola a mi nombre; con el bloqueo en 60 minutos, comprobar que un invitado ve el botón apagado con «Ya sonó · disponible en N min» y que el anfitrión puede «Ponerla igualmente».

**Escenarios de aceptación**:
1. **Dado** que una canción ya sonó y no está bloqueada, **Cuando** pulso «Otra vez», **Entonces** entra al final de la cola a mi nombre, con su estilo y las reglas de siempre.
2. **Dado** que una canción sigue bloqueada tras sonar, **Cuando** la miro en «Ya sonaron» como invitado, **Entonces** el botón está apagado y veo el motivo («Ya sonó · disponible en 42 min» o «Ya sonó en esta sala»).
3. **Dado** que soy anfitrión o administrador y una canción sigue bloqueada, **Cuando** pulso «Ponerla igualmente», **Entonces** entra en la cola aunque esté bloqueada.
4. **Dado** que la canción ya está sonando o en la cola, **Cuando** la miro en «Ya sonaron», **Entonces** no hay botón y pone «Está sonando» o «Ya está en la cola».
5. **Dado** que su estilo no se admite en la sala, **Cuando** pulso «Otra vez», **Entonces** veo «En esta sala no se admite [estilo]», como al buscarla (y anfitrión y admins pueden «Añadirla igualmente»).

### Historia de Usuario 14 - Exportar e importar la lista (Prioridad: P3)

Como anfitrión, quiero sacar la lista de la sala a Excel y llevarme una copia a otra sala, para guardar lo que sonó en la fiesta y repetir la misma música otro día.

**Por qué esta prioridad**: lo pidió Ismael el 24/12, cuando el resto ya funcionaba. La fiesta funciona sin ello.

**Test independiente**: exportar «Todo» en Excel y comprobar que se abre en columnas con las tildes bien; exportar la copia, importarla en otra sala nueva y comprobar que la cola tiene las mismas canciones en el mismo orden.

**Escenarios de aceptación**:
1. **Dado** que estoy en una sala, **Cuando** pulso «Exportar» en «A continuación», elijo «Todo», «Solo la cola» o «Solo «Ya han sonado»» y pulso «Excel (.csv)», **Entonces** se descarga un archivo que Excel abre en columnas (Lista, Título, Artista o canal, Enlace, Estilo, Puesta por, Fecha) con una fila por canción, en el orden de la sala: la que suena, la cola en el orden en que va a sonar y las que ya sonaron.
2. **Dado** lo mismo, **Cuando** pulso «Copia para otra sala», **Entonces** se descarga un archivo .json con las mismas canciones y su duración.
3. **Dado** que soy anfitrión o administrador de otra sala, **Cuando** en Gestionar sala → Lista → «Importar lista» subo esa copia, **Entonces** veo cuántas canciones se añadirán y cuáles se saltan y por qué (ya están en la cola, repetidas, bloqueadas tras sonar, estilo no admitido o más de 10 minutos), y al confirmar se añaden al final de la cola, en el orden del archivo y a mi nombre.
4. **Dado** que importo, **Cuando** no marco «Incluir también las que ya sonaron», **Entonces** solo entran la que sonaba y la cola de la sala de origen.
5. **Dado** que tengo una copia exportada desde GramolaILC, **Cuando** la importo, **Entonces** se acepta igual (la duración se consulta a YouTube y se saltan los vídeos que ya no existen).
6. **Dado** que una canción de la copia tiene un estilo, **Cuando** la importo, **Entonces** toma el estilo de esta sala con el mismo nombre o, si no existe, «Otros».

### Casos límite

- ¿Qué pasa si el anfitrión cierra el navegador? La sala sigue existiendo y la cola se conserva; al volver, recupera su rol.
- ¿Qué pasa si dos personas añaden la misma canción a la vez? Solo una entra; la otra recibe el aviso de duplicado.
- ¿Qué pasa si alguien intenta activar el modo reproductor en un segundo dispositivo? Solo hay un reproductor por sala; se le indica que ya hay uno activo y el anfitrión puede pasar el reproductor a ese dispositivo.
- ¿Qué pasa si un invitado recarga la página? Vuelve a la sala con el mismo alias y rol sin volver a escribirlo.
- ¿Qué pasa con alias repetidos o vacíos? Se rechazan los vacíos y los repetidos (FR-036): sin distinguir mayúsculas, tildes ni espacios de más, quien entra o cambia su nombre ve «Ese nombre ya lo usa alguien en esta sala. Elige otro.» Los nombres repetidos que ya existían antes del 24/12 se quedan como están.
- ¿Qué pasa con vídeos muy largos (mixes de 1 hora)? No se pueden añadir vídeos de más de 10 minutos; se muestran marcados en la búsqueda con el motivo.
- ¿Cuándo termina una sala? Cuando el anfitrión la cierra, o automáticamente tras 5 días sin actividad. Quien abra después su enlace ve "Esta sala ha terminado".
- Sin conexión: el invitado ve un aviso "Reconectando…" y sus acciones no se pierden en silencio.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir crear una sala sin registro, generando un código corto, un enlace y un QR únicos.
- **FR-002**: El sistema DEBE permitir unirse a una sala con alias, mediante enlace, QR o código, sin registro.
- **FR-003**: El sistema DEBE recordar el alias y el rol de cada participante en ese dispositivo al recargar.
- **FR-004**: El sistema DEBE permitir buscar vídeos de YouTube y mostrar miniatura, título, canal y duración.
- **FR-005**: El sistema DEBE permitir añadir una canción pegando un enlace de YouTube como alternativa a la búsqueda.
- **FR-006**: El sistema DEBE añadir cada canción al final de la cola, registrando quién la añadió y cuándo.
- **FR-007**: El sistema DEBE reflejar cualquier cambio de la cola en todos los participantes en menos de 2 segundos sin recargar.
- **FR-008**: El sistema DEBE reproducir la cola en orden de llegada en un único dispositivo reproductor, pasando a la siguiente automáticamente.
- **FR-009**: El sistema DEBE saltar automáticamente los vídeos que no se puedan reproducir.
- **FR-010**: El sistema DEBE impedir añadir una canción que ya esté en la cola.
- **FR-011**: El sistema DEBE impedir añadir una canción que sonó hace menos del tiempo de bloqueo configurado, indicando cuánto falta.
- **FR-012**: El sistema DEBE permitir configurar el bloqueo tras sonar entre 0 y 240 minutos (60 por defecto) o como "definitivo" (la canción no puede volver a sonar en esa sala).
- **FR-013**: El sistema DEBE ofrecer un modo pantalla grande con vídeo a pantalla completa, QR de la sala, canción actual con quién la puso y las 3 siguientes.
- **FR-014**: El sistema DEBE permitir compartir el enlace de la sala (copiar y compartir nativo del dispositivo).
- **FR-015**: El sistema DEBE distinguir tres roles: anfitrión, administrador e invitado.
- **FR-016**: El anfitrión y los administradores DEBEN poder promover invitados a administradores; solo el anfitrión DEBE poder quitar permisos de administrador.
- **FR-017**: Anfitrión y administradores DEBEN poder saltar la canción actual, quitar canciones, reordenar la cola, pausar/reanudar y cambiar ajustes. Saltar está en «Sonando ahora» («Saltar canción») y, en el dispositivo reproductor, junto al vídeo y en la pantalla grande, abajo de la franja del QR («Siguiente», 23/12). Reordenar es arrastrar: en el ordenador, mantener pulsado y mover; en el móvil, arrastrar desde el asa de cada fila; también con teclado. Con el modo por estilos, cada canción se mueve dentro de su estilo y los grupos de estilo se arrastran desde la propia cola (mueve sus canciones en la cola, FR-026).
- **FR-018**: Un invitado DEBE poder quitar de la cola solo las canciones que añadió él.
- **FR-019**: El sistema DEBE mostrar la lista de participantes conectados con su rol.
- **FR-020**: El sistema NO DEBE pedir ni guardar datos personales reales (solo alias).
- **FR-021**: El sistema DEBE rechazar vídeos que pasen de la duración máxima de la sala, indicando el motivo. Por defecto son 10 minutos; el anfitrión y los administradores la pueden cambiar en Gestionar sala → Lista (de 1 a 180 minutos) o quitar el límite (24/12, idea de Ismael). Bajarla no quita las canciones que ya están en la cola. Los directos nunca se admiten.
- **FR-022**: El sistema DEBE permitir un único dispositivo reproductor por sala.
- **FR-024**: El sistema DEBE ofrecer un modo por estilos, desactivado por defecto, que anfitrión y administradores activan en los ajustes.
- **FR-025**: Con el modo activo, el sistema DEBE asignar automáticamente a cada canción uno de los estilos de la sala al añadirla, sin que el usuario tenga que elegirlo.
- **FR-025b**: La canción DEBE entrar en la cola directamente con el estilo asignado, sin pedir confirmación; quien la añadió DEBE poder corregirlo después desde la cola, mientras espera. Si no se puede identificar, el sistema DEBE asignar «Otros».
- **FR-025c**: El sistema DEBE acertar el estilo en al menos el 80% de las canciones (ver SC-006).
- **FR-026**: Anfitrión y administradores DEBEN poder definir la lista de estilos de la sala (por defecto: Pop, Rock, Latino, Electrónica, Otros) en los ajustes, y cambiar el orden en que suenan los grupos arrastrándolos en la cola (se mueven sus canciones).
- **FR-027**: Anfitrión y administradores DEBEN poder fijar el número de canciones por bloque, entre 1 y 20 (5 por defecto).
- **FR-028**: Con el modo activo, el sistema DEBE reproducir bloques de hasta N canciones del mismo estilo, en el orden de la cola dentro de cada estilo. El primer bloque es del estilo de la primera canción de la cola; tras cada bloque, suena el estilo de la siguiente canción de la cola que sea de otro estilo (si solo quedan del mismo, sigue con ellas). (Cambio del 23/12: antes seguía un orden de rotación fijo de la sala.)
- **FR-029**: Anfitrión y administradores DEBEN poder cambiar el estilo de una canción de la cola.
- **FR-030**: El sistema DEBE mostrar a todos los participantes la lista de canciones que ya sonaron o se saltaron en la sala, de la más reciente a la más antigua, con título, quién la puso, la hora y si se saltó.
- **FR-032**: El anfitrión DEBE poder expulsar a invitados y administradores, y los administradores a invitados, durante los minutos que elija quien expulsa (de 1 a 1440) o sin límite. Al anfitrión no se le puede expulsar. El expulsado DEBE perder al momento el acceso a la sala (no puede buscar, añadir ni ver la cola), con un aviso de cuánto falta si es temporal, y sus canciones en espera DEBEN salir de la cola. Quien puede expulsar DEBE poder readmitir antes de tiempo. Limitación asumida: sin cuentas de usuario, alguien expulsado puede volver con otro alias desde otro navegador.
- **FR-035**: Cualquiera en la sala DEBE poder exportar la lista (toda, solo la cola o solo las que ya sonaron) a un .csv que Excel abra en columnas (separado por «;», UTF-8) y a una copia .json. Anfitrión y administradores DEBEN poder importar una copia en otra sala con las reglas de siempre, viendo antes qué entra y qué no. Fuera de alcance (decisión de Ismael, 24/12): elegir canciones sueltas para exportar, la marca «no apta» y guardar el origen del estilo.
- **FR-036**: Cada participante DEBE ver con qué nombre le ven los demás y poder cambiarlo (de 1 a 27 caracteres), sin perder su rol ni sus canciones, y todos DEBEN ver el nombre nuevo sin recargar. Solo se cambia el propio. En una sala NO DEBE haber dos personas con el mismo nombre, sin distinguir mayúsculas, tildes ni espacios de más; ni al entrar ni al cambiarlo (decisión de Ismael, 24/12: ya no se añade el sufijo «Ana 2»).
- **FR-037**: El anfitrión y los administradores DEBEN poder activar «Nombres ocultos» (desactivado por defecto). Mientras está activo, los invitados NO DEBEN ver quién puso cada canción de otros (en «Sonando ahora», la cola y «Ya han sonado»), aunque sí «Tú» en las suyas, y lo que exportan sale sin la columna «Puesta por»; la pantalla grande no dice quién la puso; anfitrión y administradores lo siguen viendo todo. El cambio se ve al momento. Limitación asumida (opción A de Ismael, 26/12): se oculta en pantalla; alguien con conocimientos técnicos podría ver los nombres con las herramientas del navegador.
- **FR-038**: El anfitrión y los administradores DEBEN poder hacer sonar al momento cualquier canción de «A continuación» («Poner ya»), desde cualquier dispositivo. Si suena otra, DEBE pasar a «Ya han sonado» como saltada (motivo manual: no cuenta para el bloqueo, como «Saltar»); si no suena ninguna, empieza la elegida. El resto de la cola conserva su orden. Si la elegida ya no está en la cola, no cambia nada; si no puede empezar, suena la siguiente como siempre (la música no se para).
- **FR-039**: El anfitrión y los administradores DEBEN poder activar «Bloquear entrada» en Gestionar sala → Personas (desactivado por defecto). Con ella activa, nadie nuevo DEBE poder entrar con el enlace, el QR o el código normales: ve «Esta sala no admite a nadie más ahora mismo. Pide un pase al anfitrión.». Solo entra con un enlace con pase de «Invitar», que solo ven el anfitrión y los administradores. Cada pase DEBE dejar entrar a una sola persona: quien abra después el mismo enlace ve «Este pase ya se ha usado. Pide otro al anfitrión.». Cada vez que se abre «Invitar» se genera un pase nuevo; los anteriores sin usar siguen valiendo hasta que se usen o se desbloquee la entrada, y al bloquear o desbloquear se anulan. Con un nombre ya cogido, el pase no se gasta (pase de un solo uso: decisión de Ismael, 26/12). Quien ya está dentro DEBE seguir igual, también al recargar, y los expulsados siguen fuera. La pantalla grande y los invitados NO DEBEN enseñar el pase: la pantalla grande cambia el QR por «Entrada cerrada». No confundir con cerrar la sala (FR-023).
- **FR-040**: El anfitrión y los administradores DEBEN poder activar «Escucha individual» en Gestionar sala → Lista (desactivada por defecto). Con ella activa, todos siguen añadiendo canciones a la misma lista con las reglas de siempre, pero la sala no suena: cada persona DEBE tener su propio reproductor (▶/⏸, anterior y siguiente, y un ▶ en cada canción para empezar por la que quiera) que recorre la lista en el orden de la sala sin interferir con los demás ni con la cola común, que no se gasta. Cada dispositivo DEBE recordar por dónde iba y cuáles ha escuchado: cuenta como escuchada la que termina o la que, después de sonar, se deja por otra (⏭, ⏮ o el ▶ de otra). En la lista se ve «Escuchando» en la actual y «✓ Escuchada» (atenuada) en las ya escuchadas, y el reproductor resume «Llevas X de Y · te faltan Z». La canción que sonaba en la sala se queda en pausa en su segundo y, al desactivarla, la sala sigue desde ahí. La pantalla grande muestra «Escucha individual» con el QR y la lista. Limitación asumida: en el móvil, YouTube se para con la pantalla bloqueada o al cambiar de app.
- **FR-041**: Cualquiera en la sala DEBE poder subir fotos de la fiesta desde la galería o la cámara (varias a la vez), verlas todas al momento, de la más nueva a la más antigua, con quién la subió (respetando «Nombres ocultos»), y descargar una o todas en un .zip. Cada uno DEBE poder borrar las suyas; anfitrión y administradores, cualquiera. Las fotos se reducen en el móvil (2000 px, menos de 1 MB, sin EXIF ni GPS; solo imágenes de hasta 15 MB), cada sala admite hasta 300, nadie de fuera de la sala las ve y se borran cuando la sala se cierra o caduca (26/12, idea de Ismael).
- **FR-042**: El anfitrión DEBE poder pasar el anfitrión a otra persona de la sala que no esté expulsada («Hacer anfitrión» en Personas, con confirmación). Quien lo era pasa a administrador. El cambio es de una sola vez: nunca hay una sala sin anfitrión ni con dos. Todos lo ven al momento, y la música, la cola y el reproductor siguen igual (26/12, idea de Ismael).
- **FR-043**: El anfitrión y los administradores DEBEN poder poner en Gestionar sala → Sala «Fotos a partir de» (día y hora; vacío = sin bloqueo) y quitarla. Hasta esa hora, los invitados no pueden subir fotos: en «Fotos» ven «Podréis subir fotos a partir del {día} a las {hora}», en la hora de su dispositivo, y sí ven y descargan las que haya. El anfitrión y los administradores suben siempre. Al llegar la hora, «Subir fotos» aparece solo, y el servidor rechaza las subidas de invitados antes de tiempo (27/12, idea de Ismael).
- **FR-044**: El anfitrión y los administradores DEBEN poder activar «Repartir turnos» en Gestionar sala → Lista (desactivado por defecto). Al activarlo, la cola que espera se reordena por rondas: primero una canción de cada persona, luego la segunda de cada una, y así, respetando el orden de cada persona. Con el reparto activo, cada canción nueva entra al final de su ronda; lo que se arrastra se queda donde se suelta, y al desactivarlo la cola se queda como está. Con «Agrupar por estilo», cada bloque coge primero canciones de personas distintas. «Poner ya», quitar e importar funcionan como siempre (27/12, idea de Ismael).
- **FR-045**: El anfitrión (y nadie más) DEBE poder borrar todas las fotos de la sala de una vez desde la ventana «Fotos» («Borrar todas», con confirmación «¿Borrar las N fotos de la sala? No se pueden recuperar.»). Se borran las fotos y sus archivos, desaparecen al momento para todos y después se pueden volver a subir (28/12, idea de Ismael).
- **FR-046**: «Gestionar sala» DEBE repartir sus opciones en tres pestañas: Personas (participantes, «Bloquear entrada», «Nombres ocultos»), Sala (pantalla grande, «Fotos a partir de» y, al final, «Cerrar sala») y Lista (reglas de la música, «Escucha individual», «Importar lista» y el modo por estilos). Se abre en la última pestaña usada en ese dispositivo. Los invitados no ven «Sala», porque no tiene nada para ellos (28/12, idea de Ismael).
- **FR-047**: El anfitrión y los administradores DEBEN poder pulsar «🎲 Aleatorias» (en Gestionar sala → Lista) para añadir al final hasta 5 canciones parecidas a las de la sala (de los mismos artistas que hay en la cola, sonando o que ya sonaron), puestas por «Gramola». Respetan las reglas de la sala (repetidas, bloqueo tras sonar, duración máxima y estilos no admitidos) y gastan como mucho 2 búsquedas de YouTube por pulsación. Con la sala sin canciones, se avisa (28/12, idea de Ismael).
- **FR-048**: El anfitrión y los administradores DEBEN poder vaciar, con confirmación, la cola entera («Vaciar» en «A continuación»; la que suena se queda), las canciones que esperan de un estilo («Vaciar» en cada bloque con «Agrupar por estilo») y «Ya sonaron». Vaciar «Ya sonaron» solo la oculta (y la exportación): las canciones siguen bloqueadas tras sonar y cuentan para el turno de estilos y las aleatorias (28/12, idea de Ismael).
- **FR-049**: El anfitrión y los administradores DEBEN poder pulsar «🔀 Mezclar» (en Gestionar sala → Lista, con 2 o más canciones esperando) para desordenar la cola al azar una vez, con confirmación. La que suena no se mueve y las canciones colocadas arrastrándolas se quedan en su puesto. Con «Agrupar por estilo», se mezcla dentro de cada estilo y los bloques no cambian. La mezcla no reparte por personas: si «Repartir turnos» está activo, se desactiva (28/12, idea de Ismael; Ismael pidió llevar «Mezclar» y «Aleatorias» a Gestionar sala).
- **FR-050**: Debajo del buscador, la cola DEBE enseñar primero una fila con «N canciones · X min», «Vaciar» y «Exportar», y debajo el título «A continuación» (28/12, petición de Ismael).
- **FR-051**: La sala DEBE enseñar un ranking de quién pone más canciones: las suyas en cola, sonando, sonadas o saltadas (no las quitadas, ni las de «Gramola», ni las de quien está fuera), de más a menos, y en empate antes quien llegó antes a esa cifra. El top 3 (🥇🥈🥉, alias y número) sale en la franja de la pantalla grande si están activos la franja y el interruptor «Ranking en la pantalla grande» (Gestionar sala → Sala) y «Nombres ocultos» está apagado. El ranking completo va en Gestionar sala → Personas; con nombres ocultos, solo lo ven el anfitrión y los admins (28/12, idea de Ismael).
- **FR-052**: En el móvil, la cabecera de la sala (nombre, código, cuántos hay y «Eres X · rol») DEBE ocupar todo el ancho, con «Fotos» e «Invitar» más abajo en una fila, a media anchura cada uno (el orden exacto, en FR-053). En el ordenador siguen a la derecha de la cabecera (29/12, petición de Ismael).
- **FR-053**: En el móvil, la sala DEBE ir en este orden: cabecera (nombre, código, cuántos hay y «Eres X · rol»), la caja de buscar canción con sus resultados, «Fotos» e «Invitar», «Gestionar sala», el aviso de conexión, el reproductor, «Sonando ahora», la cola y «Ya sonaron». En el ordenador no cambia (29/12, petición de Ismael: buscar es lo principal).
- **FR-054**: La cabecera de la sala DEBE tener, al lado del nombre, un enlace «Cambiar de sala» que lleva a la portada sin borrar la sesión ni cambiar nada en el servidor. La portada DEBE enseñar «Tus salas»: las salas con sesión guardada en este dispositivo (nombre, código y alias), la más reciente primero, para entrar de un toque sin pedir alias. Las que ya no existen salen como «Terminada», con «Quitar de la lista», que borra solo la sesión de este dispositivo (29/12, idea de Ismael).
- **FR-055**: En la pantalla grande, la franja con el QR, «A continuación», el top 3 y los botones DEBE ir a la izquierda del vídeo, y el vídeo ocupa el resto (29/12, petición de Ismael).
- **FR-056**: La pantalla grande DEBE verse entera en el móvil. En vertical, el vídeo arriba a todo lo ancho y la franja debajo (QR al lado del título y del código, «A continuación», top 3 y botones). En pantallas bajas en horizontal (móvil girado), la franja compacta, con el QR al lado del título y del código, para que quepan «A continuación» y los botones. En la tele y el ordenador no cambia (29/12, petición de Ismael).
- **FR-057**: «Exportar» DEBE notarse como algo que se pulsa: sigue pareciendo texto, pero al pasar el ratón se pone blanco, como «Vaciar». Sus opciones DEBEN salir en una ventana centrada por encima de todo, con el fondo oscurecido, el título «Exportar la lista» y «Cancelar»; se cierra también con Escape o pulsando fuera. «N canciones · X min» va en una sola línea (29/12, petición de Ismael).
- **FR-058**: En «Sonando ahora», el anfitrión y los administradores DEBEN poder pulsar ↺ «Al inicio» (la que suena vuelve al segundo 0 en el reproductor y en la barra de todos) y 🔁 «Repetir» (al acabar, vuelve a empezar una vez y después pasa a la siguiente; todos ven «🔁 Se repetirá una vez» y se puede quitar con «No repetir»). Los tres botones (↺, 🔁 y «Saltar») van en una misma línea. En la pantalla grande, ↺ y 🔁 van en la franja encima de «Siguiente» y «Salir» y, sin franja, en la esquina junto a ellos. La repetición no aparece en la cola ni suma en el ranking; saltar o «Poner ya» la saltan igual. Con la escucha individual no salen (29/12, idea de Ismael).
- **FR-034**: Anfitrión y administradores DEBEN poder ocultar o enseñar la franja con el QR y «A continuación» de la pantalla grande, con efecto inmediato en el dispositivo reproductor. Sin franja, el vídeo DEBE ocupar toda la pantalla manteniendo su proporción y DEBE seguir habiendo un botón para salir.
- **FR-033**: En «Ya sonaron», cada canción DEBE tener «Otra vez» para volver a ponerla al final de la cola con las mismas reglas que al buscarla. Si sigue bloqueada tras sonar, DEBE verse el motivo y el botón apagado; anfitrión y administradores DEBEN poder ponerla igualmente.
- **FR-031**: Anfitrión y administradores DEBEN poder marcar estilos de la sala como no admitidos (salvo «Otros»). El sistema DEBE rechazar las canciones que se detecten de un estilo no admitido, diciendo cuál, y sacar de la cola las que ya esperaban de ese estilo. Anfitrión y administradores DEBEN poder añadir igualmente una canción rechazada (entra como «Otros»).
- **FR-023**: El anfitrión DEBE poder cerrar la sala; el sistema DEBE cerrarla automáticamente tras 5 días sin actividad.

### Entidades clave

- **Sala**: espacio de una fiesta. Nombre, código corto, anfitrión, ajustes, estado (activa/cerrada), fecha de creación.
- **Participante**: persona en una sala. Alias, rol (anfitrión/administrador/invitado), conectado o no, y si está expulsado (desde cuándo y hasta cuándo, o sin límite).
- **Canción en cola**: vídeo de YouTube pedido en una sala. Identificador del vídeo, título, canal, duración, miniatura, estilo (si el modo está activo), quién la añadió, cuándo, posición, estado (en cola / sonando / sonada / saltada).
- **Historial de reproducción**: canciones que ya sonaron en la sala y cuándo, usado para aplicar el bloqueo.
- **Estilo**: categoría musical definida en la sala (nombre, posición en la lista de la sala, que da su color, y si se admite o no).
- **Ajustes de sala**: tipo y tiempo de bloqueo tras sonar; modo por estilos activado o no; canciones por bloque; lista y orden de estilos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: Un invitado nuevo pasa de escanear el QR a tener su primera canción en la cola en menos de 30 segundos.
- **SC-002**: Un anfitrión crea una sala y la pone en pantalla grande en menos de 1 minuto.
- **SC-003**: En una prueba real con 5 o más personas durante 1 hora, la música no se detiene por ningún fallo de la cola y no suena ninguna canción repetida dentro del tiempo de bloqueo.
- **SC-004**: Todos los participantes ven una canción añadida en menos de 2 segundos.
- **SC-006**: Con el modo por estilos activo, en una sesión de prueba al menos 8 de cada 10 canciones reciben el estilo correcto sin corrección manual.
- **SC-005**: Al menos 4 de cada 5 personas de la prueba real dicen que usarían la app en su próxima fiesta.

## Suposiciones

- El anfitrión tiene un dispositivo con navegador conectado al altavoz o a una tele que reproduce los vídeos; los móviles de los invitados no reproducen audio.
- La música viene exclusivamente de vídeos públicos de YouTube reproducidos con su reproductor oficial embebido (con su publicidad si la hay).
- El buscador de YouTube tiene un límite diario de uso gratuito (orientativamente unas 100 búsquedas al día); se asume suficiente para una fiesta y para la demo, con la alternativa de pegar enlaces.
- Sin cuentas de usuario: la identidad es el alias guardado en el dispositivo.
- El estilo se asigna automáticamente; como YouTube no ofrece el género de forma fiable, la forma de detectarlo se decidirá en el plan técnico. La corrección manual cubre los fallos.
- **Fuera de alcance (MVP)**: votos a canciones, límite de canciones por persona, Spotify u otras fuentes, chat, cuentas de usuario, apps nativas, letras, reproducción sincronizada en varios dispositivos, moderación de contenido.
- Se cumplen las bases del hackathon: app web desplegada, sin datos personales reales y construida 100% con Claude Code.

## Decisiones tomadas (13/12/2026)

1. Los administradores pueden nombrar a otros administradores; solo el anfitrión quita permisos.
2. Un solo dispositivo reproductor por sala.
3. Límite de 10 minutos por canción.
4. La sala la cierra el anfitrión, o caduca tras 5 días sin actividad.
5. Bloqueo de 0 a 240 min (60 por defecto) o definitivo.
6. Modo por estilos: bloques de N canciones por estilo que rotan; el estilo se detecta automáticamente y solo se corrige a mano si no corresponde.
7. El anfitrión puede revocar en cualquier momento los permisos de un administrador y devolverlo a invitado.
8. (15/12) Se adelanta «saltar canción» (FR-017) y se añade la lista «Ya sonaron» (HU10, FR-030). Una canción saltada a mano no cuenta para el bloqueo tras sonar.
