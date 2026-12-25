# Gramola

La música de la fiesta la pone todo el mundo. El anfitrión crea una sala y comparte el QR, y cada invitado añade canciones de YouTube desde su móvil. Suenan en orden de llegada y sin repeticiones. Opcionalmente, pueden ir rotando por estilos.

No es solo para fiestas: sirve siempre que varias personas comparten un altavoz, como en un viaje en coche (los pasajeros ponen las canciones que sonarán durante el viaje), un piso compartido, una boda, un karaoke en casa, la oficina o una clase. Ver [otros casos de uso](docs/spec.md#otros-casos-de-uso).

Proyecto construido 100 % con Claude Code para el Hackathon de Vibe Coding (Big School, E8).

**Pruébala:** https://gramola-nu.vercel.app

- Especificación (el QUÉ): [docs/spec.md](docs/spec.md)
- Plan técnico (el CÓMO): [docs/plan.md](docs/plan.md)
- Diseño: [docs/design/](docs/design/README.md) · [lienzo original](https://claude.ai/artifact/Ct5gdCGb2CiQaZ41ANgwtb)

## Qué hace

- **Crear una sala y unirse** por enlace, QR o código de 6 letras, solo con un alias. No hay registro ni datos personales.
- **Buscar en YouTube o pegar un enlace** y añadir la canción a una cola compartida que todos ven en directo.
- **Reproducir en orden de llegada** en un único dispositivo, que se puede pasar a otro. Los vídeos que no se pueden reproducir se saltan solos.
- **Sin repeticiones.** No se puede añadir una canción que ya está en la cola ni otra que haya sonado hace poco. El bloqueo va de 0 a 240 min, o es definitivo.
- **Pantalla grande** para la tele, con el vídeo, el QR de la sala y las 3 siguientes.
- **Roles**: anfitrión, administradores e invitados. Hay ajustes de la sala y se puede cerrar. Una sala se cierra sola tras 5 días sin actividad.

## Arquitectura

```
Navegador (Next.js, React)                     Servidor (rutas API de Next.js)
┌───────────────────────────────┐   fetch    ┌──────────────────────────────────┐
│ Sala, buscador, cola,         │ ─────────▶ │ /api/salas/...                   │
│ reproductor de YouTube        │            │ - comprueba el token y el rol     │
│                               │            │ - aplica las reglas de la cola   │
│ Lee y escucha cambios con la  │            │ - escribe con la clave secreta   │
│ clave pública (solo lectura)  │            └───────────────┬──────────────────┘
└───────────────┬───────────────┘                            │
                │ Realtime (postgres_changes)                │ escritura
                ▼                                            ▼
        ┌──────────────────────────────────────────────────────────┐
        │ Supabase (Postgres): rooms, participants,                │
        │ participant_tokens, styles, queue_items · RLS activado   │
        └──────────────────────────────────────────────────────────┘
                                   YouTube Data API ◀── solo desde el servidor
```

- **Todas las escrituras pasan por el servidor**, que comprueba el token y el rol guardado en la base de datos. El navegador solo lee: RLS no le deja escribir.
- **La base de datos protege lo importante** con índices únicos: una canción una sola vez en la cola, una sola sonando y un solo anfitrión por sala.
- **Identidad anónima**: cada participante tiene un token aleatorio guardado en su dispositivo. En la base de datos solo se guarda su hash.

## Estructura

```
src/
  app/
    page.tsx                  Inicio: crear sala o entrar con código
    sala/[codigo]/            La sala (SalaCliente.tsx)
    api/salas/                Rutas API: crear, unirse, buscar, cola, reproductor, participantes, ajustes
  components/                 Piezas de la interfaz (buscador, reproductor, gestionar sala, invitar)
  lib/
    api.ts                    Utilidades de las rutas: abrir la sala, autenticar, errores
    permisos.ts               Quién puede qué según su rol (rutas e interfaz)
    reglas-cola.ts            Qué se puede añadir y rango del bloqueo
    reproductor.ts            Lógica del dispositivo reproductor y paso a la siguiente canción
    bloqueo.ts                Bloqueo tras sonar (HU5)
    youtube.ts                YouTube Data API (servidor) y lectura de enlaces
    youtube-iframe.ts         Reproductor de YouTube (navegador)
    use*.ts                   Hooks de tiempo real: cola, sala, participantes, reproductor
    tipos.ts                  Tipos y reglas compartidas
    *.test.ts                 Tests (Vitest)
  test/                       Ayudas para los tests (cliente de Supabase falso)
supabase/migrations/          SQL para aplicar en Supabase, en orden
docs/                         Spec, plan y diseño
```

## Puesta en marcha en local

Hace falta Node.js 22 (22.13 o posterior), una cuenta gratuita de Supabase y una clave de la YouTube Data API v3.

1. Instala las dependencias:
   ```bash
   npm install
   ```
2. En Supabase, crea un proyecto. Después, en **SQL Editor**, ejecuta en orden los ficheros de `supabase/migrations/`.
3. Copia las variables de entorno y rellénalas:
   ```bash
   cp .env.example .env.local
   ```
   | Variable | Dónde se usa | De dónde sale |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Navegador y servidor | Supabase → Connect |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Navegador (solo lectura) | Supabase → API Keys |
   | `SUPABASE_SERVICE_ROLE_KEY` | Solo servidor | Supabase → API Keys → Secret keys |
   | `YOUTUBE_API_KEY` | Solo servidor | Google Cloud → YouTube Data API v3 |
   | `ANTHROPIC_API_KEY` (opcional) | Solo servidor: respaldo de la detección de estilo | Claude Console (Anthropic) |
4. Arranca la app:
   ```bash
   npm run dev
   ```
   Para probarla desde el móvil en la misma red: `npm run dev -- -H 0.0.0.0`. Después, abre `http://<IP del PC>:3000`. En desarrollo, Next.js solo acepta orígenes que no sean localhost si están en `allowedDevOrigins` de `next.config.ts`; no subas ese cambio.

Sin claves, la app compila y la portada funciona, pero no se pueden crear salas.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run lint` | ESLint |
| `npm run typecheck` | Genera los tipos de las rutas y comprueba TypeScript |
| `npm test` | Tests con Vitest (no necesitan claves) |
| `npm run test:watch` | Tests en modo vigilancia |
| `npm run sello` | Dice el color de tu rama y si la puerta «sello» se abriría |
| `npm run test:puertas` | Examen de la puerta «sello» |

La integración continua (`.github/workflows/ci.yml`) ejecuta lint, tipos, tests, el examen del sello y build en cada PR. La puerta «sello» (`.github/workflows/sello.yml`) comprueba que el cambio tiene un encargo aprobado y que no toca los tests sellados. `main` solo admite PR con las dos en verde.

## Cómo se trabaja

- Seguimos [Gate-Driven Development](docs/gdd.md): primero se aprueba qué debe ser cierto y después se construye.
- Una tarea del plan por rama y PR. Se prueba en local y se fusiona desde GitHub.
- Si cambia el QUÉ o el CÓMO, se actualizan `docs/spec.md` o `docs/plan.md` en el mismo commit.
- Los comentarios del código citan la historia o el requisito que cumplen (HU4, FR-017…).
- Las claves van solo en `.env.local` y en Vercel. Nunca en el repo.
