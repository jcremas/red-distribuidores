# Portal de clientes: vinotecas y revendedores

Especificación para desarrollar en Claude Code, siguiendo el flujo del CLAUDE.md: rama → PR → Preview → merge, con migraciones `0011+`.

## Objetivo
Que los clientes (vinotecas, restaurantes y revendedores) entren a un portal propio para:
1. ver precios y promociones,
2. hacer pedidos,
3. ver sus compras y su cuenta,
4. pedir apoyo comercial (degustaciones, material POP, capacitación, fichas técnicas).

Hay **dos tipos de cliente**, y conviene tratarlos distinto porque comercialmente son distintos.

---

## A. Revendedor directo (le compra a la bodega, sin distribuidor)

**Propuesta: modelarlo como un distribuidor de tipo "directo".** Comercialmente funciona igual: compra en firme, tiene lista de precios, plazo de pago, límite de crédito, facturas y cuenta corriente. Así se reutiliza todo lo que ya existe (pedidos, facturación, cuenta corriente, campañas, estadísticas, ROI) sin duplicar lógica.

- `distribuidores.tipo`: enum `('distribuidor','revendedor_directo')`, por defecto `'distribuidor'`. Es aditivo.
- Su usuario sigue siendo de rol `distribuidor`. El portal le muestra un **menú reducido**: inicio, lista de precios, promociones, hacer pedido, mis pedidos, mi cuenta corriente y apoyo comercial. No ve ventas a clientes, conteos ni referidos, salvo que se los quiera habilitar.
- Si tiene una cuenta en el CRM (`crm_cuentas.tipo = 'cliente_directo'`), se vincula por `crm_cuentas.distribuidor_id`.
- Panel, estadísticas y ROI: filtro "Distribuidores / Revendedores directos / Todos".

## B. Cliente de la red (le compra a un distribuidor)

Es la tabla `clientes` que ya existe (cada fila pertenece a un distribuidor).

### Acceso
- Nuevo valor en el enum `rol_usuario`: `'cliente'` (`alter type ... add value`, en su propio paso, igual que en la 0003).
- `perfiles.cliente_id uuid references clientes(id)` con el check: rol cliente ⇒ `cliente_id` no nulo.
- Nuevo helper `mi_cliente()`, security definer y estable, como `mi_distribuidor()`.
- Alta de usuarios: el admin los crea desde **Usuarios** (rol Cliente + elegir cliente). Además, el distribuidor puede **solicitar acceso** para un cliente suyo desde "Mis clientes". La solicitud queda pendiente y la aprueba Javier.

### Qué ve
| Sección | Contenido | Fuente |
|---|---|---|
| Inicio | Su distribuidor (nombre y contacto), últimos pedidos, promos vigentes | — |
| Catálogo y precios | Productos con **precio sugerido mayorista** de la lista de su distribuidor y sugerido al público | función `precios_cliente()` security definer que devuelve **solo** las columnas sugeridas |
| Promociones | Campañas con audiencia clientes | `campanas.audiencia` |
| Hacer pedido / Mis pedidos | Ver flujo abajo | `pedidos_cliente` |
| Mis compras | Historial de lo que le vendió su distribuidor | `ventas` / `venta_items` con `cliente_id = mi_cliente()` |
| Apoyo comercial | Solicitudes y material descargable | `solicitudes_apoyo`, `recursos` |

⚠️ **Crítico de seguridad:** un cliente **nunca** puede leer `lista_precio_items.precio_distribuidor`, que es el precio de compra de su distribuidor. No hay que darle `select` sobre `lista_precio_items`: los precios se leen solo por `precios_cliente()`. Tampoco puede ver costos, márgenes, otros clientes ni la cuenta corriente del distribuidor con la bodega. Hay que agregar a `pruebas.sql` los escenarios que lo verifiquen.

### Flujo de pedidos ("vos primero")
```
cliente envía ─▶ ENVIADO ─▶ bodega revisa ─▶ DERIVADO al distribuidor ─▶ distribuidor confirma ─▶ CONFIRMADO ─▶ ENTREGADO
                              │                                              │
                              └─▶ RECHAZADO (con motivo)                     └─▶ RECHAZADO (con motivo, ej. sin stock)
```
- Tablas `pedidos_cliente` (cliente_id, distribuidor_id, estado, fechas por estado, motivo, observaciones) y `pedidos_cliente_items` (producto, cantidad, precio de referencia).
- La **bodega** (interno) puede editar cantidades o sumar productos antes de derivar.
- El **distribuidor** ve los pedidos derivados en su portal, ajusta el precio final si corresponde y confirma o rechaza.
- **Al marcarlo entregado se genera solo la venta del distribuidor** con `registrar_venta()`: descuenta su stock y queda en el sell-out con el cliente correcto. Como toda venta a cliente, no genera deuda del distribuidor con la bodega; si sale de consignación, queda en `v_consignacion_a_facturar`, igual que hoy. Así los pedidos del portal mejoran la calidad de los datos de sell-out sin carga extra para el distribuidor.
- Alertas nuevas en `v_alertas`: pedido de cliente sin revisar por la bodega y pedido derivado sin confirmar por el distribuidor a las 48 h.

## C. Apoyo comercial (para todos: clientes de la red, revendedores directos y distribuidores)
- `solicitudes_apoyo`:
  - quién la pide (cliente o distribuidor);
  - tipo: `degustacion`, `material_pop`, `capacitacion`, `fichas_tecnicas`, `muestras`, `otro`;
  - descripción, fecha deseada;
  - estado: `nueva`, `en_curso`, `resuelta`, `rechazada`;
  - responsable y notas internas, que el cliente no ve.
- Al resolver una degustación se puede registrar como **gasto comercial** (`gastos_comerciales`) imputado al distribuidor, para que impacte en el ROI.
- `recursos`: material descargable (fichas técnicas, fotos de producto, logos, presentaciones), por producto o general. Archivos en un **bucket privado de Supabase Storage** con URLs firmadas. Visibles para cualquier usuario del portal.

## D. Promociones para clientes
- `campanas.audiencia`: enum `('distribuidores','clientes_red','revendedores_directos')`, por defecto `'distribuidores'`, así las campañas actuales no cambian.
- Revendedores directos: se aplican solas en sus pedidos, igual que a los distribuidores.
- Clientes de la red: ver la decisión abierta 3.

---

## Decisiones abiertas (definir con Javier antes de programar)
1. **Precio que ve la vinoteca.** Recomendado: el *sugerido mayorista* de la lista de su distribuidor. Alternativa: cada distribuidor carga su propio precio por cliente (más trabajo para él).
2. **Cuenta corriente vinoteca–distribuidor.** Hoy el sistema no registra lo que la vinoteca le debe a su distribuidor. Recomendado para la fase 1: mostrar solo el historial de compras. Agregar saldo y vencimientos (con cobros registrados por el distribuidor) recién si los distribuidores se comprometen a cargarlo.
3. **Quién paga las promos a clientes de la red.** Si la bodega ofrece "10% off" a una vinoteca, el descuento lo da el distribuidor al venderle. Recomendado: lo financia la bodega con una **nota de crédito al distribuidor** (vía `registrar_comprobante()`) por las unidades vendidas en promo, y queda en el ROI como costo de campaña.
4. **Relación con los clientes de cada distribuidor.** El portal pone a la bodega en contacto directo con los clientes del distribuidor. Conviene comunicarlo a la red como beneficio para ellos (más pedidos y apoyo de marca) y dejar claro que los pedidos siempre se derivan al distribuidor de cada zona.
5. **Revendedores directos como "distribuidor tipo directo".** Recomendado: sí, por lo explicado en A.

## Fases sugeridas (un PR por fase)
1. **Revendedores directos:** tipo, menú reducido, filtros en estadísticas. Es chico y da valor inmediato. *Hecha (0011, v1.11.0).*
2. **Rol cliente:** acceso, catálogo con `precios_cliente()`, mis compras, promos (solo informativas para la red). Incluye las pruebas de seguridad. *Hecha (0012, v1.12.0)*: la audiencia de campañas quedó en `distribuidores` | `clientes_red` (los revendedores directos reciben las de distribuidores); el cliente no tiene permiso sobre ninguna tabla, todo se lee con `portal_cliente()`, `precios_cliente()`, `promos_cliente()` y `compras_cliente()`; solicitudes de acceso en `solicitudes_acceso`.
3. **Pedidos de clientes:** flujo bodega → distribuidor → entrega con venta automática, y alertas. *Hecha (0013, v1.13.0)*: `pedidos_cliente` + `pedido_cliente_items` (solo lectura por RLS; todo cambio por funciones), el cliente puede cancelar mientras está enviado, la entrega descuenta primero firme y el resto de consignación.
4. **Apoyo comercial y recursos descargables.** *Hecha (0014, v1.14.0)*: `solicitudes_apoyo` (+ `solicitudes_apoyo_notas` solo internas), `registrar_gasto_apoyo()`, `recursos` con `visible_para` (todos | distribuidores) y bucket privado `recursos`.
5. **Opcionales:** notificaciones por email (pedido nuevo, derivado, confirmado; requiere configurar SMTP, por ejemplo Resend, en Supabase Auth), cuenta corriente vinoteca–distribuidor y promos financiadas por la bodega.

## Criterios de aceptación generales
- `npm run build` sin errores y `bash supabase/test/correr_pruebas.sh` con los escenarios nuevos:
  - un cliente no ve precios de compra, costos ni datos de otros clientes ni de otros distribuidores;
  - un cliente no puede cambiar el estado de un pedido ni crear pedidos para otro cliente;
  - un distribuidor solo ve los pedidos derivados a él;
  - la entrega de un pedido genera la venta y descuenta el stock una sola vez.
- Las funciones nuevas que no se exponen: `revoke execute` explícito (ver CLAUDE.md).
- Probado por Javier en la URL de Preview antes de mergear cada fase.
- Subir la versión *minor* en cada PR (convención del CLAUDE.md) y actualizar el CLAUDE.md con lo nuevo: rol `cliente`, `mi_cliente()`, tablas y flujo de pedidos de clientes.
