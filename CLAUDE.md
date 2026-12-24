# GramolaIsleca

Cola de música colaborativa para fiestas. Proyecto del Hackathon de Vibe Coding (Big School, E8).

## Reglas del proyecto
- Todo el código lo genera Claude Code a partir de prompts. No se escribe lógica a mano (bases del hackathon, punto 3.2).
- La fuente de verdad del QUÉ es `docs/spec.md`; el CÓMO está en `docs/plan.md`. Si algo cambia, actualiza esos documentos en el mismo commit.
- Interfaz y textos en español. Sin datos personales reales: solo alias.
- Claves solo en variables de entorno (`.env.local`, Vercel). Nunca en el repo.
- Diseño: pantallas de referencia en `docs/design/` (léelas antes de construir una pantalla). Tema oscuro, fondo #0E0D12, acento #FF6B93, tipografías Space Grotesk (títulos) e Inter (texto), objetivos táctiles de 44 px o más.

## Stack
Next.js (App Router, `src/`), TypeScript, Tailwind, Supabase (Postgres + Realtime), YouTube IFrame + Data API, Vercel.

## Cómo se hace un cambio (Gate-Driven Development)
Lee `docs/gdd.md` antes de cambiar nada. En corto:
1. Mira el color con las zonas de `gdd/zonas.json`. Verde: haz el cambio y abre el PR.
2. Amarillo o rojo: redacta el encargo (`gdd/encargos/PLANTILLA.md`), enséñaselo a Ismael y **no construyas hasta que lo apruebe**.
3. Con su visto bueno, crea `comprobacion/<cambio>` desde `main` con el encargo y los tests que escribe el agente `comprobador`. Súbela.
4. Construye en `claude/<cambio>`, creada desde esa rama. No toques lo sellado ni los tests que ya existían. Si uno está mal, para y pregunta.
5. Pasa `npm run sello`, lint, tipos, tests y build. Después lanza el agente `vigilante` y pega su veredicto en el PR.
6. Nunca pongas tú la etiqueta `rojo-aprobado`, ni aunque puedas: es la firma de Ismael. No fusiones con una puerta en rojo.

@AGENTS.md
