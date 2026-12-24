# Verificación de un lote

## Ficha "qué hace hoy" (se llena antes de tocar la pantalla)

Copiala al PR, una por pantalla. Se completa leyendo el código de la pantalla
y de las acciones que llama, no de memoria.

```markdown
### /ruta/de/la/pantalla
- Roles que entran: … (y qué ve distinto cada uno)
- Parámetros de la URL que lee: …
- Formularios: nombre de la acción → campos (`name`) → a dónde vuelve
- Acciones sueltas (botones, enlaces con efecto): …
- Enlaces a otras pantallas: …
- Exportar / imprimir / QR / subir archivo: …
- Avisos (`ok`, `error`) que puede mostrar: …
- Estado vacío y estado con muchos registros: …

Después del cambio: [ ] todo lo anterior sigue igual  [ ] probado con cada rol
```

Lo que no está en la ficha no se probó. Si después del cambio falta un ítem,
el lote no está terminado.

## Comprobaciones automáticas

```bash
npm run build
node .claude/skills/migracion-svi/scripts/auditar-ui.mjs --comparar docs/ui-linea-de-base.json
git diff --stat main -- supabase/ "app/(app)/acciones.ts"   # en una migración visual tiene que salir vacío
git diff main -- app components | grep -E '^[-+].*(name=|action=|\.rpc\(|\.from\()' # cada línea que salga se explica en el PR
```

Si tocaste SQL (no debería pasar en una migración visual):
`bash supabase/test/correr_pruebas.sh`.

El auditor cuenta clases; no ve colores puestos por `style=` con variables ni
contraste real. Cero en el auditor no es "se ve bien".

## Revisión visual

Cada pantalla del lote, en la Preview de Vercel o en local:

| | Claro | Nocturno |
|---|:---:|:---:|
| Celular 390 × 844 | ☐ | ☐ |
| PC 1280 × 900 | ☐ | ☐ |

Además, una pasada a 360 px (el celular más angosto) y a 768 px (tablet, barra
compacta) para las pantallas con tabla o tablero.

En cada una mirá:

- Texto sobre su fondo: título, texto secundario, cifras, estado vacío,
  placeholder, texto deshabilitado. En nocturno, nada gris claro con texto
  pálido encima.
- Bordes y separadores: se distinguen sin gritar.
- Estados: verde, ámbar y rojo solo donde hay un estado, con su palabra.
- Tabla o lista en celular: sin scroll horizontal de la página; las columnas
  que no entran pasan a tarjeta.
- Botones y chips: 44 px de alto en celular; nada depende de pasar el puntero.
- Panel lateral: abre, cierra con el botón, con Escape y tocando afuera; al
  cerrar se vuelve a la misma lista con los mismos filtros.
- Foco con teclado visible en todo lo que se puede tocar.
- Gráficos: se animan la primera vez que aparecen, terminan en el valor exacto
  y no se re-animan al cambiar de pestaña ni al pasar el puntero. Con "reducir
  movimiento" aparecen directo en su valor.
- Vista previa de impresión, si la pantalla se imprime.

## Roles

Probá con un usuario de cada rol que entra a la pantalla. Lo mínimo:

| Rol | Qué confirmar |
|---|---|
| admin | ve y puede todo lo de antes |
| vendedor | solo su cartera donde corresponde |
| distribuidor | solo sus filas; no ve acciones internas |
| cliente (portal) | solo el portal |
| enólogo | **no ve precios ni costos** en ninguna tarjeta, columna, tooltip ni exportación nueva |
| operario de bodega | registra; no confirma lo que no le toca |

Un número grande nuevo en una ficha es un lugar nuevo donde puede filtrarse
plata: revisalo dos veces.

## Qué va en el PR

1. Qué pantallas entran y cuáles no.
2. Tabla del auditor antes y después (`--md`).
3. Las fichas "qué hace hoy" tildadas.
4. Capturas: una clara y una nocturna por pantalla, celular y PC de las
   principales.
5. Con qué roles probaste y con cuáles no pudiste.
6. Lo que quedó fuera y por qué.

Decí "probado" solo de lo que abriste y usaste. Lo que compila pero no
abriste, va como "sin probar".

## Si algo se rompió después de mergear

Revertí el PR entero (`git revert` del merge en una rama nueva, con su PR). No
arregles en caliente sobre `main`. Como una migración visual no toca la base,
revertir no deja datos a medio camino.

## Lotes de seguimiento de pedidos

Aplicá la matriz y las pruebas de [seguimiento-pedidos.md](seguimiento-pedidos.md): dos circuitos verificados, selección por tipo real de pedido, estados excepcionales, permisos por cuenta, celular y concordancia entre tarjeta/lista/detalle.

## Lotes de tienda, productos e imágenes

Aplicá la matriz previa y las pruebas de [tienda-carrito-y-productos.md](tienda-carrito-y-productos.md): un solo pedido por confirmación, precio y stock resueltos en el servidor, carrito que no se pierde ante un error, aislamiento entre clientes, alta/edición/desactivación por rol, original idéntico al archivo subido, alternativa cuando no hay imagen, celular con cámara y ninguna pantalla con pagos.
