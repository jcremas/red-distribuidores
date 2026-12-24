---
name: ux-ui-svi
description: Estilo visual y de interacción del Sistema Vitivinícola Integral (versión 3.0), sacado del prototipo de Lovable que aprobó Javier. Usalo SIEMPRE que crees o cambies una pantalla, componente, tablero, gráfico, formulario o menú de esta app (bodega o red), y al portar pantallas del prototipo. Define paleta, tipografías, tarjetas KPI, alarmas con acción, fichas laterales, mapa de vasijas, curvas, insignias, formato es-AR y la versión para celular.
---

# UX/UI del Sistema Vitivinícola Integral 3.0

Fuente: prototipo "Sistema Vitivinicola Integral 3.0 prototipo" en Lovable
(proyecto `f221a244-9277-46b2-9a40-9b787c1c425f`). Es la referencia visual; si
dudás de cómo se ve algo, leé su código con las herramientas de Lovable
(`list_source_code_files`, `read_source_code_file`), carpeta `src/components/svi/`.

El prototipo usa datos de ejemplo. **Nunca copies sus datos, su store ni sus
reglas**: acá los datos vienen de Supabase con RLS y las reglas viven en la base
(ver CLAUDE.md). Del prototipo se trae solo la forma: estilos, componentes y
flujo de pantalla.

## 1. Principios (en este orden)

1. **Primero "¿qué tengo que hacer hoy?", después "¿cómo está todo?".** Cada
   inicio abre con un saludo, la fecha y "Tenés N temas para resolver hoy", luego
   KPIs, luego la lista de cosas para resolver.
2. **El número grande primero.** El dato principal en tipografía display grande;
   la explicación chica debajo; la comparación (vs mes anterior) al pie.
3. **Acción en el lugar.** Una alarma trae sus botones (Crear orden de trabajo,
   Ver curva, Resolver, Posponer). No mandes al usuario a otra pantalla para
   actuar sobre lo que está viendo.
4. **Paneles laterales en vez de cambiar de página.** Lote, vasija, orden y
   pedido se abren en una ficha lateral (Sheet) sobre la lista, que no se pierde.
5. **Los colores significan algo.** Verde, ámbar y rojo SOLO para estados y
   alarmas. El color del vino (tinto, blanco, rosado) es un punto y es igual en
   todas las pantallas. El bordó es la marca y la acción principal.
6. **Mucho aire, poca tinta.** Tarjetas suaves, bordes finos, sombras casi
   invisibles, grillas de gráficos tenues.
7. **Respetar roles.** El enólogo nunca ve plata (ni costos ni precios): si una
   pantalla del prototipo muestra costo/L, en la app se oculta para ese rol, igual
   que hoy.
8. **Español rioplatense con vos**, frases cortas, sin jerga técnica de sistemas.

## 1b. Regla de Javier: todo en la misma pantalla (obligatoria al rediseñar)

Javier pidió revisar TODAS las interfaces con esta regla, sin perder ningún proceso (mismas funciones de la base, mismas validaciones):

- **Lista + ficha lateral.** Toda lista (pedidos, distribuidores, lotes, órdenes, solicitudes, OC…) abre el detalle en un panel a la derecha (`FichaLateral`, por URL `?ver=<id>` o `?lote=`), sobre la lista atenuada. La ficha resume con 3 KPIs grandes (Cormorant), un bloque de datos clave en 2 columnas, las 2 acciones principales como botones (primario bordó + borde) y lo último relacionado (p. ej. últimos pedidos con su insignia de estado). La página de detalle completa sigue existiendo y se enlaza ("Ficha completa").
- **Alta y registros cortos en panel lateral.** "Nuevo pedido", "Registrar pago", "Nueva solicitud", etc. se abren en un panel a la derecha (`?nuevo=1`) con encabezado "REGISTRAR" + título + bajada, campos apilados de ancho completo (selects con chevron, unidad dentro del input), un total calculado en una franja `bg-muted`, y pie fijo con **Cancelar** (borde) y **Guardar** (primario) a mitad de ancho cada uno. Formularios largos (pedido con muchos renglones) pueden seguir en su página, pero arrancan desde el panel.
- **Chips de estado con contador** arriba de cada lista: "Todos · 30", "Por confirmar · 5"… el activo relleno bordó. Encabezado con "N registros · $ total".
- **Filas ricas**: código en negrita, nombre + ubicación en gris debajo, fechas, insignia de riesgo ("● Riesgo") junto a la fecha comprometida, estado como insignia, importe alineado a la derecha.
- **Entidades como tarjetas** cuando importan sus números (distribuidores, proveedores, depósitos): nombre, ubicación con ícono, insignia de alerta ("● Con vencido"), 3 cifras (venta anual, deuda, rotación) y una barra de "uso del límite" (verde < 80 %, ámbar ≥ 80 %, rojo > 100 %). Clic abre la ficha lateral.
- Desplegables (`<details>` o selects) para acciones secundarias en vez de botones sueltos.

## 2. Paleta y tokens

- Bordó `#8C2B3A` (primary, acción principal, tinto)
- Vino oscuro `#24121A` (barra lateral, texto, fondo del modo oscuro)
- Crema `#F7F2EA` (fondo claro)
- Dorado `#D9B86A` (detalles, ítem activo de la barra lateral, anillo de foco en oscuro)
- Estados: success verde, warning ámbar, destructive rojo, info azul.
- Vino: `wine-tinto` (= bordó), `wine-blanco` (amarillo pálido), `wine-rosado` (rosa).

Los valores exactos, en claro y oscuro, están en
`referencias/tokens.md`, listos para `app/globals.css` y
`tailwind.config.ts` (Tailwind 3). Usá siempre los tokens (`bg-primary`,
`text-muted-foreground`, `border-border`, `bg-success/12`), nunca hex sueltos
ni `neutral-*` / `red-*` de Tailwind en pantallas nuevas.

Mapeo con lo que hoy existe: `vino` (#6b1f2a) pasa a `primary`; `tinta` pasa a
`foreground`/`sidebar`. Mientras convivan pantallas viejas, no borres `vino` ni
`tinta` del config.

## 3. Tipografía

- **Cormorant Garamond 600** (`font-display`, letter-spacing -0.01em): títulos de
  página (`text-4xl sm:text-[2.75rem]`), números grandes de KPI (`text-[2.5rem]
  leading-none`), títulos de estado vacío. Nunca en texto corrido ni tablas.
- **DM Sans** para todo lo demás, con números tabulares (`tnum`) en el body.
- Rótulos: `text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground`.
- Títulos de panel: `text-[15px] font-semibold`.
- Cargalas con `next/font/google` en `app/layout.tsx` y exponelas como
  `--font-sans` / `--font-display`.

## 4. Superficies

- `card-soft`: `rounded-xl border bg-card shadow-soft` (radio 12 px).
- Hover de algo clickeable: `hover:shadow-lift`, sin cambiar de color.
- Sombras: `soft` = 0 1px 2px 5 % + 0 4px 14px -6px 9 %; `lift` = 0 2px 4px 6 % +
  0 14px 30px -12px 18 % (del color de texto).
- Fondo de página crema; tarjetas un poco más claras que el fondo.

## 5. Estructura global

- **Barra lateral** oscura (`bg-sidebar`), colapsable, con el logo, selector
  segmentado **Bodega | Red** (activo en dorado), secciones con rótulo, ítem activo
  con fondo `sidebar-accent` y raya dorada a la izquierda, usuario y rol al pie,
  "Colapsar" abajo.
- **Barra superior**: buscador universal (Ctrl+K abre una paleta de comandos que
  busca lotes, vasijas, pedidos y distribuidores), botón primario **+ Registrar**
  (menú: Trasiego, Merma, Análisis, Control de fermentación, Pesada de uva, Relleno
  de barricas, Uso de insumo, Pedido, Pago; cada uno abre un formulario corto en
  panel lateral), campana con contador que abre el Centro de alarmas, interruptor
  de modo oscuro.
- **Celular**: la barra lateral se vuelve barra inferior de 4 íconos y el botón
  Registrar flota; listas como tarjetas grandes y botones de al menos 44 px.
- Contenido con ancho máximo cómodo y `px-6 lg:px-10`, encabezado con
  `Encabezado` (sobre-título en mayúsculas, título display, bajada).

## 6. Componentes (nombres del prototipo; recrealos en `components/svi/`)

| Componente | Qué es | Reglas |
|---|---|---|
| `Encabezado` | sobre-título, título display, bajada, acciones a la derecha | uno por pantalla |
| `Kpi` | rótulo + ícono, número display + unidad, detalle, mini línea, variación vs mes anterior | variación verde si es buena para la bodega, roja si es mala (no por subir o bajar); esqueleto mientras carga; clickeable abre el detalle |
| `MiniLinea` | sparkline SVG 96×36, línea 1,75 px y área al 12 % | solo tendencia, sin ejes |
| `AlarmaTarjeta` | borde izquierdo de 4 px por prioridad (rojo Alta, ámbar Media, borde Baja), insignias de prioridad y área, responsable, título, "por qué importa", acciones | acción principal "Crear orden de trabajo" en primary; Posponer pide motivo (3 motivos rápidos + otro) |
| `Insignia` | píldora `rounded-full border px-2 py-0.5 text-[11px]` con tono | tonos: ok, alerta, peligro, neutro, info, vino, oro |
| `InsigniaEtapa` | mosto (oro), en fermentación (vino con punto), vino nuevo (info), crianza (oscura), listo (ok), agotado (tachado) | |
| `InsigniaPedido` | Por confirmar (alerta), Confirmado (vino), En preparación (info), Despachado (neutro), Entregado (ok) | |
| `InsigniaDueno` | "Propio" en texto gris, o "Terceros · Nombre" en oro | |
| `PuntoVino` | círculo de 10 px del color del vino con anillo fino y `aria-label` | siempre junto al código del lote |
| `Panel` | tarjeta con título, bajada y acción en el encabezado | |
| `MapaNave` / `FichaVasija` | grilla de fichas; el llenado es un relleno desde abajo del color del vino (tenue), código arriba, % y lote abajo, punto de color arriba a la derecha; vacía con borde punteado y "Vacía" | tooltip con código, lote y litros; clic abre la ficha de la vasija; leyenda Tinto/Blanco/Rosado/Vacía abajo |
| `CurvaFermentacion` | densidad (verde, 2,25 px) y temperatura (azul, 2 px) con la banda objetivo sombreada en azul al 12 % | badge "Frenada" rojo si la densidad no bajó en 24 h |
| `Vacio` | caja punteada con título display y texto | todo listado vacío lo usa |
| Ficha lateral de lote | Sheet ancho: encabezado (punto, código, nombre, etapa), 3 números grandes, pestañas Resumen / Análisis / Movimientos / Costos / Trazabilidad, botones Trasiego, Análisis, Planificar corte, Embotellar | pestaña Costos y costo/L ocultos para enólogo |

## 7. Gráficos

- Recharts. Grilla horizontal tenue, sin línea de eje, ticks en `muted-foreground`
  11 px, sin animación de entrada en curvas que se actualizan.
- Tooltip propio (`CajaTooltip`): tarjeta con fecha y valores formateados es-AR.
- Series: `chart-1` bordó, `chart-2` dorado, `chart-3` rosa viejo, `chart-4` gris
  cálido, `chart-5` vino oscuro, en ese orden fijo. Límites (acidez volátil, SO₂)
  como línea punteada roja.
- Antes de un gráfico nuevo, seguí también el skill `dataviz` (un solo eje por
  gráfico salvo la curva de fermentación, leyenda si hay 2 o más series).

## 8. Movimiento

- framer-motion: `Aparecer` = opacidad 0→1 y y 10→0 en 0,28 s, escalonado 45 ms
  por tarjeta (máximo 12).
- Esqueletos (`Skeleton`) con la forma real mientras carga; nunca un spinner solo.
- Toasts (sonner) tras cada registro: "Registrado", con acción "Ver" cuando aplica.
- Respetá `prefers-reduced-motion`.

## 9. Formato

Usá las funciones de `referencias/tokens.md` (§ Formato): `fmtNum` (412.300),
`fmtL` (412.300 L), `fmtKg`, `fmtMoney` ($ 1.234), `fmtMoneyCorto` ($ 12,4 M /
$ 850 mil), `fmtPct` (78 %), `fmtFecha` (12/03/2025), `fmtFechaCorta` (12/03).
Espacio antes de L, kg, % y °C. Si la app ya tiene un helper equivalente, usá ese.

## 10. Accesibilidad

- Nunca solo color: prioridad con punto + palabra, vino con punto + `aria-label`.
- Foco visible: `focus-visible:ring-2 ring-ring`.
- Contraste AA en texto; el ámbar como texto usa `warning-foreground`, no `warning`.
- Objetivos táctiles de 44 px en celular.

## 11. Cómo portar una pantalla del prototipo

1. Leé el archivo de la pantalla en Lovable y los componentes `svi/` que usa.
2. Si el componente no existe todavía en `components/svi/`, crealo primero
   (con tokens, sin datos).
3. La página es un Server Component que consulta Supabase con `sesionBodega()` /
   el cliente de servidor, como las pantallas actuales; lo interactivo va en un
   componente cliente.
4. Reemplazá el store de ejemplo por las vistas y funciones reales (`v_lotes`,
   `v_vasijas`, `v_existencias`, `v_recomendaciones`, etc.). Si falta un dato, se
   agrega en la base con una migración aditiva, no se calcula en el front.
5. Acciones (Resolver, Crear orden, Registrar) llaman a las funciones de la base
   que ya existen; revisá permisos por rol.
6. Probá claro y oscuro, escritorio y celular, y los roles enólogo, operario,
   dirección y comercial.

## 12. No hacer

- Hex sueltos, `neutral-*`, `red-*`, `green-*` en pantallas nuevas.
- Rojo o verde para decorar o para identificar series.
- Navegar a otra página para una acción que puede hacerse en una ficha lateral.
- Mostrar plata al enólogo.
- Traer el store, los datos de ejemplo o la lógica de reglas del prototipo.
- Fuentes por `@import` remoto: usar `next/font`.
