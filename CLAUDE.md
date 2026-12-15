# CLAUDE.md — Red de Distribuidores (Descomunal Wines)

App para gestionar la red de distribuidores oficiales de Descomunal (marcas Traje Negro, Brizz, Trasamor, Las Piedras). Dueño: Javier Cremaschi. Idioma de la UI, el código de negocio y los mensajes: **español rioplatense**. Moneda ARS, formato es-AR.

## Stack
- Next.js 15 App Router, Server Components + Server Actions (`app/(app)/acciones.ts`). Sin API routes.
- Supabase: Postgres + Auth (email/contraseña). Cliente con sesión en `lib/supabase/server.ts`; `createAdminClient()` (service role) SOLO para crear usuarios.
- Tailwind; componentes propios en `components/ui.tsx` (server) y `components/client.tsx` (client).
- Deploy: Vercel desde GitHub.

## Reglas de negocio (la fuente de verdad es la base, no el front)
- **Toda la lógica crítica vive en Postgres** (`supabase/migrations/`): triggers y funciones. El front solo llama `insert`/`rpc`. No dupliques cálculos de stock/saldo en TypeScript.
- **Stock** = suma de `movimientos_stock` (con `modalidad` firme|consignacion). Nunca se escribe directo desde el front (RLS lo impide); solo vía funciones/triggers.
- **Cuenta corriente** = `cc_movimientos` (importe > 0 debe, < 0 haber). Solo funciones/triggers escriben, excepto `tipo='ajuste'` por internos.
- **La deuda nace con la factura** (0009). Entregar pedido: `entregar_pedido()` → +stock, sin factura (si se pasa número y es firme, también factura: "Entregar y facturar"). Facturar pedido en firme: `facturar_pedido()` (confirmado o entregado; una sola vez; número único por distribuidor; vence `fecha + dias_pago` salvo que se indique). Pedido facturado: no cambia ítems ni se anula (nota de crédito). Pendientes: `v_pedidos_a_facturar`.
- Venta del distribuidor a su cliente (`registrar_venta()`): solo −stock, NUNCA deuda. La consignación vendida queda en `v_consignacion_a_facturar` (precio de su lista congelado a la fecha de venta) hasta `facturar_consignacion(dist, hasta, …)`, que crea la factura y marca los ítems en `consignacion_facturada`. Los `consumo_consignacion` anteriores a 0009 quedan como estaban (son deuda y venta en la fecha de venta). Una venta con consignación facturada no se anula.
- Conteo aprobado (`aprobar_conteo()`): ajusta diferencias; faltante de consignación se cobra.
- Devolución aprobada: −stock; si era firme, nota de crédito.
- Pagos: el distribuidor los *informa*; impactan en la cuenta solo al pasar a `confirmado`. Medios: transferencia, depósito, cheque, eCheq, efectivo; `fecha_acreditacion` es el vencimiento del cheque (obligatorio junto con el número en cheque/eCheq, lo valida `antes_pago()`).
- Facturas/NC manuales: `registrar_comprobante()` (solo internos). Estado de cada débito (cancelado, pendiente, pagada|parcial|vencida|pendiente) en `v_facturas`, con la misma imputación FIFO por vencimiento que `v_saldos`.
- Campañas: se aplican en el trigger `antes_pedido_item` (mejor % + mejor bonificación). Un distribuidor nunca fija precio ni descuento.
- Vencido (FIFO): `max(0, débitos vencidos + todos los créditos)` en `v_saldos`.

- **Proveedores / depósitos / insumos** (0004, solo internos): stock propio = suma de `movimientos_deposito` (producto_id XOR insumo_id), escrito solo por `mover_deposito()` (ingreso|ajuste), `trasladar()`, `registrar_produccion()` (consume insumos, receta editable, suma producto), `anular_produccion()` y `entregar_pedido_desde()` (entrega descontando de un depósito). Todas llaman `verificar_stock_deposito()` (no queda negativo). Cada proveedor tiene su depósito (trigger). Cuenta corriente de proveedores: `cc_proveedores` (importe > 0 = les debemos), `pagos_proveedores` (no se editan), `registrar_comprobante_proveedor()`, vistas `v_saldos_proveedores`, `v_facturas_proveedores`.
- **Pagos y pendientes** (0007, solo internos): `pagos_proveedores` es el libro de TODOS los pagos que hacemos (proveedor opcional, si no `beneficiario`); se cargan con `registrar_pago_emitido()` (o insert directo). `pendientes_pago`: obligaciones sin factura con vencimiento, en serie con `crear_pendientes()` (cuotas/recurrencia). `aplicaciones_pago`: cada pago se aplica (parcial, a varios destinos) a una factura de proveedor, "a cuenta" de un proveedor, un pendiente o un gasto sin factura; se cargan con `aplicar_pago()` y se pueden borrar. Un pago CON proveedor ya está en su cuenta y solo se aplica a sus facturas; un pago SIN proveedor aplicado a un proveedor genera el movimiento en `cc_proveedores` (`aplicacion_id`, se borra en cascada). `v_facturas_proveedores` cancela primero lo aplicado a mano y el resto FIFO. Vistas `v_pagos_emitidos`, `v_pendientes_pago`, `v_aplicaciones_pago`, `v_cheques`.
- **Cheques** (0007): `cheques` tipo tercero (en_cartera → depositado → acreditado | rechazado; endosado al usarlo en un pago) o propio (emitido → debitado). Los de terceros entran solos al confirmar un pago de distribuidor con cheque/eCheq (`cheque_recibido()`); los propios al registrar un pago con cheque/eCheq. Estados con `cambiar_estado_cheque()`; endoso solo vía `registrar_pago_emitido(..., p_cheques)`.
- **Cashflow** (0008, solo internos): `cuentas_fondos` + `saldos_fondos` (saldo cargado a mano; vale el último por cuenta, `v_saldos_fondos`), `ingresos_previstos`. `cashflow_movimientos(hasta, pct_vencido, dias_vencido)` lista lo proyectado con signo (cobros de `v_facturas`, cheques de terceros en cartera/depositados, otros ingresos; facturas de proveedores, pendientes de pago, cheques propios emitidos; lo vencido a pagar va a hoy, lo vencido a cobrar según el supuesto). `cashflow_resumen(hasta, 'semana'|'mes', …)` lo agrupa; el front suma el saldo acumulado desde el disponible. No incluye oportunidades del CRM.
- **Costo de insumos**: `historial_costos_insumos` (fechado), leer con `costo_insumo_a_fecha()`. `v_costo_recetas`, `v_producciones` (costo de insumos a la fecha). `aplicar_costo_receta()` reemplaza los componentes `Receta · …` en `costo_componentes` (conserva el resto).
- **CRM** (0005, solo internos): `crm_cuentas` (tipo prospecto_distribuidor|cliente_directo|cliente_red|distribuidor|otro; puede vincular `cliente_id` / `distribuidor_id`, ver `crm_cuenta_desde()`), `crm_contactos` (un principal por cuenta, trigger), `crm_oportunidades` con `crm_etapas` configurables (tipo abierta|ganada|perdida + probabilidad; perder exige `motivo_perdida`; historial en `crm_historial_etapas`), `crm_actividades` (hechas o `pendiente` = tarea). Vistas `v_crm_oportunidades`, `v_crm_cuentas`, `v_crm_tareas`. Ganar una oportunidad solo la registra (no crea distribuidor ni pedido).
- **Costos** viven en `costo_componentes` → `historial_costos` (fechado). Leer siempre con `costo_a_fecha(producto, fecha)` (devuelve NULL a distribuidores). Nunca volver a poner costo en `productos` (los distribuidores leen esa tabla).
- **Estadísticas**: `v_facturacion` = lo facturado en la fecha de la factura (pedidos en firme facturados + consignación facturada + consumos anteriores a 0009 − devoluciones), funciones `est_facturacion`, `est_roi_distribuidores`, `est_sellout`, `est_movimientos`; vistas `v_rotacion`, `v_precios_mercado`, `v_costos`. Tablero de control (`/tablero`): `est_facturacion` por mes/distribuidor, `est_sellout` por cliente y `est_antiguedad_deuda('clientes'|'proveedores')` (0006: a vencer y vencido 1-30/31-60/61-90/+90 días). Agregar en SQL, no traer filas sueltas al front (límite de 1000 filas de Supabase).

## Seguridad
- Roles en `perfiles.rol`: pendiente | admin | vendedor | distribuidor. Helpers SQL: `es_interno()`, `es_admin()`, `mi_distribuidor()`, `puede_operar()`.
- RLS en todas las tablas. Distribuidor: solo filas con su `distribuidor_id`; triggers `forzar_distribuidor()` lo completan solos.
- Vistas con `security_invoker = on` (respetan RLS).
- `revoke execute` general + `grant` explícito de las funciones expuestas. Si agregás una función que el front llama por `rpc`, **agregala al grant del final de la migración**.

## Convenciones
- Cambios de esquema: **nueva migración** `supabase/migrations/000N_descripcion.sql`, nunca editar una ya aplicada en producción.
- Después de tocar SQL, correr `bash supabase/test/correr_pruebas.sh` y agregar el escenario nuevo a `supabase/test/pruebas.sql`.
- Las acciones terminan con `volver(ruta, { ok | error })` → muestra el aviso con `<Aviso sp={sp} />`.
- Las páginas sirven a ambos roles cuando tiene sentido (`interno` vs portal) en la misma ruta; las solo-internas usan `sesionInterna()`.
- Next 15: `params` y `searchParams` son Promises (`await`).
- Verificar con `npm run build` antes de dar algo por terminado.
- **Versión**: cada PR sube la versión *minor* de `package.json` (1.1.0, 1.2.0…; *patch* para arreglos). La app muestra versión, PR, commit y fecha de compilación (`lib/version.ts`, variables calculadas en `next.config.mjs` desde las `VERCEL_*`), y un distintivo "Prueba" en las Preview.

## Despliegue actual
- **Supabase**: proyecto `red-distribuidores` (ref `jbmwjvspzxjzftehoqrj`, región sa-east-1, org "jcremas pricing app"). Usa las claves nuevas: publicable `sb_publishable_...` y secreta `sb_secret_...` (no las legacy).
- **Vercel**: proyecto `red-distribuidores`, producción en https://red-distribuidores-seven.vercel.app (rama `main`). Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (contiene la publicable), `SUPABASE_SERVICE_ROLE_KEY` (contiene la secreta), `NEXT_PUBLIC_SITE_URL`.
- **Migraciones aplicadas en producción**: 0001 y 0002 (cargadas en partes; algunas funciones quedaron sin los comentarios, la lógica es igual) y 0003 a 0009 (aplicadas con el MCP de Supabase, verificadas objeto por objeto contra una base local). La 0003 se aplicó en dos pasos: primero `alter type medio_pago add value 'deposito'` (un valor nuevo de enum no puede usarse en la misma transacción) y después el resto. Lo nuevo va en `0010_...sql` en adelante.

## Flujo de trabajo
- `main` = producción. Cada cambio se hace en una rama nueva y se abre un Pull Request: Vercel genera una URL de prueba (Preview) por PR. Se mergea a `main` recién cuando Javier lo probó.
- Hay una sola base (producción): las migraciones nuevas deben ser aditivas y compatibles con la versión anterior de la app, y se aplican a Supabase recién cuando se mergea el PR. Antes de aplicar, correr las pruebas locales (`bash supabase/test/correr_pruebas.sh`).
- Antes de cualquier cambio destructivo en la base (borrar columnas/tablas, modificar datos), pedir confirmación a Javier.
