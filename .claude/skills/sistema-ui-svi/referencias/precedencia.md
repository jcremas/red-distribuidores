# Versiones revisadas y qué cambia

Revisión del 24/12/2026 contra el código v3.29.0. **Vigente** = se sigue tal cual. **Reemplazado** = usá la columna derecha.

## Estado de cada skill

| Skill | Versión | Vigente | Reemplazado |
| --- | --- | --- | --- |
| `interfaz-svi` | v5 | Criterio de inicio y pendientes, fichas laterales, filtros, celular y PC, contraste nocturno | Lo que describe del MVP: TanStack, shadcn, Recharts, framer-motion, Zustand, Sonner, `src/styles.css` y sus rutas |
| `navegacion-svi` | v2 | Invariantes, barra compacta, menú móvil, validación | El catálogo de íconos (instantánea vieja). La fuente es `lib/menus.ts` + `components/svi/iconos.ts`. Los defectos que describe (letras, selector oculto) ya están corregidos |
| `migracion-svi` | v10 | Secuencia, equivalencias de color, vasijas, gráficos, tienda, seguimiento, informes, Tablero/Lista | Las fases de color ya hechas y su línea de base v3.2.0 |
| `ux-ui-svi` | del repo | Estilo general, tipografías, tono | Ver tabla siguiente |
| `ux-ui-build` / `ux-ui-review` | 1.0.1 | Método, límites y accesibilidad | Nada |
| `claude-design-to-app` | 0.5.0 | Importar un diseño a Lovable | Nada; ver [claude-design-lovable.md](claude-design-lovable.md) |

## Contradicciones resueltas

| Tema | Decían | Se usa | Motivo |
| --- | --- | --- | --- |
| Dónde viven los colores | `globals.css`, `src/styles.css` | `app/tema.css` | Es lo que hay |
| Librerías de movimiento y gráficos | `ux-ui-svi` las recomienda; `migracion-svi` las prohíbe | No se agregan | `CLAUDE.md` y `migracion-svi` |
| Formatos | `fmtMoney`, `fmtFecha`… | `pesos`, `fecha`, `numero`, `cant`, `litros`, `kg`, `cajas`, `et` | Son los de `lib/format.ts` |
| Espacios | Bodega y Red | Red, Administración y Bodega, más el Portal | `lib/menus.ts` |
| «Confirmado» | bordó / azul | azul (`info`) | Bordó es marca y acción |
| Tokens `chart-*`, `input`, `popover` | listados | no existen | `app/tema.css` |
| Quién mira el PR | Javier mira cada uno | lo que diga `CLAUDE.md` hoy | Manda sobre las skills |
| Productos sin stock en la tienda | no se pueden sumar | se pueden pedir | Javier, 24/12/2026 |
| Fichas del mapa de vasijas | silueta al costado / líquido de fondo | líquido de fondo | Elección de Javier, en `migracion-svi` |

Si en el futuro se actualiza una de esas skills, corregí esta tabla en el mismo PR.
