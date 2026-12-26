-- Volumen sintético: ~3 años de una red mediana. Solo en la base local "volumen".
set session_replication_role = replica;  -- sin triggers: es para medir lecturas, no reglas
\set lp '''f94fd9b1-2775-4538-83f6-668fb4b21396'''  -- lista de precios del seed_demo
insert into productos (sku, nombre, marca, unidades_por_caja, activo)
select 'VOL-'||g, 'Vino '||g, (array['Traje Negro','Brizz','Trasamor','Las Piedras'])[1+g%4], 6, true from generate_series(1,130) g;
insert into lista_precio_items (lista_id, producto_id, precio_distribuidor, precio_sugerido_mayorista, precio_sugerido_publico)
select :lp, id, 5000+random()*20000, 8000+random()*20000, 12000+random()*30000 from productos where sku like 'VOL-%' on conflict do nothing;
insert into distribuidores (razon_social, lista_precio_id, dias_pago, limite_credito, activo, vendedor_id)
select 'Distribuidor '||g, :lp, 30, 5000000, true, (select id from perfiles where rol='vendedor' limit 1) from generate_series(1,50) g;
create temp table d as select id, row_number() over () n from distribuidores where razon_social like 'Distribuidor %';
create temp table p as select id, row_number() over () n from productos where sku like 'VOL-%';
insert into clientes (distribuidor_id, razon_social, activo)
select (select id from d where n = 1 + g%50), 'Cliente '||g, true from generate_series(1,2000) g;
create temp table c as select id, distribuidor_id, row_number() over () n from clientes where razon_social like 'Cliente %';
-- 30.000 pedidos entregados y facturados, 5 renglones
insert into pedidos (numero, distribuidor_id, fecha, modalidad, estado, nro_factura, fecha_entrega, vencimiento) overriding system value
select 100000+g, (select id from d where n = 1 + g%50), current_date - (g % 1095), case when g%4=0 then 'consignacion' else 'firme' end::modalidad_stock, 'entregado', 'A-'||g, current_date - (g % 1095), current_date - (g % 1095) + 30
from generate_series(1,30000) g;
create temp table pe as select id, distribuidor_id, fecha, modalidad, row_number() over () n from pedidos where numero > 100000;
insert into pedido_items (pedido_id, producto_id, cantidad, precio_lista)
select pe.id, (select id from p where n = 1 + (pe.n*7+k*13)%130), 12, 10000 from pe, generate_series(1,5) k;
insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, pedido_id)
select pe.distribuidor_id, i.producto_id, pe.modalidad, i.cantidad, 'entrega', pe.fecha, pe.id from pe join pedido_items i on i.pedido_id = pe.id;
insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, pedido_id)
select distribuidor_id, fecha, 'factura', 600000, fecha + 30, 'A-'||n, id from pe where modalidad = 'firme';
-- 100.000 ventas a clientes, 3 renglones
insert into ventas (distribuidor_id, cliente_id, fecha, comprobante, anulada)
select c.distribuidor_id, c.id, current_date - (g % 1095), 'X-'||g, false from generate_series(1,100000) g join c on c.n = 1 + g%2000;
create temp table ve as select id, distribuidor_id, fecha, row_number() over () n from ventas where comprobante like 'X-%';
insert into venta_items (venta_id, producto_id, modalidad, cantidad, precio_venta)
select ve.id, (select id from p where n = 1 + (ve.n*3+k*17)%130), 'firme', 2, 15000 from ve, generate_series(1,3) k;
insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, venta_id)
select ve.distribuidor_id, i.producto_id, 'firme', -i.cantidad, 'venta_cliente', ve.fecha, ve.id from ve join venta_items i on i.venta_id = ve.id;
-- 25.000 pagos confirmados
insert into pagos (distribuidor_id, fecha, importe, medio, estado)
select (select id from d where n = 1 + g%50), current_date - (g % 1095), 650000, 'transferencia', 'confirmado' from generate_series(1,25000) g;
insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, pago_id)
select distribuidor_id, fecha, 'pago', -importe, id from pagos where importe = 650000;
set session_replication_role = origin;
analyze;
