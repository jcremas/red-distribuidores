# Gráficos en movimiento: que el valor se vea llegar

Un gráfico que aparece ya completo no cuenta nada. Un gráfico que **crece
hasta su valor** muestra de qué parte se está hablando y a dónde llega. La
regla es esta: **todo gráfico se anima la primera vez que aparece en pantalla.**

No es decoración. El movimiento tiene que terminar en el valor exacto que dice
el texto, y tiene que terminar rápido.

## Qué se mueve en cada gráfico del repositorio

| Componente | Archivo | Qué se anima | Cómo |
|---|---|---|---|
| `Barras` (verticales) | `components/Barras.tsx` | Cada barra crece desde la línea de base hasta su altura | `scaleY(0 → 1)` con el origen abajo |
| `BarrasH` (horizontales, embudo y rankings) | `components/Barras.tsx` | Cada barra crece desde la izquierda hasta su largo, una fila detrás de otra | `scaleX(0 → 1)` con el origen a la izquierda |
| `Participacion` (mini barra dentro de una celda) | `components/Barras.tsx` | El relleno crece hasta el porcentaje | `scaleX(0 → 1)` |
| `BarraApilada` (composición varietal, costo por concepto) | `components/svi/graficos.tsx` | La barra entera se llena de izquierda a derecha, manteniendo las proporciones entre tramos | `scaleX(0 → 1)` sobre el contenedor, **no** sobre cada tramo |
| `LineaLimite` (un análisis en el tiempo) | `components/svi/graficos.tsx` | La línea se dibuja de izquierda a derecha; los puntos aparecen después | `pathLength={1}` + `stroke-dashoffset: 1 → 0` |
| `VasijaGrafico` (nivel de llenado) | `components/svi/vasija-grafico.tsx` | El vino sube desde el fondo hasta su nivel | `scaleY(0 → 1)` sobre el grupo del relleno, con el origen abajo |
| Números grandes (`NumeroGrande`, KPI de tablero) | donde se usen | Opcional: el número sube hasta el valor | JS en un componente cliente; el HTML ya trae el valor final |

## Las reglas

1. **Una sola vez por carga de datos.** Se anima cuando el gráfico aparece o
   cuando cambian los datos (otro período, otro filtro). No se anima al pasar
   el puntero, al abrir el tooltip, al hacer scroll ni al volver de una ficha
   que no cambió nada.
2. **Con `transform`, nunca con `width` ni `height`.** `scaleX` y `scaleY` no
   mueven el layout: el gráfico ocupa desde el primer instante su tamaño final
   y nada se corre. Cambiar `width` o `height` en el tiempo hace reflow y
   provoca saltos en la página.
3. **El valor final es el valor real.** La animación se hace sobre el elemento
   que ya tiene el ancho, el alto o el nivel correcto puesto por el código.
   Nunca se estira un valor redondeado ni se lo vuelve a calcular en el front.
4. **CSS, sin dependencias.** Los `@keyframes` van en `app/globals.css`, junto
   a `svi-aparecer` y `svi-panel`. No se instala framer-motion ni ninguna
   librería de animación.
5. **Funciona sin JavaScript.** Con `@keyframes` y `animation-fill-mode: both`
   el navegador anima solo: si el script no llega a correr, el gráfico termina
   igual en su valor final. Por eso no se arranca el gráfico en `scaleX(0)`
   con un `useState` que recién cambia después.
6. **Duraciones cortas.** Barras 450–650 ms, líneas 700–900 ms, vasijas
   600–800 ms. Escalonado con `animation-delay` de 30 a 50 ms por elemento y
   tope de 600 ms, para que una serie de 40 barras no tarde dos segundos.
   Suavizado `cubic-bezier(0.22, 1, 0.36, 1)`. Nada en bucle.
7. **Las etiquetas no se estiran.** En `Barras` el número de arriba y los
   nombres de abajo se animan aparte (aparecen al final), no con la barra: si
   no, el texto se deforma.
8. **"Reducir movimiento" manda.** En `@media (prefers-reduced-motion: reduce)`
   todo queda en su estado final, sin animación. Igual en `@media print`.
9. **El acceso no cambia.** `role="img"` y el `aria-label` con los valores
   reales se quedan como están; el movimiento es decorativo y no se anuncia.

## Cómo se escribe

En `app/globals.css`, al lado de las animaciones que ya están:

```css
@keyframes svi-barra-v { from { transform: scaleY(0); } to { transform: scaleY(1); } }
@keyframes svi-barra-h { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes svi-linea   { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes svi-punto   { from { opacity: 0; } to { opacity: 1; } }

/* Barras verticales (SVG): crecen desde la línea de base. */
.svi-barra-v {
  transform-box: fill-box;
  transform-origin: bottom;
  animation: svi-barra-v 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
}
/* Barras horizontales y rellenos: crecen desde la izquierda. */
.svi-barra-h {
  transform-origin: left;
  animation: svi-barra-h 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
}
/* Línea que se dibuja: el elemento lleva pathLength={1}. */
.svi-linea { stroke-dasharray: 1; animation: svi-linea 0.85s ease-out both; }
.svi-punto { animation: svi-punto 0.25s ease-out both; animation-delay: 0.45s; }

@media (prefers-reduced-motion: reduce) {
  .svi-aparecer, .svi-panel, .svi-barra-v, .svi-barra-h, .svi-linea, .svi-punto { animation: none; }
}
@media print {
  .svi-barra-v, .svi-barra-h, .svi-linea, .svi-punto { animation: none; }
}
```

Y en cada componente, la clase sobre el elemento que **ya tiene el valor
final**; la animación lo lleva desde cero hasta ahí.

### `Barras`: cada barra crece desde la base

```tsx
<rect
  x={x} y={top} width={ancho} height={h} rx={4}
  className="svi-barra-v"
  style={{
    animationDelay: `${Math.min(i * 40, 600)}ms`,
    // una barra negativa cuelga bajo la base: crece hacia abajo
    transformOrigin: d.valor < 0 ? 'top' : 'bottom',
  }}
  fill={...}          // el color que ya tiene el archivo, sin cambiarlo acá
  pointerEvents="none"
/>
```

El `map` de `datos` hoy no usa el índice: sumalo (`datos.map((d, i) => …)`)
para poder escalonar. Los `<text>` del valor y de la etiqueta quedan afuera de
la escala y se les pone `className="svi-punto"` para que aparezcan al final.

### `BarrasH`: una fila detrás de otra

```tsx
{datos.map((d, i) => (
  <li key={d.etiqueta} …>
    <span className="flex items-center gap-2">
      <span
        className="svi-barra-h h-5 max-w-full rounded-r"
        style={{
          width: `${(Math.max(0, d.valor) / max) * 85}%`,
          minWidth: d.valor > 0 ? 2 : 0,
          animationDelay: `${Math.min(i * 45, 600)}ms`,
        }}
      />
      <span className="…">{formato(d.valor)}</span>
    </span>
  </li>
))}
```

La barra tiene que ser un elemento de bloque para que el ancho se aplique. En
`BarrasH` ya lo es: está dentro de `<span className="flex items-center gap-2">`,
así que es un ítem de flex. Si la ponés en un `<span>` suelto sin `display`, el
ancho no se aplica y la animación no se ve.

### `BarraApilada`: se llena la barra entera

La clase va en el contenedor, no en cada tramo, para que las proporciones se
mantengan durante el crecimiento:

```tsx
<div className="svi-barra-h flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-muted" role="img" aria-label={…}>
  {visibles.map((p, i) => <span key={p.etiqueta} className={…} style={{ width: … }} />)}
</div>
```

### `LineaLimite`: la línea se dibuja

```tsx
<polyline
  pathLength={1}
  className="svi-linea stroke-primary"
  points={…}
  fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
/>
```

Cada `<circle>` del punto recibe `className="svi-punto"`; el `<circle>`
transparente con el `<title>` (el área que se pisa con el mouse) no se anima.

### `VasijaGrafico`: el vino sube desde el fondo

```tsx
{nivel > 0 && (
  <g clipPath={`url(#${id})`} className="svi-barra-v">
    <rect x="0" y={y} width="64" height={alto} className={…} />
    {nivel < 100 && (
      <path d={`M0 ${y} H64`} strokeWidth="1.25" vectorEffect="non-scaling-stroke" className={…} />
    )}
  </g>
)}
```

`vectorEffect="non-scaling-stroke"` mantiene el grosor de la superficie
mientras el nivel sube. Si en algún navegador el grupo no escala, animá solo
el `<rect>` y ponele `className="svi-punto"` a la línea de superficie: el
efecto se pierde un poco pero el nivel sigue siendo el correcto.

### Números que suben (opcional)

Solo en el número grande de una tarjeta, nunca en una tabla ni en cifras que
se comparan entre sí:

- El componente es cliente y el HTML **ya trae el valor final** formateado con
  `lib/format.ts`; el conteo arranca en 0 al montar y termina en ese valor.
- 600 ms, `requestAnimationFrame`, y con `prefers-reduced-motion` se muestra
  el valor final directo.
- Si el número viene de una consulta que todavía no terminó, primero está el
  esqueleto y después el conteo: nunca un número inventado mientras carga.

## Dónde entra en la migración

- **Fase 1 (vasijas):** el nivel sube desde el fondo.
- **Fase 2 (componentes compartidos):** `components/Barras.tsx` y
  `components/svi/graficos.tsx` reciben las clases, en el mismo PR en que
  pasan a tokens.
- **Fluidez (§7 de flujo.md):** el resto del movimiento de la interfaz.

## Cómo se comprueba

1. Abrí la pantalla y sacá una captura a los ~150 ms y otra al segundo: en la
   primera las barras están a mitad de camino, en la segunda en su valor final.
2. Compará el valor final con el dato: el número que muestra la barra tiene
   que ser el mismo que sale en la ficha o en la consulta.
3. Emulá "reducir movimiento" y volvé a abrir: el gráfico aparece directo en
   su valor, sin animación.
4. Probá en nocturno y en celular (390 px): el movimiento no corta el texto ni
   mueve la página.
5. Mirá la vista previa de impresión: sin animación.
6. Cambiá un filtro y volvé a abrir: se anima una vez, no en bucle.

## Lo que no se hace

- Animar la misma pantalla cada vez que se refresca.
- Poner la animación en `width` o `height` y mover el resto de la página.
- Dejar el gráfico vacío hasta que corre el JavaScript.
- Animar para tapar una consulta lenta: medí y arreglá la consulta.
- Sumar una librería de animación.
