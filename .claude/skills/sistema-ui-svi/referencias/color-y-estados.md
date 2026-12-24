# Color y estados

Único lugar de colores: `app/tema.css`, claro y `.dark`. Medir usos fuera de tokens: `migracion-svi/scripts/auditar-ui.mjs`.

## Para qué se usa cada color

| Token | Uso | No usar para |
| --- | --- | --- |
| `background`, `card`, `muted` | página, tarjeta, franja suave | — |
| `foreground`, `muted-foreground` | texto, texto secundario | bajarle la opacidad: `/80` queda en 3,8:1 |
| `primary` / `primary-texto` | fondo de la acción principal / enlace y texto de marca | estados |
| `gold` | destaque comercial, elegido en la barra lateral | alertas |
| `success` / `warning` / `destructive` / `info` | estado | decorar |
| `warning-foreground` | **texto** de alerta | — (`warning` como texto da 2,7:1) |
| `wine-*` | color del vino, con su nombre al lado | estados |
| `sidebar*` | barra lateral y portada de la tienda | tarjetas |

Tipografía: títulos y cifras grandes en `font-display` (Cormorant); todo lo demás en `font-svi` (DM Sans).

## Un estado, un tono

Se resuelve con `tonoEstado(estado)` de `components/svi/tonos.ts`. Se nombra con `et(estado)`.

| Tono | Significa | Estados |
| --- | --- | --- |
| `ok` verde | terminó bien | entregado, aprobado, pagado, cobrado, acreditado, hecha, cerrado, apto, listo, operativa |
| `alerta` ámbar | espera que alguien actúe | solicitado, pendiente, enviado, nuevo, informado, recibida, por vencer, en limpieza |
| `info` azul | en marcha, sin problema | confirmado, en curso, en negociación, en evaluación, seguir |
| `peligro` rojo | salió mal o se pasó | vencido, rechazado, perdido, descartar, fuera de servicio |
| `neutro` gris | sin acción pendiente | borrador, **anulado, cancelado, descartado**, inactivo, agotado |
| `vino` bordó | tipo, no estado | firme, derivado |
| `oro` | tipo o destaque, no estado | consignación, Destacado |

La tabla es el destino. Un estado que todavía no está en `tonoPorEstado` (`components/ui.tsx`) sale gris: agregalo ahí, no en la pantalla.

### Diferencias actuales

Siete pantallas tienen un mapa propio: `/pedidos`, `/pedidos-todos`, `/bodega/ordenes`, `/bodega/vasijas`, `/bodega/lotes`, `/bodega/vendimia/recepciones` y el asistente de lotes. Al migrarlas, pasá sus estados a la tabla común y borrá el mapa. Las etapas del lote (mosto, crianza…) no son estados buenos o malos: pueden conservar tonos propios si viven en `tonos.ts`.

Aprobado por Javier (24/12/2026) y aplicado en la 3.31.0, en `tonoPorEstado`:

- **Anulado / anulada**: gris. Ya no requiere nada. El motivo de la anulación puede seguir en rojo.
- **Pago parcial**: ámbar. Falta cobrar.
- **Firme** bordó y **consignación** dorado, como en Pedidos.

## Contraste

Objetivo: 4,5:1 en texto y 3:1 en controles y foco. Desde la 3.31.0 todos los pares que calcula el auditor cumplen, en claro y nocturno.

**Marca con dos valores.** De noche un solo bordó no sirve para el fondo de un botón y para un texto, así que `tema.css` tiene:

- `--primary` → `bg-primary`, `border-primary`, barras de gráficos.
- `--primary-texto` → `text-primary`. Tailwind lo resuelve solo; seguí escribiendo `text-primary`.
- En un SVG o `style`, el texto usa `oklch(var(--primary-texto))`.

No bajes la opacidad de un texto para que «pese menos»: rompe el contraste. Usá `muted-foreground`. Si cambiás un token, corré el auditor.

## Movimiento

Solo CSS, con las clases de `globals.css` (`svi-aparecer`, `svi-panel`, `svi-barra-*`). Una vez, corto, y nada con «reducir movimiento».
