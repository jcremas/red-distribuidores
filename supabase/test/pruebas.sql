-- Pruebas de flujo y seguridad. Correr sobre una base con stub + migración + seed_demo.
\set ON_ERROR_STOP 1
\pset footer off

-- Usuarios
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a', 'admin@descomunal.com'),
 ('00000000-0000-0000-0000-00000000000b', 'compras@rdpvinos.com.ar'),
 ('00000000-0000-0000-0000-00000000000c', 'lucia@vinosdelcentro.com.ar');
update perfiles set rol = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
update perfiles set rol = 'distribuidor', distribuidor_id = (select id from distribuidores where cuit = '30-71111111-1') where id = '00000000-0000-0000-0000-00000000000b';
update perfiles set rol = 'distribuidor', distribuidor_id = (select id from distribuidores where cuit = '30-72222222-2') where id = '00000000-0000-0000-0000-00000000000c';

\echo '== 1. Distribuidor AMBA solo ve lo suyo'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from distribuidores) as distribuidores_visibles,
       (select count(distinct distribuidor_id) from v_stock) as stock_de,
       (select count(*) from v_saldos) as saldos_visibles,
       (select count(*) from listas_precio) as listas_visibles,
       (select count(*) from historial_precios) as historial_visible;

\echo '== 2. Distribuidor registra venta con consignación (debe generar deuda)'
insert into ventas (cliente_id, fecha, comprobante)
  values ((select id from clientes where razon_social = 'Vinoteca Palermo'), current_date, 'X-0001-90') returning id as venta \gset
insert into venta_items (venta_id, producto_id, modalidad, cantidad, precio_venta)
select :'venta', p.id, 'consignacion', 2, 38500 from productos p where p.sku = 'TN-DES';
select saldo from v_saldos;

\echo '== 3. Distribuidor intenta vender más stock del que tiene (debe fallar)'
savepoint s;
\set ON_ERROR_STOP 0
insert into ventas (fecha) values (current_date) returning id as v2 \gset
insert into venta_items (venta_id, producto_id, modalidad, cantidad)
select :'v2', p.id, 'firme', 999 from productos p where p.sku = 'TN-MAL';
rollback to savepoint s;

\echo '== 4. Distribuidor intenta escribir en el libro de stock (debe fallar)'
insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo)
select mi_distribuidor(), id, 'firme', 1000, 'ajuste_manual' from productos where sku = 'TN-MAL';
rollback to savepoint s;

\echo '== 5. Distribuidor intenta entregarse un pedido (debe fallar)'
select entregar_pedido((select id from pedidos limit 1));
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '== 6. Distribuidor solicita pedido con precio trucho (debe usar precio de lista y campaña)'
insert into pedidos (distribuidor_id, modalidad, estado) values ((select id from distribuidores where cuit='30-72222222-2'), 'firme', 'entregado') returning id as ped \gset
insert into pedido_items (pedido_id, producto_id, cantidad, precio_lista, descuento_pct)
select :'ped', pr.id, 24, 1, 90 from productos pr where pr.sku in ('TN-MAL','BZ-ORI');
select pe.estado, d.razon_social, pr.sku, i.cantidad, i.precio_lista, i.descuento_pct, i.bonificadas, i.subtotal
from pedido_items i join pedidos pe on pe.id = i.pedido_id join distribuidores d on d.id = pe.distribuidor_id join productos pr on pr.id = i.producto_id
where pe.estado = 'solicitado';

\echo '== 7. Distribuidor informa pago (queda informado, no impacta saldo)'
insert into pagos (importe, medio, numero, estado) values (100000, 'transferencia', 'T-1', 'confirmado');
select estado, importe from pagos order by created_at desc limit 1;

\echo '== 8. Distribuidor carga conteo físico (falta 1 Descomunal de consignación)'
insert into conteos (fecha) values (current_date) returning id as con \gset
insert into conteo_items (conteo_id, producto_id, modalidad, cantidad_contada)
select :'con', p.id, 'consignacion', 9 from productos p where p.sku = 'TN-DES';
select modalidad, cantidad_sistema, cantidad_contada, diferencia from conteo_items;

\echo '== 9. Distribuidor avanza referido a convertido (crea cliente) e intenta cambiar el nombre'
update referidos set estado = 'convertido', nombre = 'HACKEADO' where nombre = 'Hotel Boutique Recoleta';
select r.nombre, r.estado, c.razon_social as cliente_creado, c.origen from referidos r left join clientes c on c.id = r.cliente_id;
commit;

\echo '== 10. Distribuidor Córdoba no ve nada de AMBA'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select (select count(*) from clientes) as clientes, (select count(*) from ventas) as ventas,
       (select string_agg(distinct distribuidor, ', ') from v_saldos) as saldos_de;
commit;

\echo '== 11. Admin aprueba conteo, confirma pago y entrega el pedido solicitado'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select aprobar_conteo(id) from conteos where estado = 'pendiente';
update pagos set estado = 'confirmado' where estado = 'informado';
select entregar_pedido(id, current_date, 'A-0001-00001300') from pedidos where estado = 'solicitado';
select distribuidor, saldo, vencido, pagos_por_confirmar from v_saldos order by distribuidor;
select tipo, importe, descripcion from cc_movimientos
 where distribuidor_id = (select id from distribuidores where cuit='30-71111111-1') order by created_at;
select distribuidor, producto, firme, consignacion from v_stock_detalle where producto like '%Descomunal%' or distribuidor like 'Vinos%' order by 1,2;
select tipo, mensaje from v_alertas;
commit;

\echo '== 12. Admin anula una venta (revierte stock y deuda)'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select anular_venta(id) from ventas where comprobante = 'X-0001-90';
select distribuidor, saldo from v_saldos where distribuidor like 'Distribuidora%';
select producto, consignacion from v_stock_detalle where producto = 'Traje Negro Descomunal';
commit;

\echo '== 13. Usuario pendiente (sin rol) no ve nada'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'nuevo@x.com');
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select (select count(*) from distribuidores) d, (select count(*) from productos) p, (select count(*) from v_alertas) a;
\set ON_ERROR_STOP 0
update perfiles set rol = 'admin' where id = auth.uid();
select rol from perfiles where id = auth.uid();
commit;

\echo '== 14. Cuenta corriente: facturas manuales, pagos con cheque/depósito y estado de facturas'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select registrar_comprobante((select id from distribuidores where cuit='30-72222222-2'), 'factura', current_date - 60, 'A-0001-00009001', 50000, current_date - 30, 'Factura anterior') is not null as factura_vencida;
select registrar_comprobante((select id from distribuidores where cuit='30-72222222-2'), 'factura', current_date, 'A-0001-00009002', 80000, null, 'Vence según plazo') is not null as factura_a_vencer;
select registrar_comprobante((select id from distribuidores where cuit='30-72222222-2'), 'nota_credito', current_date, 'NC-0001-00000001', 10000) is not null as nota_credito;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- factura repetida (debe fallar)'
select registrar_comprobante((select id from distribuidores where cuit='30-72222222-2'), 'factura', current_date, 'A-0001-00009001', 1);
rollback to savepoint s;
\echo '-- cheque sin vencimiento (debe fallar)'
insert into pagos (distribuidor_id, importe, medio, numero, estado) values ((select id from distribuidores where cuit='30-72222222-2'), 1000, 'cheque', '123', 'confirmado');
rollback to savepoint s;
\set ON_ERROR_STOP 1
insert into pagos (distribuidor_id, importe, medio, numero, banco, fecha_acreditacion, estado)
values ((select id from distribuidores where cuit='30-72222222-2'), 30000, 'echeq', 'E-555', 'Galicia', current_date + 30, 'confirmado'),
       ((select id from distribuidores where cuit='30-72222222-2'), 15000, 'deposito', 'D-77', 'Nación', null, 'confirmado');
select tipo, importe, comprobante, descripcion from cc_movimientos
 where distribuidor_id = (select id from distribuidores where cuit='30-72222222-2') and tipo in ('pago','nota_credito') order by created_at;
select comprobante, vencimiento - current_date as vence_en, importe, cancelado, pendiente, estado, dias_vencida
 from v_facturas where distribuidor = (select razon_social from distribuidores where cuit='30-72222222-2') order by vencimiento;
-- coherencia: suma pendiente = saldo, y pendiente vencido = vencido de v_saldos
select s.saldo, (select sum(pendiente) from v_facturas f where f.distribuidor_id = s.distribuidor_id) as pendiente_facturas,
       s.vencido, (select coalesce(sum(pendiente),0) from v_facturas f where f.distribuidor_id = s.distribuidor_id and estado = 'vencida') as vencido_facturas
 from v_saldos s where s.distribuidor_id = (select id from distribuidores where cuit='30-72222222-2');
commit;

\echo '== 15. Distribuidor no puede cargar facturas y solo ve sus facturas'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(distinct distribuidor_id) as facturas_de from v_facturas;
\set ON_ERROR_STOP 0
select registrar_comprobante(mi_distribuidor(), 'nota_credito', current_date, 'NC-TRUCHA', 999999);
commit;
