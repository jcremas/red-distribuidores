# Revisión v10 · Formato de skill corregido

Este ZIP es una **skill individual**, no un plugin. Contiene `SKILL.md` en la raíz y una descripción menor de 1024 caracteres. No necesita manifiesto de plugin.

- En Claude, importá este ZIP en la sección de Skills; no en la sección de plugins.
- En Claude Code, creá `.claude/skills/migracion-svi/` y descomprimí el **contenido** del ZIP ahí. El resultado debe ser `.claude/skills/migracion-svi/SKILL.md`, junto a `referencias/`, `assets/` y `scripts/`.
- Esta revisión conserva todas las referencias y recursos de v8. Los cambios son de empaquetado y metadatos, no de alcance.
- La validación local no reemplaza la prueba de importación en tu cuenta de Claude.

---

# Migración SVI · guía de uso

Skill para Claude Code. Explica cómo migrar el Sistema Vitivinícola Integral
al estilo 3.0 sin perder procesos, cómo sumarle fluidez y cómo usar los
gráficos de vasija.

## Instalación

- **En el repositorio (recomendado):** copiá la carpeta `migracion-svi/` a
  `.claude/skills/migracion-svi/`, al lado de `ux-ui-svi`. El auditor se
  corre desde la raíz del repositorio.
- **En Claude (Ajustes → Skills):** subí el ZIP tal cual. Todos los archivos
  están dentro de la carpeta `migracion-svi/`.

## Contenido

| Archivo | Para qué |
|---|---|
| `SKILL.md` | reglas intocables, secuencia de cada lote y criterios de aceptación |
| `referencias/fases.md` | línea de base medida, orden de las fases, tamaño de un PR |
| `referencias/equivalencias.md` | clases viejas → tokens, componentes viejos → nuevos |
| `referencias/flujo.md` | diez mejoras de fluidez adaptadas a Next.js y Server Actions |
| `referencias/graficos.md` | gráficos en movimiento: barras que crecen, líneas que se dibujan, vasijas que se llenan |
| `referencias/vasijas.md` | dónde y cómo usar los gráficos de vasija |
| `referencias/verificacion.md` | ficha "qué hace hoy", pruebas, roles, contenido del PR |
| `referencias/inicios-y-tarjetas.md` | inicios por espacio, tarjetas accionables y portal sin pagos |
| `referencias/operaciones-animadas.md` | trasiego y corte según selección, vista previa y guardado separados |
| `scripts/auditar-ui.mjs` | cuenta colores fuera de tokens por archivo; solo lee |
| `assets/vasija-grafico.tsx` | componente listo para `components/svi/` |
| `assets/vasijas/*.svg` | los siete dibujos sueltos y un ejemplo de cada uno con vino |

## Qué se comprobó y qué no

- El auditor se corrió sobre una copia de lectura del repositorio (commit
  `a0fa77c`, versión 3.2.0): de ahí salen los números de `fases.md`.
- El componente de vasijas se dibujó para los siete tipos, en claro y
  nocturno, con distintos niveles, y se revisó la imagen.
- **No se probó dentro del sistema real**: ni la compilación con su Tailwind,
  ni las pantallas, ni los roles. Eso lo hace Claude en una rama, con su PR.
- El repositorio de GitHub no fue modificado.

## Revisión v3

Reemplaza v2 conservando sus gráficos, assets y auditor. Agrega las dos referencias anteriores. No incluye videos nuevos ni una implementación probada de las tarjetas o transferencias animadas. Las mediciones anteriores son históricas: Claude debe verificarlas en su rama actual.

## Revisión v4 · mapa de vasijas elegido

Incluye `referencias/mapa-vasijas-prototipo.md` y `assets/referencia-prototipo/`: dos capturas reales y cuatro fuentes documentales. Reemplaza v3, conservando sus contenidos. Para el mapa mandan las fichas con líquido de fondo, no la propuesta anterior de siluetas al costado. La captura nocturna tiene un problema de contraste que Claude debe corregir manteniendo el aspecto. No se implementó nada en GitHub.

## Revisión v5 · Tablero / Lista transversal

Agrega `referencias/tablero-y-lista.md` y la fuente documental de Órdenes. Reemplaza v4 conservando vasijas, gráficos, inicios y operaciones animadas. Claude debe inventariar todas las colecciones y ofrecer las dos vistas, conservando filtros, acciones, permisos y vistas especiales. No se implementó esa extensión en el sistema real.

## Revisión v6 · Informes por espacio

Agrega `referencias/informes-por-espacio.md` y la fuente documental de Informes. Reemplaza v5 conservando lo anterior. Incluye catálogo propuesto, filtros, permisos, tablero de tarjetas y uso obligatorio en celular. El prototipo solo muestra avisos: no se probaron exportaciones reales en GitHub.

## Revisión v7 · Seguimiento gráfico de pedidos

Reemplaza v6 conservando todos sus archivos. Agrega `referencias/seguimiento-pedidos.md` y dos fuentes visuales de «Mis pedidos». Claude debe verificar los circuitos de cliente final y distribuidor antes de configurarlos, respetar permisos y probar celular/PC. No se implementó ni probó esta ampliación en el sistema real.

## Revisión v8 · Carrito, alta de productos e imagen original

Reemplaza v7 conservando todos sus archivos. Agrega `referencias/tienda-carrito-y-productos.md` y ocho fuentes documentales del portal del prototipo (marco, catálogo, tarjeta, cantidad, carrito y confirmación). El carrito del prototipo se probó en pantalla, pero guarda todo en memoria con precios de ejemplo. El alta de productos y la subida de imágenes **no existen en el prototipo**: son una propuesta que Claude debe contrastar con lo que ya tenga el sistema real y aprobar con Javier antes de tocar la base o el almacenamiento. Nada se implementó ni probó en GitHub.
