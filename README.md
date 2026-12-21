# Sistema Vitivinícola Integral — Descomunal

Aplicación web para gestionar la red de distribuidores oficiales: listas de precios, pedidos en firme y en consignación, stock de cada distribuidor, cuenta corriente (cuánto te debe cada uno y qué está vencido), ventas a sus clientes (sell-out), clientes, referidos, campañas, precios de la competencia, conteos físicos y devoluciones. Incluye **estadísticas**: rentabilidad y ROI por producto y por distribuidor (con costos por componente y gastos comerciales), sell-out, movimiento y rotación de stock (productos inmovilizados o lentos) y comparación de precios.

Tiene tres tipos de usuario:

| Rol | Qué hace |
|---|---|
| **Administrador** | Todo, incluida la gestión de usuarios |
| **Vendedor** | Todo menos usuarios (tu equipo de ventas) |
| **Distribuidor** | Portal propio: ve **solo lo suyo**: su stock, su cuenta, su lista de precios y las campañas vigentes. Puede registrar ventas, hacer pedidos, informar pagos, cargar clientes, conteos, devoluciones y precios de la competencia, y actualizar referidos |

La seguridad está en la base de datos (Row Level Security de Postgres): aunque alguien manipule la app, un distribuidor no puede leer datos de otro ni tocar precios, stock o saldos.

**Stack:** Next.js 15 (App Router, Server Actions) + Supabase (Postgres + Auth) + Tailwind. Se despliega en Vercel.

---

## Cómo funciona el negocio en la app

**Stock = libro de movimientos.** Nunca se “escribe” un stock: se calcula sumando movimientos.

**La deuda nace con la factura.** Lo entregado o vendido en consignación y todavía sin facturar se ve en *Finanzas → A facturar*; no es deuda, ni venta en el tablero, ni cobro en el cashflow hasta que se factura.

| Evento | Stock del distribuidor | Cuenta corriente |
|---|---|---|
| Entregás un pedido **en firme** | + unidades (firme) | nada: queda **a facturar** (o “Entregar y facturar” en un paso) |
| **Facturás** un pedido en firme (antes o después de entregarlo) | — | + factura con su número, vence según su plazo de pago |
| Entregás un pedido **en consignación** | + unidades (consignación) | nada (la mercadería sigue siendo tuya) |
| El distribuidor registra una **venta a un cliente** de mercadería en firme | − unidades | nada (ya estaba facturada) |
| …de mercadería **en consignación** | − unidades | nada: queda **a facturar** a precio de su lista |
| **Facturás** la consignación vendida (todo lo vendido hasta una fecha) | — | + factura |
| **Conteo físico** aprobado | ajusta la diferencia | faltante de consignación → se le cobra |
| **Devolución** aprobada | − unidades | si era en firme → nota de crédito |
| **Factura / nota de crédito** cargada a mano | — | + factura / − nota de crédito |
| **Pago** confirmado (transferencia, depósito, cheque, eCheq, efectivo) | — | − importe |

- **Vencido:** los pagos cancelan primero lo que vence antes; lo que queda impago con vencimiento pasado es deuda vencida. Cada factura muestra cuánto se pagó, cuánto queda y su estado (pendiente, pago parcial, vencida, pagada).
- **Pagos:** se registra el tipo (transferencia, depósito, cheque, eCheq, efectivo), el número, el banco, la fecha y el vencimiento. En cheques y eCheqs el número y el vencimiento son obligatorios.
- **Campañas:** se aplican solas en cada pedido (el mejor % vigente y la mejor bonificación “compra N lleva M”). Pueden acumularse un % y una bonificación.
- **Precios:** salen siempre de la lista asignada al distribuidor; un distribuidor no puede cambiarlos. El equipo interno sí puede poner precio manual en un pedido.
- **Referidos:** derivás un comercio a un distribuidor; cuando lo marca “Convertido” se crea automáticamente como su cliente. Si no lo gestiona en 7 días, aparece una alerta.
- **Costos (confidenciales):** se cargan por componente; cada cambio queda fechado y las ventas usan el costo vigente a su fecha. Los distribuidores nunca ven costos ni márgenes.
- **ROI por distribuidor** = (facturación − costo de mercadería, incluidas bonificadas − gastos comerciales asignados) ÷ (costo + gastos). También muestra tu capital inmovilizado en consignación.
- **Rotación:** *inmovilizado* (con stock y sin ventas en 90 días), *lento* (stock para más de 120 días), *riesgo de quiebre* (menos de 15 días).
- **Precios:** tu lista vs. lo que realmente cobran los distribuidores (markup real y desvío contra el sugerido) vs. el promedio de la competencia. Los distribuidores pueden dar de alta productos de la competencia y cargar precios.
- **Alertas automáticas:** deuda vencida, límite de crédito excedido, pagos por confirmar, stock bajo (cobertura en días según la venta de los últimos 30), pedidos solicitados, referidos sin gestión, conteos y devoluciones por aprobar, distribuidores sin conteo en 30 días, campañas por vencer.

### Proveedores, depósitos, insumos y producción (solo equipo interno)
- **Proveedores** (fasoneros, vidrio, imprenta…): cuenta corriente de lo que les debemos (facturas y notas de crédito con vencimiento, pagos por transferencia, depósito, cheque/eCheq o efectivo con número y vencimiento, estado de cada factura) y el stock nuestro que tienen.
- **Depósitos:** propios, más uno por cada proveedor (se crea solo). Guardan productos terminados e insumos. Movimientos: ingreso, ajuste, traslado, producción y entrega de pedidos (al entregar un pedido se puede elegir de qué depósito sale).
- **Insumos:** vino, botellas, etiquetas, tapones, tapas, cápsulas, cajas… con marca, unidad (u, L, kg), stock mínimo y **costo con historial**.
- **Recetas:** cuánto insumo lleva cada unidad de producto y su **costo**. Con un botón se pasa al costo del producto (Costos y gastos) y alimenta margen y ROI.
- **Producción / fasón:** propone los insumos según la receta, se corrigen (mermas, roturas), y al registrar descuenta insumos y suma producto terminado en ese depósito, con su costo de insumos.

### Pagos, pendientes y cheques (solo equipo interno)
- **Pendientes de pago**: lo que hay que pagar sin factura (sueldos, impuestos, alquiler, préstamos…) con su vencimiento. Se cargan sueltos o en serie (mensual × 12, 3 cuotas…); cada vencimiento se edita o anula.
- **Pagos emitidos**: cada pago que hacemos (transferencia, depósito, efectivo, cheque o eCheq propio, o endoso de cheques de terceros), a un proveedor o a cualquier otro. Después se aplica, en una o varias partes, a facturas de proveedores, a cuenta de un proveedor, a pendientes o a gastos sin factura. Lo no aplicado queda a la vista.
- **Cheques**: cartera de cheques de terceros (entran solos al confirmar un pago de un distribuidor con cheque) para depositar o endosar, y cheques propios emitidos hasta que se debitan.

### Cashflow (solo equipo interno)
Proyección de caja a 3, 6 o 12 meses, por semana o por mes. Parte del saldo de cajas y bancos, que se actualiza a mano.
- **Entra:** facturas de distribuidores en su vencimiento (lo vencido según un supuesto de cobro ajustable), cheques de terceros en cartera y otros ingresos previstos.
- **Sale:** facturas de proveedores, pendientes de pago y cheques propios a debitar.

Avisa si el saldo queda negativo, muestra el punto más bajo y el detalle de cada período. No incluye oportunidades del CRM.

### Comisiones de vendedores
Cada vendedor tiene un % de comisión (con fecha de vigencia) sobre lo **cobrado** de las facturas de los distribuidores que tiene asignados (precios netos de impuestos).
- Se puede ver en cualquier momento lo devengado, lo que falta cobrar, lo liquidado, lo pagado y lo que queda por liquidar.
- **Liquidar** (admin) toma todo lo devengado y no liquidado y lo carga como **factura a pagar** del vendedor, que existe como proveedor (si no hay uno con su nombre, se crea). Se paga desde Pagos como cualquier factura de proveedor y entra en el cashflow.
- Una liquidación sin pagos se puede anular; las comisiones vuelven a quedar a liquidar.
- El administrador ve a todos; cada vendedor ve solo lo suyo.

### Revendedores directos (vinotecas, restaurantes)
Un comercio que le compra a la bodega sin distribuidor en el medio se carga en **Configuración → Distribuidores** con tipo **Revendedor directo**. Tiene lista de precios, plazo, límite de crédito, pedidos, facturas, cuenta corriente y comisión del vendedor, igual que un distribuidor. Diferencias:
- Compra solo en firme; no se le entrega en consignación y no registra ventas a clientes.
- Lo que compra es destino final: **no suma al stock de la red** (Stock en la red, rotación, alertas de stock).
- Su portal es reducido: inicio, hacer pedido, mis pedidos, cuenta corriente, lista de precios y promociones.
- En el Tablero y en Estadísticas → Ventas y rentabilidad se filtra por canal: distribuidores, revendedores directos o todos.

### Portal de clientes de la red (vinotecas de cada distribuidor)
Un cliente de un distribuidor (Mis clientes) puede tener su propio usuario con rol **Cliente**. Entra a `/cliente` y ve:
- **Catálogo y precios**: el precio *sugerido mayorista* y el *sugerido al público* de la lista de su distribuidor (por unidad y por caja). Nunca ve el precio de compra del distribuidor, costos ni datos de otros.
- **Promociones**: las campañas creadas *para clientes de la red* (Campañas → Para). Son informativas: el beneficio lo da el distribuidor al venderle y no descuentan en los pedidos a la bodega.
- **Mis compras**: lo que le vendió su distribuidor (las ventas que el distribuidor registra con ese cliente).
- Los datos de contacto de su distribuidor.

**Pedidos de clientes** (Hacer pedido / Mis pedidos en el portal):
1. El cliente arma el pedido con el catálogo (importe estimado con el sugerido mayorista) y lo envía.
2. La bodega lo ve en **Ventas → Pedidos de clientes** (y en los avisos del Panel): puede cambiar cantidades, agregar o quitar productos, y lo **deriva** al distribuidor o lo **rechaza** con motivo.
3. El distribuidor lo ve en **Mi negocio → Pedidos de clientes**, lo **confirma** con su precio final (vacío = el sugerido) o lo rechaza. A las 48 h sin confirmar, el aviso pasa a prioridad alta.
4. Al marcarlo **entregado** se registra sola la venta del distribuidor a ese cliente: descuenta primero su stock en firme y el resto de consignación (que queda a facturar como cualquier venta de consignación). Aparece en el sell-out y en Mis compras del cliente.

El cliente puede cancelar mientras la bodega no lo derivó.

**Apoyo comercial** (clientes, distribuidores y revendedores directos): piden degustaciones, material POP, capacitación, fichas técnicas o muestras. La bodega las atiende en **Ventas → Apoyo comercial** (responsable, respuesta que ve quien la pidió, notas internas) y puede registrar lo que costó como **gasto comercial** del distribuidor, que entra en su ROI.

**Material descargable** (**Ventas → Material descargable**): fichas, fotos, logos y presentaciones, generales o por producto, como archivo (hasta 50 MB, en Storage privado con enlaces temporales) o como link. Cada uno se publica para todo el portal o solo para distribuidores.

**Avisos por email** (admin: **Configuración → Avisos por email**): la app avisa sola a quien tiene que actuar (pedido de cliente nuevo, derivado, confirmado, entregado o rechazado; recordatorio a las 48 h sin confirmar; pedidos y pagos de distribuidores; solicitudes de apoyo y de acceso). Se envían con Resend: se carga la API key y el remitente en esa pantalla, se prueba con "Enviarme un email de prueba" y se activan. Cada usuario puede darse de baja en **Mi usuario**.

Alta: el distribuidor lo pide desde **Mis clientes → Dar acceso al portal a un cliente** y el administrador lo aprueba en **Usuarios** (crea el usuario con contraseña inicial). El admin también puede crearlo directo en Usuarios con rol Cliente.

### Tablero de control (solo equipo interno)
Venta mensual y anual (contra el año anterior), venta por distribuidor y por cliente (sell-out), en valor o en unidades; deuda de distribuidores y deuda con proveedores por antigüedad (a vencer, vencido 1-30, 31-60, 61-90 y más de 90 días).

### CRM (solo equipo interno)
- **Cuentas:** prospectos de distribuidor, clientes directos (hoteles, restaurantes, empresas, exportación…), clientes de la red (se traen de los clientes de un distribuidor) y distribuidores. Cada una con su responsable y sus **contactos**.
- **Oportunidades** en un tablero por etapas: Nuevo → Contactado → Degustación / muestra → Propuesta enviada → Negociación → Ganada / Perdida (con motivo). Monto, probabilidad, pronóstico ponderado y fecha de cierre estimada. Las etapas se configuran (admin).
- **Actividades y tareas:** llamadas, visitas, degustaciones, muestras, propuestas… y tareas con fecha (vencidas, de hoy, próximas). Las oportunidades sin próximo paso se marcan.

---

## Puesta en marcha (≈ 20 minutos)

### 1. Supabase
1. Creá un proyecto en [supabase.com](https://supabase.com) (región São Paulo).
2. **SQL Editor → New query** → pegá todo `supabase/migrations/0001_esquema.sql` → **Run**. Después, en otra query, `supabase/migrations/0002_estadisticas.sql` → **Run**, y así con cada archivo de `migrations/` (siempre en orden).
3. (Opcional) Para probar con datos de ejemplo, ejecutá también `supabase/seed_demo.sql`. Son productos, precios y distribuidores **ficticios**: borralos antes de cargar los reales.
4. **Authentication → Sign In / Providers → Email**: desactivá **“Allow new users to sign up”** (los usuarios los creás vos desde la app).
5. **Authentication → Users → Add user**: creá tu usuario con email y contraseña (marcá *Auto Confirm*).
6. Hacete administrador. En el SQL Editor:
   ```sql
   update perfiles set rol = 'admin', nombre = 'Javier Cremaschi' where email = 'TU_EMAIL';
   ```
7. **Project Settings → API**: copiá `Project URL`, la `anon public key` y la `service_role key`.

### 2. Local
```bash
cp .env.example .env.local   # completá las 3 claves y la URL
npm install
npm run dev                  # http://localhost:3000
```

### 3. Vercel
1. Subí el proyecto a un repo de GitHub.
2. En Vercel: **Add New → Project** → importá el repo.
3. En **Environment Variables** cargá las mismas variables de `.env.local` (`NEXT_PUBLIC_SITE_URL` = la URL de Vercel).
4. Deploy. Cada `git push` vuelve a desplegar.

> ⚠️ La `SUPABASE_SERVICE_ROLE_KEY` da acceso total a la base. Solo va en variables de entorno del servidor; nunca en el código ni con prefijo `NEXT_PUBLIC_`.

---

## Carga inicial recomendada
1. **Productos** (SKU, marca, unidades por caja) y su **costo** en *Costos y gastos* (por componente o un renglón “Costo total”).
2. **Listas de precios** → una “base” y las que necesites por zona/canal. Marcá cuál es la base.
3. **Distribuidores** con su lista, plazo de pago y límite de crédito.
4. **Proveedores, depósitos e insumos:** alta de proveedores, depósitos propios e insumos con su costo; recetas de cada producto; stock actual en cada depósito con *Depósitos → Ajuste* (motivo “Carga inicial”) y deuda con cada proveedor (sus facturas pendientes).
5. **Stock actual de cada distribuidor:** *Stock en la red → Ajuste manual* (motivo “Carga inicial”), separando firme y consignación.
6. **Deuda actual:** *Cuenta corriente → distribuidor → Cargar factura* con su número y vencimiento, una por cada factura pendiente (o un *Ajuste → Débito “Saldo inicial”* si no necesitás el detalle).
7. **Usuarios** del portal: *Usuarios → Crear usuario* (rol Distribuidor + su empresa). Le pasás email y contraseña inicial.

---

## Estructura

```
supabase/
  migrations/0001_esquema.sql   ← tablas, lógica (triggers/funciones), vistas y seguridad
  migrations/0002_estadisticas.sql ← costos, gastos, ROI, rotación, precios de mercado
  migrations/0003_cuenta_corriente.sql ← facturas/NC manuales, estado de facturas, pago por depósito
  migrations/0004_proveedores_insumos.sql ← proveedores y su cuenta, depósitos, insumos, recetas con costo, producción
  migrations/0005_crm.sql      ← CRM: cuentas, contactos, oportunidades por etapa, actividades y tareas
  migrations/0006_tablero.sql  ← antigüedad de deuda para el tablero de control
  migrations/0007_pagos_pendientes.sql ← pendientes de pago, aplicación de pagos y cartera de cheques
  migrations/0008_cashflow.sql ← cajas y bancos, ingresos previstos y proyección de caja
  migrations/0009_facturacion.sql ← la deuda nace con la factura: facturar pedidos y consignación vendida
  seed_demo.sql                 ← datos de ejemplo (opcional)
  test/                         ← pruebas de flujo y permisos sobre Postgres local
app/
  login/                        ← ingreso
  (app)/acciones.ts             ← todas las acciones (server actions)
  (app)/page.tsx                ← panel (interno) / inicio (portal)
  (app)/distribuidores, stock, pedidos, ventas, cuenta-corriente, clientes,
        proveedores, depositos, insumos, produccion, crm, referidos, conteos, campanas, listas, productos, costos, estadisticas, competencia, usuarios, cuenta
components/                     ← UI compartida (tablas, tarjetas, editor de renglones, exportar CSV)
lib/                            ← cliente Supabase, sesión/roles, formatos
```

## Probar la base de datos localmente
Con Postgres 15+ instalado:
```bash
bash supabase/test/correr_pruebas.sh
```
Crea una base temporal, carga el esquema y los datos de ejemplo, y simula 28 escenarios (permisos de distribuidor, ventas con consignación, stock insuficiente, precios adulterados, pagos, conteos, referidos, anulaciones).

## Próximos pasos sugeridos
- Facturación electrónica AFIP/ARCA al entregar pedidos (hoy se carga el número de factura a mano).
- Envío automático por email de lista de precios, resumen de cuenta y recordatorio de vencimientos.
- Importación masiva desde Excel (clientes, stock inicial, ventas).
- Evolución de la deuda en el tiempo y días promedio de cobro por distribuidor.
- Prorrateo de los gastos generales de la red entre distribuidores en el ROI.
- Comisiones a distribuidores por referidos convertidos.
- Multi-moneda (USD) para exportación.
