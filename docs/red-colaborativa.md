# Red colaborativa entre distribuidores (diseño, sin implementar)

Objetivo: que a los distribuidores les convenga usar la app porque les resuelve problemas reales entre ellos. Si a uno le falta un producto, lo consigue en la red. Si tiene un cliente que no puede atender, se lo pasa a otro y cobra por eso. La bodega ve todo y no pierde ventas.

Decisiones tomadas con Javier (17/12/2026):

- **Visibilidad**: rango de stock (1 a 12, 13 a 48, más de 48) y zona. Solo de los distribuidores que activaron "Compartir mi disponibilidad". Nadie ve cantidades exactas.
- **Stock**: solo en firme. La consignación es de la bodega y no se revende.
- **Aprobación**: la bodega no aprueba cada operación. La ve en un panel, recibe aviso y puede anularla.
- **Precio**: lo acuerdan libremente, con piso. El comprador nunca paga menos que su propio precio de compra a la bodega (su lista). Así no le conviene comprarle a otro más barato que a la bodega, no hay guerra de precios y no se expone el precio de compra del vendedor.
- Los revendedores directos no participan: compran para su comercio, no son parte de la red.

## Etapa 1: disponibilidad y compra entre distribuidores

1. **Compartir disponibilidad** (opt-in, en Mi negocio → Red colaborativa). Si no lo activa, nadie ve su stock y no puede recibir propuestas. Comprar sí puede siempre.
2. **Buscar en la red**: elige un producto y ve qué distribuidores lo tienen, con rango, zona y contacto.
3. **Proponer compra**: productos, cantidades y precio por unidad, más una nota.
4. **Negociación** (estado y quién responde):

   | Estado | Responde | Puede |
   | --- | --- | --- |
   | Propuesta | Vendedor | Aceptar (valida que tenga stock en firme), rechazar con motivo o contraofertar otro precio |
   | Contraoferta | Comprador | Aceptar, rechazar o volver a contraofertar |
   | Aceptada | Vendedor | Entregar (fecha y remito); cualquiera de los dos puede cancelar antes |
   | Entregada | — | El vendedor marca "cobrada" cuando le pagan |

5. **Entrega**: un solo paso mueve el stock. Sale del firme del vendedor y entra al firme del comprador, con el tipo nuevo `operacion_red`. No cuenta como venta a cliente final: no infla el sell-out ni la rotación.
6. **Plata**: es entre ellos. La app registra el importe acordado y si se cobró. No toca la cuenta corriente con la bodega.
7. **Bodega**: en Red → Operaciones entre distribuidores ve todas las operaciones con precios. Recibe aviso de cada entrega. Puede anular una operación; si ya se entregó, el stock vuelve y se valida que el comprador todavía lo tenga.
8. **Avisos por email**, sin incluir a quien hizo la acción:
   - propuesta nueva o nueva contraoferta, a quien tiene que responder;
   - aceptada, rechazada o cancelada, a la otra parte;
   - entregada, al comprador y a la bodega.

## Etapa 2: pasar clientes con retro-comisión

Caso: el distribuidor A tiene un comercio interesado fuera de su zona, o que no puede atender. Se lo pasa al distribuidor B, y cuando B le vende, A cobra un porcentaje.

1. A carga el lead en **Pasar un cliente**: comercio, contacto, qué busca y a qué distribuidor se lo pasa. También puede pedirle a la bodega que elija a quién según la zona.
2. B lo **acepta** o lo **rechaza** con motivo. Al aceptarlo, el comercio queda en Mis clientes de B, marcado "referido por A".
3. El **porcentaje y la vigencia los fija la bodega** para toda la red, para que no haya negociación caso por caso. Por ejemplo 3% durante 12 meses desde la aceptación.
4. Cada venta que B registra a ese cliente mientras dure la vigencia genera la **retro-comisión** de A: porcentaje × importe de la venta. Se calcula sola. Si B anula la venta, se anula la comisión.
5. **Liquidación** mensual: A ve "B me debe $X" y B ve "le debo a A $X". B la marca pagada y A confirma que la recibió. Opcionalmente la bodega puede hacer de cámara compensadora: nota de crédito a A y débito a B en sus cuentas corrientes. Esto queda a decidir.
6. La bodega ve el ranking de quién pasa más clientes. Sirve para premiar con campañas o con apoyo comercial.

## Pendiente de definir para la etapa 2

- Porcentaje y vigencia por defecto de la retro-comisión.
- Si la liquidación es solo entre ellos o pasa por la cuenta corriente de la bodega.
- Si el lead puede ir a la bodega para que ella elija el distribuidor.
