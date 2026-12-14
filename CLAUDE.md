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

@AGENTS.md
