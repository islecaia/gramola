# El sello nunca calla

Zona roja: cambia una puerta. Se construye en el mismo PR que `sello-evento`. Ismael no aprobó este encargo antes de construir: lo revisa al firmar el PR.

## Objetivo

Que `npm run sello` sirva en el PC de Ismael. Con versiones antiguas de Node 22 (comprobado en la 22.12) no imprime nada y termina bien, como si la puerta se abriera, porque `import.meta.main` no existe ahí.

## Qué debe ser cierto

- Al ejecutar `gdd/sello.mjs` siempre se comprueba el cambio y se imprime el veredicto. Test: se ejecuta como orden con un cambio bueno (sale 0 y dice que se abre) y con uno malo (sale 1 y dice que no se abre).
- No depende de `import.meta.main`. Test.
- Las reglas viven en `gdd/reglas-sello.mjs`, que se puede importar sin ejecutar nada. Test: los de siempre, importando de ahí.

## Qué no puede pasar

- Que la puerta termine en verde sin haber comprobado nada. Test.
- Que cambie alguna regla o algún color. Test: los que ya había siguen pasando sin cambiar lo que exigen.

Se deshace revirtiendo el PR. No toca la app ni la base de datos.

## Cómo sabremos si funcionó

`npm run sello` imprime el color y el veredicto en el PC de Ismael.
