# Carteles sobre tarjetas con imagen

Pedido de Javier (24/12/2026): cartelitos como «Destacado», «En promoción», «Últimas cajas» y «Sin stock» en el portal y donde haya imágenes, activados con lógica. Se suma a `migracion-svi` → `tienda-carrito-y-productos.md` y respeta `mapa-vasijas-prototipo.md`.

## Regla general

- **Uno arriba**, sobre la imagen a la izquierda: motivo **comercial**.
- **Uno abajo**, debajo del precio y antes del botón: **stock**.
- Sin motivo, no hay cartel. Si todas las tarjetas tienen uno, ninguno destaca.
- Salen de un dato real. «Últimas cajas» sin que queden pocas es presión engañosa.
- La regla vive en la base y la pantalla solo dibuja: tienda, ficha, carrito y pedido muestran lo mismo.
- Pieza lista: `assets/cartel.tsx.txt` → `components/svi/cartel.tsx`. Sumala primero a `/guia-estilos`.

## Cartel de arriba

Se evalúa en este orden y gana el primero:

| Orden | Condición | Texto |
| --- | --- | --- |
| 1 | una campaña vigente alcanza a ese cliente y producto: descuento | «10 % off» |
| 1 | …o N + M | «11 + 1» |
| 1 | más de una campaña | «En promoción» |
| 2 | el producto tiene un texto cargado a mano | ese texto: «Destacado», «Nuevo»… |
| 3 | nada | sin cartel |

La campaña va primero porque vence y le conviene al cliente; el texto manual vuelve solo cuando la promoción termina.

**Vigente** quiere decir: `activa`, hoy entre `desde` y `hasta` (hora de Argentina), `audiencia = 'clientes_red'`, alcanza a su distribuidor (`todos_distribuidores` o `campana_distribuidores`) y al producto (`todos_productos` o `campana_productos`). Una campaña para distribuidores **no** se muestra al cliente.

La ficha explica lo que el cartel resume: beneficio, mínimo de unidades y vencimiento. Hoy la promoción al cliente **la aplica su distribuidor**; el precio de la tienda no baja solo. Por eso no taches el precio ni muestres uno rebajado, y decí «Se aplica cuando tu distribuidor confirma el pedido».

## Cartel de abajo

### De qué depósito sale

Decisión de Javier (24/12/2026): **cada uno tiene su propio depósito** (grande el distribuidor, chico la vinoteca) y **el cliente de un distribuidor ve el stock de ese distribuidor**, para poder pedir y no quedarse sin mercadería.

| Quién mira | El cartel sale del stock de… |
| --- | --- |
| Cliente (vinoteca, restaurante) | **su distribuidor** (`movimientos_stock`, firme + consignación) |
| Distribuidor o revendedor directo | la bodega (`stock_red()`) |
| Internos | el depósito que estén viendo |

Siempre es el stock de **quien le vende**. El depósito propio responde otra pregunta, «¿me estoy quedando sin?», y no usa este cartel: ver «Reposición».

### Regla

`cajas = parte entera de (disponible / botellas por caja)`, porque la tienda vende por caja cerrada.

| Situación | Cartel | Tono |
| --- | --- | --- |
| no llega a una caja | **Sin stock** | neutro con punto |
| hay al menos una caja y `disponible < stock mínimo` | **Últimas cajas** | alerta con punto |
| `disponible ≥ stock mínimo` | ninguno | — |
| sin mínimo cargado | solo puede salir «Sin stock» | — |
| no se pudo leer el stock | ninguno; nunca «Sin stock» por un error | — |

- `disponible` = stock menos lo comprometido en pedidos confirmados y no entregados. Para la bodega ya lo hace `stock_red()`; para el distribuidor hay que definirlo en la base.
- El mínimo es **del depósito que vende**: 60 botellas pueden ser pocas para un distribuidor y muchas para una vinoteca.
- «Sin stock» es gris y no rojo: no es un error del cliente.
- No muestres la cantidad en el cartel.

### «Sin stock» se puede pedir igual

Decisión de Javier (24/12/2026): **sí**. «Agregar» queda activo, nunca gris ni bloqueado. Reemplaza el «no se pueden sumar» de `tienda-carrito-y-productos.md`. En el carrito y en «Revisá y confirmá», el renglón avisa: «Sin stock por ahora. Podés pedirlo igual: tu distribuidor te confirma cuándo lo tiene». No prometas fecha.

## Reposición: el depósito propio

Aviso interno para no quedar sin stock; no lo ven otros.

- **Distribuidor**: su stock ya existe. En «Mi stock» y al armar un pedido: «Te quedan pocas» cuando está por debajo de su mínimo, con acceso a pedir a la bodega.
- **Vinoteca**: hoy **no tiene depósito** en el sistema. Las entregas dirían qué entra, pero falta definir cómo baja (ventas propias o conteo). Es una función nueva, en otro PR y con aprobación.

## Qué existe y qué falta

| Necesita | Hoy | Falta |
| --- | --- | --- |
| Campañas para clientes | `promos_cliente()` | Trae también las que no empezaron y los productos **como texto**. Falta relacionarlas por `producto_id` |
| Texto a mano | no existe | columna en `productos` (p. ej. `cartel_tienda`, hasta 18 caracteres) y su campo en «Modificar producto» |
| Stock del distribuidor | `movimientos_stock`, `v_stock` | lectura segura para su cliente: solo la situación por producto, nunca cantidades, costos ni la modalidad |
| Stock mínimo | solo en `insumos` | mínimo por **distribuidor y producto**, con un valor general en el producto |
| Depósito de la vinoteca | no existe | ver «Reposición» |

**Contradicción a corregir:** `/cliente/stock` muestra hoy el stock de los depósitos de la **bodega** (`stock_red()`), no el del distribuidor. Al hacer los carteles hay que cambiarla; si no, la tienda y esa pantalla dirían cosas distintas.

El stock del distribuidor es tan bueno como lo que él carga: si no registra ventas, el cartel miente. Antes de activarlo, revisá con Javier qué distribuidores lo tienen al día.

Todo eso es base de datos: se propone completo y se espera la **aprobación escrita** de Javier antes de crear la migración. Las decisiones de arriba definen la regla; no aprueban todavía tablas ni permisos.

## Forma recomendada

Una función de lectura para el portal, `security definer` y limitada a `mi_cliente()`, que devuelva por producto `cartel` (texto o nulo) y `situacion_stock` (`disponible`, `ultimas`, `sin_stock` o nulo). El texto manual y el mínimo general se cargan en `form-producto.tsx`; el mínimo de cada distribuidor, en su stock:

- **Cartel de la tienda**: texto corto con sugerencias (Destacado, Nuevo, Edición limitada). Ayuda: «Si hay una promoción vigente, se muestra la promoción».
- **Stock mínimo (botellas)**: ayuda «Valor general. Cada distribuidor puede tener el suyo».
- Vista previa de la tarjeta al lado, con los dos carteles.

## Dibujo

- Arriba: `CartelArriba`, dorado, **fondo opaco**, a 12 px del borde. Hoy ese lugar lo ocupa «750 ml»: pasalo al renglón de la caja («caja x 6 · 750 ml»). Al final de la marca se corta.
- Textos de hasta unos 10 caracteres: a cuatro columnas, uno largo tapa el pico de la botella.
- Abajo: `CartelStock`. Reservá siempre su alto (22 px) para que los botones queden alineados.
- El cartel es texto real, no parte de la imagen, y se repite en la ficha del producto.
- Los carteles no son botones. Para filtrar por promociones, usá un chip.

## Otras tarjetas con imagen

Mismo lugar y mismas piezas; cambia el motivo.

| Dónde | Arriba | Abajo |
| --- | --- | --- |
| Tarjeta o ficha de **vasija** | estado si no está operativa: «En limpieza», «En reparación», «Fuera de servicio» | «Vacía», «Vacía sin lavar» |
| Material descargable | «Nuevo» | — |
| Productos (interno) | igual que la tienda, más «Inactivo» | igual, por depósito |

En vasijas el tono de arriba sale de `tonoEstado()`, no del dorado: no es comercial. **El mapa no lleva carteles encima**: sus fichas de 96 px ya muestran código, porcentaje y lote, y Javier pidió conservar esa forma. Ahí el estado va en el renglón del lote, como hoy.

## Casos que hay que probar

1. Sin campaña ni texto → sin cartel arriba.
2. Con texto → aparece. Con texto y campaña → gana la campaña. Vence la campaña → vuelve el texto.
3. Campaña que empieza mañana, terminó ayer o está inactiva → no aparece.
4. Campaña de otro distribuidor, de otro producto o para distribuidores → no aparece.
5. Dos campañas a la vez → «En promoción».
6. Caja de 6: disponible 5 → «Sin stock»; 6 con mínimo 30 → «Últimas cajas»; 30 con mínimo 30 → nada.
7. Mínimo vacío y 6 botellas → nada.
8. Todo el stock comprometido → «Sin stock», y «Agregar» sigue funcionando.
9. Falla la lectura → la tienda funciona igual, sin cartel.
10. Dos clientes de distintos distribuidores ven cada uno el stock del suyo.
11. La bodega tiene stock y el distribuidor no → el cliente ve «Sin stock».
12. Pedido con un producto «Sin stock» → se confirma y llega como cualquier otro.
