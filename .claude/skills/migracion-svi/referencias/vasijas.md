# Gráficos de vasija

**Cambio v4:** para el mapa manda [mapa-vasijas-prototipo.md](mapa-vasijas-prototipo.md): fichas con forma y líquido de fondo, elegidas por Javier. Los SVG de esta referencia siguen para otras vistas, no reemplazan esas fichas.

`assets/vasija-grafico.tsx` dibuja la silueta de cada tipo de vasija con el
nivel de llenado en el color del vino. Sin dependencias, sin `'use client'`,
con tokens: cambia solo entre claro y nocturno.

## Instalación

1. Copiá `assets/vasija-grafico.tsx` a `components/svi/vasija-grafico.tsx`.
   Tiene que quedar dentro de `components/`: Tailwind 3 solo genera las clases
   `fill-wine-*` y `stroke-wine-*` que ve en los archivos de `content`.
2. No hace falta tocar `tailwind.config.ts` ni `globals.css`: usa `card`,
   `muted-foreground` y `wine-tinto | blanco | rosado | naranjo`, que ya están.
3. Sumalo a `components/svi/guia.tsx` (guía de estilos): los siete tipos,
   vacía, a medio llenar, llena, sin color y no operativa.

`assets/vasijas/*.svg` son los mismos dibujos como archivos sueltos, para
documentos o etiquetas impresas. En la app usá el componente, no los archivos.

## Tipos

Son los del `check` de `vasijas.tipo` (migración 0027) y de `TIPOS_VASIJA` en
`lib/format.ts`. Un valor desconocido se dibuja como `otro`.

| `tipo` | Dibujo |
|---|---|
| `tanque` | cilindro vertical de acero con fondos bombeados, boca, puerta y patas |
| `pileta` | bloque de hormigón con boca superior y puerta frontal |
| `barrica` | barrica acostada con aros, tapón y cuna |
| `huevo` | ovoide de hormigón con cuello y patas |
| `bin` | cajón de vendimia con borde, nervaduras y patas |
| `cisterna` | cilindro horizontal sobre apoyos |
| `otro` | recipiente genérico |

Si la base suma un tipo, agregá su forma a `FORMAS_VASIJA` en el mismo PR que
la migración: `cuerpo` (contorno cerrado que se llena), `y0` e `y1` (alto útil
del nivel) y `detalles` (trazos encima). El lienzo es de 64 × 72.

## Uso

```tsx
import { VasijaGrafico } from '@/components/svi/vasija-grafico';

<VasijaGrafico tipo={v.tipo} color={v.lote_color} pct={v.ocupacion_pct} estado={v.estado} />
```

| Prop | De dónde sale | Efecto |
|---|---|---|
| `tipo` | `vasijas.tipo` | elige la silueta |
| `color` | color del lote (`tinto`, `blanco`, `rosado`, `naranjo`) | color del relleno; sin color y con vino, relleno neutro |
| `pct` | `v_vasijas.ocupacion_pct` | altura del nivel; 0 o sin dato, vacía |
| `estado` | `vasijas.estado` | distinto de `operativa`: contorno punteado |
| `titulo` | — | texto para lectores de pantalla; sin él, el dibujo es decorativo |
| `className` | — | tamaño y color del contorno (`text-muted-foreground` por defecto) |

El porcentaje viene de la vista. **No lo calcules en el front** dividiendo
litros por capacidad: la base ya lo hace.

Tamaños probados: `h-6 w-[22px]` (leyenda, chip), `h-9 w-8` (fila de tabla),
`h-12 w-11` (ficha del mapa), `h-28 w-24` o más (ficha de la vasija).

## Dónde va

`VasijaFicha` (en `components/svi/mapa-nave.tsx`) hoy no trae `tipo`, y la
consulta de `/bodega/inicio` a `v_vasijas` tampoco lo pide: sumá `tipo` al
tipo y a ese `select`. `/bodega/vasijas` ya lee `tipo` de esa misma vista, así
que no requiere migración.

| Pantalla | Cambio |
|---|---|
| Mapa de vasijas (`/bodega/inicio`, que usa `FichaVasija`; y `/bodega` si se le suma el mapa) | Conservar la ficha con forma, líquido como fondo, código, porcentaje, lote y punto de vino: ver mapa-vasijas-prototipo.md. |
| Lista de vasijas (`/bodega/vasijas`) | Silueta chica al lado del código o en la columna Tipo, con el nombre del tipo en texto. Chips de tipo con silueta. |
| Ficha de vasija (`/bodega/vasijas/[id]`) | Silueta grande en el encabezado junto a los números: litros, capacidad, ocupación. |
| Barricas (`/bodega/barricas`) | Silueta de barrica por grupo, con el nivel del grupo si la vista lo da. |
| Movimientos y trasiegos | Origen → destino con las dos siluetas y una flecha. |
| Etiquetas QR (`/bodega/vasijas/etiquetas`) | Opcional. Si se suma, probar la impresión: en papel el relleno tenue casi no se ve; usar solo el contorno. |
| Leyenda | `LeyendaVasijas` al pie del mapa, al lado de `LeyendaVino`. Pasale `et` de `lib/format`. |

## Reglas

- El dibujo acompaña al texto, no lo reemplaza: el tipo y el porcentaje
  siguen escritos. En el mapa, el `title` y el `aria-label` de la ficha ya
  dicen código, lote y litros: no pases `titulo` ahí.
- El relleno es el color del vino, tenue. El contorno nunca es verde, ámbar
  ni rojo: el estado (en limpieza, en reparación, fuera de servicio) va en
  una `Insignia` con su palabra.
- Vasija vacía: silueta sin relleno. No operativa: contorno punteado, además
  de la insignia.
- La animación inicial y cambios de nivel siguen `graficos.md` y `mapa-vasijas-prototipo.md`: una vez, valor exacto, sin falsas esperas y con alternativa estática.
- En el mapa con muchas vasijas (60 barricas), agrupá por grupo antes que
  dibujar 60 siluetas idénticas.

## Verificación

- Los siete tipos en `/guia-estilos`, en claro y nocturno.
- Niveles 0, 1, 50, 99 y 100 %: en 1 % se ve algo, en 100 % no sobra línea de
  superficie.
- Una vasija con tipo `null` o desconocido no rompe la pantalla.
- A 390 px el mapa sigue entrando sin scroll horizontal.
- Dos vasijas en la misma pantalla no comparten relleno (cada una genera su
  propio `clipPath` con `useId`).
