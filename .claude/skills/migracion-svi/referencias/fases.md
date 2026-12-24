# Fases y orden de la migración

## Línea de base

Medición hecha sobre `main` en el commit `a0fa77c` (versión 3.2.0, PR #66) con
`scripts/auditar-ui.mjs`. Volvé a medir antes de empezar: el número real es el
de tu rama, no este.

| Qué | Cantidad |
|---|---:|
| Archivos `.ts`/`.tsx` revisados en `app/` y `components/` | 188 |
| Pantallas (`page.tsx`) | 123 |
| Pantallas sin ningún color fuera de tokens | 23 |
| Colores crudos de Tailwind (`neutral-500`, `red-700`…) | 1.015 |
| Blanco o negro fijos (`bg-white`, `text-black`…) | 50 |
| Colores del estilo anterior (`vino`, `tinta`) | 65 |
| Hex sueltos | 120 |
| **Total fuera de tokens** | **1.250** |
| `toLocaleString` fuera de `lib/format.ts` | 61 |

Los diez archivos con más pendientes en esa medición: `components/bodega.tsx`
(57), `components/svi/shell.tsx` (51), `app/(app)/bodega/lotes/[id]/page.tsx`
(49), `bodega/embotellados/[id]/page.tsx` (42), `bodega/cortes/[id]/page.tsx`
(35), `estadisticas/page.tsx` (33), `components/rio-vino.tsx` (27),
`bodega/muestras/[id]/page.tsx` (25), `bodega/tablero/page.tsx` (25),
`insumos/page.tsx` (25).

Guardá la línea de base en el repositorio, una sola vez, en el PR de
preparación:

```bash
node .claude/skills/migracion-svi/scripts/auditar-ui.mjs --json > docs/ui-linea-de-base.json
```

Y en cada PR siguiente:

```bash
node .claude/skills/migracion-svi/scripts/auditar-ui.mjs --comparar docs/ui-linea-de-base.json
node .claude/skills/migracion-svi/scripts/auditar-ui.mjs --md   # tabla para pegar en el PR
```

Al cerrar un lote, regenerá `docs/ui-linea-de-base.json` en el mismo PR: así el
siguiente compara contra lo ya ganado y no se puede retroceder.

## Por qué el modo nocturno hoy "anda" en pantallas viejas

`app/globals.css` tiene un bloque de compatibilidad (`.dark .bg-white`,
`.dark .text-neutral-500`… con `!important`) que repinta las clases viejas más
comunes. Tapa lo frecuente y deja pasar lo raro: una clase que no está en esa
lista queda clara sobre fondo oscuro. Caso comprobado: las columnas del tablero
de `/crm` usan `bg-neutral-100/60` (`app/(app)/crm/page.tsx`); con la opacidad
en el nombre, la regla `.dark .bg-neutral-100` no la alcanza y la columna queda
gris claro con el texto pálido encima. Pasa igual con cualquier variante con
opacidad (`/50`, `/60`) y con tonos no listados (`bg-neutral-200`,
`border-neutral-400`). La solución
de fondo no es agrandar la lista sino migrar la pantalla; el bloque se borra al
final (fase 6).

## Orden

Cada fase es uno o varios PR. No se empieza una fase con la anterior a medias.

### Fase 0 · Preparación (sin cambios visibles)

- Copiar este skill a `.claude/skills/migracion-svi/`.
- Guardar la línea de base.
- Agregar a `CLAUDE.md`, en Convenciones, una línea que apunte a este skill.
- Abrir un PR chico. Sirve para comprobar que el flujo de PR y Preview anda.

### Fase 1 · Gráficos de vasija

Ver [vasijas.md](vasijas.md). Es chica, visible y no toca procesos: buen
primer PR real. El nivel de llenado sube desde el fondo cuando la vasija
aparece: ver [graficos.md](graficos.md).

### Fase 2 · Componentes compartidos

`components/ui.tsx`, `components/client.tsx`, `components/bodega.tsx`,
`components/bodega-client.tsx`, `components/Barras.tsx`,
`components/rio-vino.tsx`, `components/sin-conexion.tsx`,
`components/apoyo.tsx`, `components/material.tsx`,
`components/comprobante-pago.tsx`, `components/crear-usuario.tsx`,
`components/importador-bodega.tsx`, `components/stock-bodega.tsx`.

Los usa casi todo: migrarlos primero mejora decenas de pantallas de una vez y
evita arreglar lo mismo cien veces. **No cambies sus nombres ni sus props**: se
cambia lo que dibujan. `components/svi/shell.tsx` tiene hex del dorado y del
vino oscuro puestos a mano: pasalos a tokens de barra lateral sin cambiar cómo
se ve. Los gráficos (`components/Barras.tsx`, `components/svi/graficos.tsx`)
se animan en el mismo PR: ver [graficos.md](graficos.md).

Un PR por archivo grande (`bodega.tsx`, `bodega-client.tsx`) y uno para el
resto.

### Fase 3 · Pantallas de uso diario

1. Red: `/crm` y `/crm/cuentas/[id]`, `/pedidos` y `/pedidos/[id]`,
   `/cuenta-corriente`, `/pagos`.
2. Bodega: `/bodega/ordenes`, `/bodega/lotes/[id]` y su asistente,
   `/bodega/vasijas/[id]` y `aforo.tsx`, `/bodega/movimientos`,
   `/bodega/analisis`, `/bodega/vendimia`.

### Fase 4 · Fichas de detalle y pantallas de dirección

`/bodega/embotellados/[id]`, `/bodega/cortes/[id]`, `/bodega/muestras/[id]`,
`/bodega/inventario/[id]`, `/bodega/tablero`, `/bodega/rio`, `/bodega/inv`,
`/estadisticas`, `/cashflow`, `/costos`, `/tablero`, `/insumos`,
`/produccion`, `/listas/[id]`, `/listas-clientes/[id]`,
`/distribuidores/[id]`, `/proveedores/[id]`.

### Fase 5 · El resto

Todo lo que el auditor siga listando, más el portal de clientes
(`app/(cliente)`), el acceso (`app/login`) y las pantallas de configuración
(`/usuarios`, `/competencia`, parámetros y reglas de bodega).

### Fase 6 · Cierre

Solo cuando el auditor da 0 en crudos, fijos y anterior:

- Borrar de `app/globals.css` el bloque "Pantallas anteriores al estilo 3.0".
- Quitar `vino` y `tinta` de `tailwind.config.ts`.
- Recorrer todas las pantallas en nocturno una vez más: al sacar el bloque,
  lo que estaba tapado queda a la vista.
- Actualizar `CLAUDE.md` y el skill `ux-ui-svi` (ya no hay convivencia).

### En paralelo, después de la fase 3 · Fluidez

Ver [flujo.md](flujo.md). Cada mejora es un PR propio y se prueba primero en
CRM, Órdenes y Pedidos.

## Tamaño de un PR

- Hasta 8 archivos de pantalla o un componente compartido grande.
- Un solo tipo de cambio: o migra, o agrega comportamiento.
- Si el diff de una pantalla pasa las 300 líneas, partila: primero estructura
  (encabezado, tarjetas, tabla), después detalles.
