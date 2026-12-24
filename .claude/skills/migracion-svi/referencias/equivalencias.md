# Equivalencias: del estilo anterior a los tokens

Los tokens están en `app/globals.css` y `tailwind.config.ts`. Usá la tabla
como punto de partida y mirá el resultado: una equivalencia mecánica puede
dejar dos grises iguales donde antes había jerarquía.

## Superficies y texto

| Antes | Ahora | Nota |
|---|---|---|
| `bg-white` | `bg-card` | tarjeta, fila, panel |
| `bg-neutral-50`, `bg-gray-50` | `bg-background` o `bg-muted/50` | fondo de página o franja suave |
| `bg-neutral-100`, `bg-neutral-200`, `bg-gray-100` | `bg-muted` | columna de tablero, franja de total, pie |
| `hover:bg-neutral-50`, `hover:bg-neutral-100` | `hover:bg-accent/40` (fila) o `hover:bg-accent` (botón) | |
| `text-neutral-900`, `text-neutral-800`, `text-tinta` | `text-foreground` | |
| `text-neutral-700` | `text-foreground` o `text-foreground/80` | |
| `text-neutral-600`, `text-neutral-500` | `text-muted-foreground` | |
| `text-neutral-400`, `text-neutral-300` | `text-muted-foreground` | nunca más claro: no se lee en nocturno |
| `border-neutral-100`, `-200`, `-300` | `border-border` | separador muy tenue: `border-border/60` |
| `divide-neutral-100`, `-200` | `divide-border` | |
| `ring-neutral-*` | `ring-border` | foco: `ring-ring` |
| `shadow`, `shadow-sm`, `shadow-md` | `shadow-soft`; al pasar el puntero `hover:shadow-lift` | |
| `rounded`, `rounded-md` en tarjetas | `rounded-xl` | campos y botones: `rounded-lg` |
| `text-black`, `bg-black` | `text-foreground`, `bg-foreground` | fondo de modal: el velo de `FichaLateral` |

## Marca

| Antes | Ahora |
|---|---|
| `bg-vino`, `text-vino`, `border-vino` | `bg-primary`, `text-primary`, `border-primary` |
| `bg-vino-claro`, `hover:bg-vino-claro` | `bg-accent`, `hover:bg-accent` |
| `text-white` sobre `bg-vino` | `text-primary-foreground` |
| `bg-tinta`, `bg-tinta-soft` | `bg-foreground` (raro) o tokens de la barra lateral |
| enlaces `text-vino hover:underline` | clase `link` |

## Estados (solo estados y alarmas)

| Antes | Ahora |
|---|---|
| `bg-red-50 text-red-700 border-red-200` | `bg-destructive/10 text-destructive border-destructive/30` |
| `bg-amber-50 text-amber-800 border-amber-200`, `yellow-*` | `bg-warning/15 text-warning-foreground border-warning/40` |
| `bg-green-50 text-green-700 border-green-200`, `emerald-*` | `bg-success/12 text-success border-success/30` |
| `bg-blue-50 text-blue-700`, `sky-*` | `bg-info/12 text-info border-info/30` |
| texto ámbar suelto | `text-warning-foreground` (no `text-warning`: no llega a contraste) |

Si el rojo, verde o ámbar viejo **no** indicaba un estado (era decoración, o
distinguía series de un gráfico), no lo traduzcas a un token de estado: usá
`primary`, `gold`, `muted-foreground` o la serie `chart-*` que define
`ux-ui-svi`. Una etapa neutra del embudo ("Nuevo", "Contactado") es neutra:
`bg-muted` con `text-foreground`.

## Color del vino

Siempre un punto (`PuntoVino`) o el relleno de una vasija
(`VasijaGrafico`, `FichaVasija`), con `wine-tinto`, `wine-blanco`,
`wine-rosado`, `wine-naranjo`. Nunca un fondo de fila ni un texto.

## Hex sueltos

- En SVG propios (`Barras.tsx`, `rio-vino.tsx`, `aforo.tsx`): reemplazá
  `fill="#..."`/`stroke="#..."` por clases (`className="fill-primary"`,
  `stroke-border`, `fill-muted-foreground`) o por `currentColor` con la clase
  de texto en el contenedor. Un SVG con hex no cambia en nocturno y el bloque
  de compatibilidad no lo alcanza.
- En `style={{ }}`: pasalo a clase. Si el valor es dinámico (un ancho, un
  porcentaje) dejá el `style` solo para ese número, nunca para el color.
- En `shell.tsx`: el dorado `#D9B86A`, el vino oscuro `#24121A` y los grises
  cálidos `#B9AAA6`, `#D9CEC8` pasan a tokens de barra lateral. Agregalos a
  `globals.css` y `tailwind.config.ts` (`sidebar`, `sidebar-foreground`,
  `sidebar-muted`, `sidebar-accent`, `gold`) y verificá que la barra se vea
  idéntica antes y después.

## Componentes

No hay que reescribir las pantallas con componentes nuevos de una: basta con
que los compartidos dibujen con tokens (fase 2). Cuando una pantalla se
rearma, estas son las parejas.

| Anterior (`components/ui.tsx`, `client.tsx`) | Estilo 3.0 (`components/svi/`) | Cuándo cambiar |
|---|---|---|
| `PageHeader` | `Encabezado` (sobre-título, título display, bajada, acciones) | al rearmar la pantalla |
| `Card` | `Panel` | al rearmar |
| `Stat` | `Kpi` | cuando el número es lo principal de la pantalla |
| `Badge` | `Insignia` y sus variantes | siempre que haya estado |
| `Tabla` + filas a mano | `ListaAdaptable` con `FilaTarjeta` para el celular | toda lista que se usa en celular |
| `Filtros` (formulario con selects) | `BarraLista` + `Chip` + `ChipsEstado` | listas con estados contables |
| `Vacio` (ui) | `Vacio` (svi) con título y siguiente paso | siempre |
| `Campo` (ui) | `Campo` (svi/hoja) con `CAMPO` | formularios en panel lateral |
| `Enviar` | `EnviarSvi` | junto con el formulario |
| detalle en página aparte | `FichaLateral` por `?ver=<id>`; la página de detalle sigue existiendo | listas |
| alta en página aparte | `Hoja` por `?nuevo=1` con `PieRegistrar` | altas cortas |

Antes de crear un componente, buscá en `components/svi/` y en `/guia-estilos`.
Si de verdad falta, crealo ahí, con tokens y sin datos, y sumalo a
`components/svi/guia.tsx` en el mismo PR.

## Formato

`toLocaleString` suelto pasa a `lib/format.ts`: `pesos`, `numero`, `fecha`,
`litros`, `kg`, `cant`, `cajas`, `et` para etiquetas. No agregues otro
formateador en un componente (`mapa-nave.tsx` tiene un `fmt` propio: usá
`numero`).

## Lo que NO se cambia al migrar

- `name=` de inputs, `action=` de formularios, `href` de enlaces.
- El orden y el nombre de las columnas de `ExportarCSV`.
- Las condiciones por rol (`admin &&`, `sesionInterna()`, `es_enologo`…).
- Los textos que el usuario ya conoce, salvo error de ortografía.
- Lo que se imprime (`@media print`, etiquetas QR, remitos): probalo con
  vista previa de impresión.
