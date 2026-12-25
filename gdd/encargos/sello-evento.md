# El sello arranca en GitHub

Zona roja: cambia una puerta. Aprobado por Ismael el 24/12 («Usar el evento normal de los PR»).

## Objetivo

Que la puerta «sello» se ejecute en cada PR. Hoy no arranca: desde el 2/12/2026 GitHub bloquea `pull_request_target` por defecto en los repositorios públicos.

## Qué debe ser cierto

- Cuando se abre un PR, se sube algo a él o se le pone una etiqueta, el sello se ejecuta y termina. Test: el workflow usa el evento `pull_request` con esos avisos. A mano: se ve en el propio PR.
- El sello usa `gdd/sello.mjs` y `gdd/zonas.json` de `main`, no los del PR. Test: el workflow descarga la rama principal.
- Un PR de zona roja sin la etiqueta `rojo-aprobado` se rechaza, y al ponerla se abre. A mano: en el propio PR.
- `docs/gdd.md` y `docs/plan.md` explican el límite nuevo: un PR puede cambiar `sello.yml`, así que esos cambios se miran con lupa. A mano.

## Qué no puede pasar

- Que el trabajo se pueda saltar con una condición `if`: GitHub da por bueno un trabajo saltado. Test.
- Que el sello tenga permisos de escritura o claves. Test.
- Que se relaje la protección de GitHub contra `pull_request_target`.

Se deshace revirtiendo el PR. No toca la app ni la base de datos.

## Cómo sabremos si funcionó

Los siguientes PR muestran `sello` en verde o en rojo por su motivo, y Ismael puede exigirlo en la regla de `main`.
