# Cómo trabajamos: Gate-Driven Development

Este es el plano de Gramola. Aplica [Gate-Driven Development](https://gate-driven.dev/) (Marcela Gotta, manifiesto v1.0.3, CC BY 4.0) montado a mano sobre GitHub y Claude Code, sin instalar su herramienta.

La idea: antes de construir se escribe qué debe ser cierto. El agente dice «hecho», y son las puertas las que comprueban si es verdad.

## Constitución: lo que nunca puede pasar

1. Una clave secreta no llega nunca al navegador ni al repositorio.
2. No se piden ni guardan datos personales, solo alias (FR-020).
3. Los permisos los decide el servidor con el rol de la base de datos, nunca el navegador (FR-015 a FR-018).
4. Un cambio no borra ni altera salas, colas o participantes que ya existen.
5. La música no se para por un fallo de la cola (SC-003).
6. Todo el código lo genera Claude Code a partir de prompts (bases del hackathon, 3.2).

## Zonas y colores

El color de un cambio es el más alto de los ficheros que toca. La lista exacta está en `gdd/zonas.json`.

| Color | Qué incluye | Qué pide además de las puertas |
|---|---|---|
| 🟢 Verde | `docs/` (menos la spec y este plano) y el README | Nada más |
| 🟡 Amarillo | Todo lo demás, incluido lo nuevo | Ismael aprueba el encargo antes de construir, y el vigilante revisa |
| 🔴 Rojo | Base de datos, permisos, sesión y claves, dependencias, y lo que juzga al resto: CI, tests de apoyo, `gdd/` y este plano | Lo mismo que el amarillo, y Ismael da la aprobación final |

Pasar algo a verde lo decide Ismael, cuando sus puertas lleven un tiempo sin dejar escapar nada. Si en una zona verde se cuela un fallo, vuelve a amarillo.

## Puertas

| Puerta | Qué comprueba | Dónde |
|---|---|---|
| CI | Lint, tipos, tests, examen del sello y build | `ci.yml` |
| Sello | Hay un encargo completo, escrito antes de construir. No se han tocado el encargo, los tests aprobados ni los que ya existían. El rojo lleva la aprobación | `sello.yml`, `gdd/sello.mjs`, `gdd/reglas-sello.mjs` |
| Vigilante | Un agente con contexto limpio compara el cambio con su encargo | `.claude/agents/vigilante.md` |
| Ismael | Qué debe ser cierto (amarillo y rojo) y visto bueno final (rojo) | Chat y PR |

El sello usa el script y las zonas de `main`, no los del PR. Su examen (`gdd/sello.test.mjs`) prueba que rechaza entregas malas por su motivo y que deja pasar las buenas.

## Cómo se hace un cambio

1. **Encargar.** Claude redacta el encargo con `gdd/encargos/PLANTILLA.md`: objetivo, qué debe ser cierto, qué no puede pasar y cómo sabremos si funcionó. Ismael lo aprueba o lo corrige.
2. **Sellar.** El encargo y los tests, que escribe el agente `comprobador`, van a la rama `comprobacion/<cambio>`, creada desde `main`.
3. **Construir.** El trabajo va en `claude/<cambio>`, creada desde la rama anterior. Se pueden añadir tests, pero no tocar los sellados ni los que ya existían.
4. **Pasar las puertas.** Primero las baratas (`npm run sello`, lint, tipos, tests y build) y después el vigilante. Su veredicto va en el PR.
5. **Fusionar.** En rojo, Ismael revisa y pone la etiqueta `rojo-aprobado`. Si después se sube algo más, hay que quitarla y volver a ponerla. Fusionar en `main` publica en Vercel.
6. **Cerrar.** Con el cambio en uso, Ismael dice si cumplió el objetivo: sí, todavía no o no.

Un cambio verde salta directamente a abrir el PR.

- **Si un test aprobado está mal**, quien construye para y lo pregunta. Si Ismael acepta, se corrige en `comprobacion/<cambio>` y se fusiona en la rama de trabajo.
- **Límite:** tres rondas de arreglos por cambio. Si no sale, se para y se divide o se pregunta.
- **Migraciones:** el encargo dice cómo se deshacen. Las ejecuta Ismael en Supabase, y local y Vercel comparten la misma base de datos.
- **Emergencia:** si producción se rompe, Ismael vuelve al despliegue anterior desde el panel de Vercel. El arreglo sigue después el camino normal.

## Ajustar

Cuando se cuele un fallo, se apunta aquí con la puerta que debió verlo, y se añade el test o el punto del vigilante que faltaba. Una puerta que solo molesta se quita, y lo decide Ismael.

| Fecha | Qué se coló | Qué puerta debió verlo | Qué se cambió |
|---|---|---|---|

## Lo que todavía no garantiza

- **Claude usa la cuenta de GitHub de Ismael.** Por eso podría poner la etiqueta o escribir en `comprobacion/`. Que no lo haga es una norma de `CLAUDE.md`, no un bloqueo. Para que lo sea, Claude necesita una cuenta propia sin permisos de administración.
- **Sin proteger `main`, las puertas avisan pero no bloquean.** Hay que exigir PR y que pasen `sello` y `comprobar`.
- **Los workflows salen del propio PR.** Un PR que cambie `sello.yml` o `ci.yml` puede saltarse la puerta que lo juzga. Por eso son zona roja, y Ismael mira esos ficheros antes de fusionar. El evento que lo evitaría, `pull_request_target`, está bloqueado por GitHub en los repositorios públicos.
- **Las pantallas no tienen tests automáticos.** Esos escenarios se miran a mano, y el encargo debe decir cómo.
