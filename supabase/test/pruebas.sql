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
-- Las pruebas de pedidos de clientes piden botellas sueltas: se corren con caja x 1 (la 67 prueba la caja cerrada).
update productos set unidades_por_caja = 1;

begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from distribuidores) as distribuidores_visibles,
       (select count(distinct distribuidor_id) from v_stock) as stock_de,
       (select count(*) from v_saldos) as saldos_visibles,
       (select count(*) from listas_precio) as listas_visibles,
       (select count(*) from historial_precios) as historial_visible;

\echo '== 2. Distribuidor registra venta con consignación (queda a facturar: NO genera deuda)'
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

\echo '== 12. Admin anula una venta (revierte stock; no estaba facturada)'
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

\echo '== 16. Proveedores, insumos, recetas con costo, producción y depósitos'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into proveedores (razon_social, cuit, rubro, dias_pago) values ('Bodega Fasón SA', '30-79999999-9', 'Fasón', 45);
insert into depositos (nombre, tipo) values ('Depósito central', 'propio');
select nombre, tipo from depositos order by nombre;
insert into insumos (codigo, nombre, categoria, unidad, marca, stock_minimo) values
  ('VN-MAL', 'Vino Malbec a granel', 'vino', 'L', null, 1000),
  ('BT-750', 'Botella bordelesa 750', 'botella', 'u', null, 500),
  ('ET-TNM', 'Etiqueta Traje Negro Malbec', 'etiqueta', 'u', 'Traje Negro', 500),
  ('TP-NAT', 'Tapón natural', 'tapon', 'u', null, 500);
insert into historial_costos_insumos (insumo_id, vigente_desde, costo)
select id, current_date - 30, c from insumos join (values ('VN-MAL', 2000), ('BT-750', 900), ('ET-TNM', 150), ('TP-NAT', 400)) v(cod, c) on v.cod = codigo;
insert into historial_costos_insumos (insumo_id, vigente_desde, costo) select id, current_date, 2200 from insumos where codigo = 'VN-MAL';
insert into recetas (producto_id, insumo_id, cantidad)
select p.id, i.id, v.q from productos p, insumos i join (values ('VN-MAL', 0.75), ('BT-750', 1), ('ET-TNM', 1), ('TP-NAT', 1)) v(cod, q) on v.cod = i.codigo
where p.sku = 'TN-MAL';
select insumo, cantidad, costo_unitario, subtotal from v_costo_recetas where sku = 'TN-MAL' order by insumo;
select aplicar_costo_receta(id) as costo_producto_con_receta from productos where sku = 'TN-MAL';
select costo_a_fecha(id, current_date) as costo_vigente from productos where sku = 'TN-MAL';

-- Ingreso de insumos en el depósito del fasonero
select mover_deposito((select id from depositos where proveedor_id = (select id from proveedores where cuit = '30-79999999-9')), 'ingreso', current_date,
  (select jsonb_agg(jsonb_build_object('insumo_id', id, 'cantidad', case codigo when 'VN-MAL' then 1000 else 1200 end)) from insumos),
  null, 'R-0001-00000055', (select id from proveedores where cuit = '30-79999999-9'));
-- Producción de 600 botellas con receta editada (rotura de 6 botellas)
select registrar_produccion((select id from depositos where nombre = 'En Bodega Fasón SA'), (select id from productos where sku = 'TN-MAL'), 600, current_date - 1,
  (select jsonb_agg(jsonb_build_object('insumo_id', i.id, 'cantidad', case i.codigo when 'BT-750' then 606 else r.cantidad * 600 end))
   from recetas r join insumos i on i.id = r.insumo_id where r.producto_id = (select id from productos where sku = 'TN-MAL'))) is not null as produccion;
select producto, cantidad, costo_insumos, costo_unitario, insumos_sin_costo from v_producciones;
select clase, codigo, cantidad from v_stock_depositos order by clase, codigo;
select codigo, stock, stock_minimo, bajo_minimo, valor from v_stock_insumos order by codigo;
-- Traslado de producto terminado al depósito central y entrega de un pedido desde allí
select trasladar((select id from depositos where nombre = 'En Bodega Fasón SA'), (select id from depositos where nombre = 'Depósito central'), current_date,
  jsonb_build_array(jsonb_build_object('producto_id', (select id from productos where sku = 'TN-MAL'), 'cantidad', 120))) is not null as traslado;
insert into pedidos (distribuidor_id, modalidad, estado) values ((select id from distribuidores where cuit='30-72222222-2'), 'firme', 'confirmado') returning id as ped2 \gset
insert into pedido_items (pedido_id, producto_id, cantidad) select :'ped2', id, 48 from productos where sku = 'TN-MAL';
select entregar_pedido_desde(:'ped2', current_date, 'A-0001-00002000', (select id from depositos where nombre = 'Depósito central'));
select deposito, codigo, cantidad from v_stock_depositos where clase = 'producto' order by deposito;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- producir sin insumos suficientes (debe fallar)'
select registrar_produccion((select id from depositos where nombre = 'En Bodega Fasón SA'), (select id from productos where sku = 'TN-MAL'), 5000, current_date);
rollback to savepoint s;
\echo '-- trasladar más de lo que hay (debe fallar)'
select trasladar((select id from depositos where nombre = 'Depósito central'), (select id from depositos where nombre = 'En Bodega Fasón SA'), current_date,
  jsonb_build_array(jsonb_build_object('producto_id', (select id from productos where sku = 'TN-MAL'), 'cantidad', 999)));
rollback to savepoint s;
\echo '-- anular producción con producto ya trasladado (debe fallar: no queda stock en el fasonero)'
select anular_produccion((select id from producciones limit 1));
rollback to savepoint s;
\echo '-- escribir directo en el libro de depósitos (debe fallar)'
insert into movimientos_deposito (deposito_id, insumo_id, cantidad, tipo) select (select id from depositos limit 1), id, 1, 'ajuste' from insumos limit 1;
rollback to savepoint s;
\set ON_ERROR_STOP 1
commit;

\echo '== 17. Cuenta corriente con proveedores'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select registrar_comprobante_proveedor((select id from proveedores where cuit = '30-79999999-9'), 'factura', current_date - 60, 'A-0003-00000100', 400000, current_date - 15, 'Fasón octubre') is not null as f1;
select registrar_comprobante_proveedor((select id from proveedores where cuit = '30-79999999-9'), 'factura', current_date, 'A-0003-00000120', 250000, null, 'Fasón noviembre') is not null as f2;
insert into pagos_proveedores (proveedor_id, importe, medio, numero, banco, fecha_acreditacion)
values ((select id from proveedores where cuit = '30-79999999-9'), 300000, 'echeq', 'E-9001', 'Santander', current_date + 30);
select proveedor, saldo, vencido, ultimo_pago from v_saldos_proveedores;
select comprobante, vencimiento - current_date as vence_en, importe, cancelado, pendiente, estado from v_facturas_proveedores order by vencimiento;
select tipo, importe, comprobante, descripcion from cc_proveedores order by created_at;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- pago con cheque sin número (debe fallar)'
insert into pagos_proveedores (proveedor_id, importe, medio, fecha_acreditacion) values ((select id from proveedores limit 1), 10, 'cheque', current_date);
rollback to savepoint s;
\echo '-- editar un pago (no permitido: no hace nada)'
update pagos_proveedores set importe = 1;
select importe from pagos_proveedores;
\set ON_ERROR_STOP 1
commit;

\echo '== 18. Distribuidor no ve proveedores, insumos, depósitos ni costos de insumos'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from proveedores) prov, (select count(*) from insumos) ins, (select count(*) from v_stock_depositos) stock,
       (select count(*) from v_saldos_proveedores) cc, (select count(*) from historial_costos_insumos) costos, (select count(*) from v_costo_recetas) recetas;
\set ON_ERROR_STOP 0
select registrar_produccion((select id from depositos limit 1), (select id from productos limit 1), 1, current_date);
commit;

\echo '== 19. CRM: cuentas, contactos, oportunidades por etapa, actividades y tareas'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into crm_cuentas (nombre, tipo, canal, provincia, origen) values ('Hotel Patagonia', 'cliente_directo', 'hotel', 'Neuquén', 'Feria Vinos 2026') returning id as cta \gset
insert into crm_cuentas (nombre, tipo, provincia) values ('Distribuidora Cuyo SRL', 'prospecto_distribuidor', 'Mendoza');
insert into crm_contactos (cuenta_id, nombre, cargo, telefono, principal) values (:'cta', 'Ana Gómez', 'Sommelier', '299-555-1111', true);
insert into crm_contactos (cuenta_id, nombre, cargo, principal) values (:'cta', 'Pedro Ruiz', 'Compras', true);
select nombre, principal from crm_contactos order by nombre;
insert into crm_oportunidades (cuenta_id, titulo, etapa_id, monto_estimado, fecha_cierre_estimada)
values (:'cta', 'Carta de vinos 2027', (select id from crm_etapas where nombre = 'Nuevo'), 2400000, current_date + 30) returning id as opo \gset
update crm_oportunidades set etapa_id = (select id from crm_etapas where nombre = 'Degustación / muestra') where id = :'opo';
insert into crm_actividades (oportunidad_id, tipo, descripcion) values (:'opo', 'degustacion', 'Degustación con Ana: gustó el Malbec y el Cabernet Franc');
insert into crm_actividades (oportunidad_id, tipo, fecha, descripcion, pendiente) values (:'opo', 'propuesta', current_date - 1, 'Enviar propuesta con precios', true);
select cuenta, etapa, estado, monto_estimado, probabilidad_efectiva, monto_ponderado, responsable, ultima_actividad = current_date as act_hoy, proxima_tarea from v_crm_oportunidades;
select cuenta, oportunidad, descripcion, vencida from v_crm_tareas;
update crm_actividades set pendiente = false where pendiente;
select count(*) as tareas_pendientes, (select count(*) from crm_actividades where completada_en is not null) as completadas from v_crm_tareas;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- perder sin motivo (debe fallar)'
update crm_oportunidades set etapa_id = (select id from crm_etapas where nombre = 'Perdida') where id = :'opo';
rollback to savepoint s;
\set ON_ERROR_STOP 1
update crm_oportunidades set etapa_id = (select id from crm_etapas where nombre = 'Ganada') where id = :'opo';
select etapa, estado, cerrada_en = current_date as cerrada_hoy from v_crm_oportunidades;
select e.nombre from crm_historial_etapas h join crm_etapas e on e.id = h.etapa_id order by h.created_at;
-- Cuenta desde un cliente de la red y desde un distribuidor (idempotente)
select crm_cuenta_desde((select id from clientes where razon_social = 'Vinoteca Palermo')) = crm_cuenta_desde((select id from clientes where razon_social = 'Vinoteca Palermo')) as idempotente;
select crm_cuenta_desde(null, (select id from distribuidores where cuit = '30-72222222-2')) is not null as cuenta_distribuidor;
select nombre, tipo, origen, contactos, contacto_principal, oportunidades_abiertas from v_crm_cuentas order by nombre;
commit;

\echo '== 20. Distribuidor no ve el CRM'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from crm_cuentas) cuentas, (select count(*) from v_crm_oportunidades) oportunidades, (select count(*) from crm_actividades) actividades, (select count(*) from crm_etapas) etapas;
\set ON_ERROR_STOP 0
select crm_cuenta_desde((select id from clientes limit 1));
commit;

\echo '== 21. Tablero: antigüedad de deuda de distribuidores y proveedores'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select nombre, saldo, a_vencer, vencido, d0_30, d31_60, d61_90, mas_90 from est_antiguedad_deuda('clientes');
-- coherencia: a vencer + vencido = saldo (cuando el saldo es deudor) y vencido = v_saldos.vencido
select bool_and(a.a_vencer + a.vencido = greatest(a.saldo, 0)) as suma_ok,
       bool_and(a.vencido = s.vencido) as vencido_ok
from est_antiguedad_deuda('clientes') a join v_saldos s on s.distribuidor_id = a.id;
select nombre, saldo, a_vencer, vencido, d0_30, d31_60 from est_antiguedad_deuda('proveedores');
commit;
\echo '== 22. Distribuidor: solo ve su propia deuda en el tablero'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as filas_clientes, (select count(*) from est_antiguedad_deuda('proveedores')) as filas_proveedores from est_antiguedad_deuda('clientes');
commit;

\echo '== 23. Pendientes de pago, pagos emitidos con aplicación y cartera de cheques'
\set ON_ERROR_STOP 1
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
-- El eCheq confirmado del seed ya entró en cartera solo; incorporar no duplica
select incorporar_cheques_recibidos() as incorporados;
select tipo, estado, numero, importe, distribuidor from v_cheques order by created_at;
-- Alquiler en 3 cuotas mensuales desde el 31/01 (fin de mes) y un impuesto vencido
select crear_pendientes('Alquiler oficina', 'alquiler', 'Inmobiliaria Sur', 350000, date '2027-01-31', 'mensual', 3) is not null as serie;
select crear_pendientes('Anticipo de ganancias', 'impuestos', 'ARCA', 120000, current_date - 5) is not null as impuesto;
select concepto, cuota, cuotas, vencimiento, estado from v_pendientes_pago order by vencimiento;
-- Transferencia sin proveedor: parte al impuesto, parte a un gasto sin factura; el resto queda sin aplicar
select registrar_pago_emitido(current_date, 'transferencia', 200000, null, null, null, null, 'Varios', null) as p_varios \gset
select aplicar_pago(:'p_varios', jsonb_build_array(
  jsonb_build_object('pendiente_id', (select id from pendientes_pago where categoria = 'impuestos'), 'importe', 120000),
  jsonb_build_object('categoria_gasto', 'servicios', 'descripcion', 'Luz depósito', 'importe', 50000))) as aplicaciones;
-- Cheque propio para la 1.ª cuota del alquiler: queda en cheques emitidos
select registrar_pago_emitido(current_date, 'cheque', 350000, '00099', 'Galicia', current_date + 10, null, 'Inmobiliaria Sur', null) as p_alq \gset
select aplicar_pago(:'p_alq', jsonb_build_array(jsonb_build_object('pendiente_id', (select id from pendientes_pago where cuota = 1), 'importe', 350000)));
-- Endoso del eCheq de la cartera al fasonero, aplicado a mano a la factura más nueva
select registrar_pago_emitido(current_date, 'echeq', null, null, null, null, (select id from proveedores where cuit = '30-79999999-9'), null,
  'Endoso', array(select id from cheques where tipo = 'tercero' and estado = 'en_cartera')) as p_endoso \gset
select aplicar_pago(:'p_endoso', jsonb_build_array(jsonb_build_object('factura_id',
  (select id from cc_proveedores where comprobante = 'A-0003-00000120'), 'importe', 250000)));
-- Transferencia cargada sin proveedor y aplicada después a una factura del fasonero (genera el pago en su cuenta)
select registrar_pago_emitido(current_date, 'transferencia', 80000, null, null, null, null, 'Bodega Fasón', null) as p_tr \gset
select aplicar_pago(:'p_tr', jsonb_build_array(
  jsonb_build_object('factura_id', (select id from cc_proveedores where comprobante = 'A-0003-00000100'), 'importe', 60000),
  jsonb_build_object('proveedor_id', (select id from proveedores where cuit = '30-79999999-9'), 'importe', 20000)));
select destinatario, medio, importe, aplicado, sin_aplicar, cheques_terceros from v_pagos_emitidos order by created_at;
select pagado_a, destino, detalle, importe from v_aplicaciones_pago order by created_at;
select concepto, cuota, importe, pagado, saldo, estado from v_pendientes_pago order by vencimiento;
select tipo, estado, numero, importe, entregado_a from v_cheques order by created_at;
select comprobante, importe, aplicado_manual, cancelado, pendiente, estado from v_facturas_proveedores order by vencimiento;
select proveedor, saldo, vencido from v_saldos_proveedores;
-- coherencia: lo pendiente de las facturas = saldo deudor del proveedor
select bool_and(coalesce(f.pend, 0) = greatest(s.saldo, 0)) as facturas_ok
from v_saldos_proveedores s left join (select proveedor_id, sum(pendiente) pend from v_facturas_proveedores group by 1) f on f.proveedor_id = s.proveedor_id;
-- Cheque propio debitado
select cambiar_estado_cheque((select id from cheques where numero = '00099'), 'debitado');
-- Quitar la aplicación "a cuenta" borra su movimiento en la cuenta del proveedor
delete from aplicaciones_pago where proveedor_id is not null;
select count(*) as movimientos_a_cuenta from cc_proveedores where descripcion like '%a cuenta%';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- aplicar más de lo que queda del pago (debe fallar)'
select aplicar_pago(:'p_varios', jsonb_build_array(jsonb_build_object('categoria_gasto', 'otro', 'importe', 40000)));
rollback to savepoint s;
\echo '-- aplicar un pago hecho a un proveedor a un pendiente (debe fallar)'
select aplicar_pago(:'p_endoso', jsonb_build_array(jsonb_build_object('pendiente_id', (select id from pendientes_pago where cuota = 2), 'importe', 1)));
rollback to savepoint s;
\echo '-- pagar de más un pendiente (debe fallar)'
select aplicar_pago(:'p_varios', jsonb_build_array(jsonb_build_object('pendiente_id', (select id from pendientes_pago where categoria = 'impuestos'), 'importe', 1)));
rollback to savepoint s;
\echo '-- endosar un cheque ya endosado (debe fallar)'
select registrar_pago_emitido(current_date, 'cheque', null, null, null, null, null, 'X', null, array(select id from cheques where estado = 'endosado' limit 1));
rollback to savepoint s;
\echo '-- pago sin proveedor ni beneficiario (debe fallar)'
select registrar_pago_emitido(current_date, 'efectivo', 1000, null, null, null, null, null, null);
rollback to savepoint s;
\echo '-- bajar el importe de un pendiente por debajo de lo pagado (debe fallar)'
update pendientes_pago set importe = 1000 where categoria = 'impuestos';
rollback to savepoint s;
\echo '-- depositar un cheque endosado (debe fallar)'
select cambiar_estado_cheque((select id from cheques where estado = 'endosado' limit 1), 'depositado');
rollback to savepoint s;
\set ON_ERROR_STOP 1
-- Un insert directo no puede hacerse pasar por endoso
insert into pagos_proveedores (beneficiario, importe, medio, cheques_terceros) values ('Prueba', 10, 'efectivo', true) returning cheques_terceros;
-- Anular las cuotas que quedan del alquiler
update pendientes_pago set anulado = true where cuota = 3;
select concepto, cuota, saldo, estado from v_pendientes_pago where serie_id is not null and cuotas is not null order by cuota;
commit;

\echo '== 24. Distribuidor no ve pendientes, pagos emitidos ni cheques'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from v_pendientes_pago) pendientes, (select count(*) from v_pagos_emitidos) pagos,
       (select count(*) from v_cheques) cheques, (select count(*) from aplicaciones_pago) aplicaciones;
\set ON_ERROR_STOP 0
select crear_pendientes('X', 'otro', null, 1, current_date);
\set ON_ERROR_STOP 1
commit;

\echo '== 25. Cashflow: saldo disponible, proyección por semana y por mes'
\set ON_ERROR_STOP 1
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into cuentas_fondos (nombre, tipo) values ('Banco Galicia', 'banco'), ('Caja', 'caja');
insert into saldos_fondos (cuenta_id, fecha, saldo) select id, current_date - 3, 1000000 from cuentas_fondos where nombre = 'Banco Galicia';
insert into saldos_fondos (cuenta_id, fecha, saldo) select id, current_date, 1200000 from cuentas_fondos where nombre = 'Banco Galicia';
insert into saldos_fondos (cuenta_id, saldo) select id, 50000 from cuentas_fondos where nombre = 'Caja';
insert into ingresos_previstos (concepto, categoria, importe, fecha) values ('Préstamo bancario', 'prestamo', 2000000, current_date + 20);
select nombre, saldo, fecha = current_date as hoy from v_saldos_fondos order by nombre;
select origen, count(*) as movimientos, sum(importe) as total, bool_or(vencido) as hay_vencidos
from cashflow_movimientos(current_date + 120) group by origen order by origen;
-- lo vencido de distribuidores entra al 50 % en 15 días (por defecto); al 0 % no entra
select (select coalesce(sum(importe), 0) from cashflow_movimientos(current_date + 120, 0) where vencido and origen = 'cobros') as vencido_al_0,
       (select coalesce(sum(importe), 0) from cashflow_movimientos(current_date + 120, 100) where vencido and origen = 'cobros') as vencido_al_100,
       (select min(fecha) - current_date from cashflow_movimientos(current_date + 120) where vencido and origen = 'cobros') as dias;
-- nada queda antes de hoy
select bool_and(fecha >= current_date) as desde_hoy from cashflow_movimientos(current_date + 120);
-- el resumen suma lo mismo que los movimientos, por semana y por mes
select (select sum(neto) from cashflow_resumen(current_date + 120, 'semana')) = (select sum(importe) from cashflow_movimientos(current_date + 120)) as semanas_ok,
       (select sum(neto) from cashflow_resumen(current_date + 120, 'mes')) = (select sum(importe) from cashflow_movimientos(current_date + 120)) as meses_ok,
       (select count(*) from cashflow_resumen(current_date + 120, 'mes')) as meses;
select inicio, cobros, cheques_terceros, otros_ingresos, proveedores, pendientes, cheques_propios, neto from cashflow_resumen(current_date + 120, 'mes');
commit;

\echo '== 26. Distribuidor no ve el cashflow'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from cashflow_movimientos(current_date + 365)) movimientos,
       (select count(*) from cashflow_resumen(current_date + 365)) periodos,
       (select count(*) from v_saldos_fondos) cuentas, (select count(*) from ingresos_previstos) ingresos;
commit;

\echo '== 27. La deuda nace con la factura: pedidos en firme y consignación vendida'
\set ON_ERROR_STOP 1
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
-- Ninguna venta nueva a clientes generó deuda (las del seed son posteriores a la regla)
select count(*) as consumos_nuevos from cc_movimientos where tipo = 'consumo_consignacion';
select distribuidor, fecha, comprobante, producto, cantidad, importe from v_consignacion_a_facturar order by fecha, producto;
select numero, distribuidor, estado, importe from v_pedidos_a_facturar order by numero;
-- Pedido en firme facturado ANTES de entregarlo; entregar después no vuelve a facturar
insert into pedidos (distribuidor_id, fecha, modalidad, estado)
values ((select id from distribuidores where cuit = '30-72222222-2'), current_date, 'firme', 'confirmado') returning id as pf \gset
insert into pedido_items (pedido_id, producto_id, cantidad) select :'pf', id, 12 from productos where sku = 'TN-MAL';
select saldo as saldo_antes from v_saldos where distribuidor_id = (select id from distribuidores where cuit = '30-72222222-2');
select facturar_pedido(:'pf', current_date, 'A-0001-00003000', current_date + 45) is not null as facturado;
select entregar_pedido(:'pf', current_date);
select count(*) as facturas_del_pedido from cc_movimientos where pedido_id = :'pf' and tipo = 'factura';
select nro_factura, vencimiento - current_date as vence_en, estado from pedidos where id = :'pf';
select saldo as saldo_despues from v_saldos where distribuidor_id = (select id from distribuidores where cuit = '30-72222222-2');
-- Consignación vendida de AMBA: se factura todo lo pendiente hasta hoy
select sum(importe) as a_facturar_amba from v_consignacion_a_facturar where distribuidor = 'Distribuidora Río de la Plata SRL';
select facturar_consignacion((select id from distribuidores where cuit = '30-71111111-1'), current_date, current_date, 'A-0001-00003001') as fc \gset
select importe, vencimiento - fecha as plazo, descripcion from cc_movimientos where id = :'fc';
select count(*) as quedan_amba from v_consignacion_a_facturar where distribuidor = 'Distribuidora Río de la Plata SRL';
-- Ventas = lo facturado: aparece la consignación facturada
select origen, sum(unidades) as unidades, sum(importe) as importe from v_facturacion group by origen order by origen;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- facturar dos veces el mismo pedido (debe fallar)'
select facturar_pedido(:'pf', current_date, 'A-0001-00003002');
rollback to savepoint s;
\echo '-- número de factura repetido (debe fallar)'
insert into pedidos (distribuidor_id, modalidad, estado) values ((select id from distribuidores where cuit = '30-72222222-2'), 'firme', 'confirmado') returning id as pf3 \gset
insert into pedido_items (pedido_id, producto_id, cantidad) select :'pf3', id, 6 from productos where sku = 'TN-MAL';
select facturar_pedido(:'pf3', current_date, 'A-0001-00003000');
rollback to savepoint s;
\echo '-- facturar un pedido en consignación (debe fallar)'
select facturar_pedido((select id from pedidos where modalidad = 'consignacion' limit 1), current_date, 'A-0001-00003003');
rollback to savepoint s;
\echo '-- anular una venta con consignación ya facturada (debe fallar)'
select anular_venta((select v.id from ventas v join venta_items vi on vi.venta_id = v.id join consignacion_facturada cf on cf.venta_item_id = vi.id limit 1));
rollback to savepoint s;
\echo '-- anular un pedido confirmado ya facturado (debe fallar)'
insert into pedidos (distribuidor_id, modalidad, estado) values ((select id from distribuidores where cuit = '30-72222222-2'), 'firme', 'confirmado') returning id as pf2 \gset
insert into pedido_items (pedido_id, producto_id, cantidad) select :'pf2', id, 6 from productos where sku = 'TN-MAL';
select facturar_pedido(:'pf2', current_date, 'A-0001-00003004');
update pedidos set estado = 'anulado' where id = :'pf2';
rollback to savepoint s;
\echo '-- cambiar los ítems de un pedido confirmado ya facturado (debe fallar)'
insert into pedidos (distribuidor_id, modalidad, estado) values ((select id from distribuidores where cuit = '30-72222222-2'), 'firme', 'confirmado') returning id as pf4 \gset
insert into pedido_items (pedido_id, producto_id, cantidad) select :'pf4', id, 6 from productos where sku = 'TN-MAL';
select facturar_pedido(:'pf4', current_date, 'A-0001-00003006') is not null as facturado;
update pedido_items set cantidad = 1 where pedido_id = :'pf4';
rollback to savepoint s;
\echo '-- no hay nada para facturar (debe fallar)'
select facturar_consignacion((select id from distribuidores where cuit = '30-71111111-1'), current_date, current_date, 'A-0001-00003005');
rollback to savepoint s;
\set ON_ERROR_STOP 1
commit;

\echo '== 28. Distribuidor: ve lo suyo a facturar pero no puede facturar'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select count(*) as filas, count(distinct distribuidor_id) as distribuidores from v_consignacion_a_facturar;
\set ON_ERROR_STOP 0
select facturar_consignacion(mi_distribuidor(), current_date, current_date, 'X');
\set ON_ERROR_STOP 1
commit;

\echo '== 29. Comisiones de vendedores: sobre lo cobrado, liquidación como factura de proveedor'
begin;
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000e1', 'vendedora@descomunal.com'),
 ('00000000-0000-0000-0000-0000000000e2', 'otro.vendedor@descomunal.com');
update perfiles set rol = 'vendedor', nombre = 'Ana Vendedora' where id = '00000000-0000-0000-0000-0000000000e1';
update perfiles set rol = 'vendedor', nombre = 'Otro Vendedor' where id = '00000000-0000-0000-0000-0000000000e2';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into distribuidores (razon_social, cuit, dias_pago, vendedor_id)
values ('Comisiones Test SA', '30-79999999-9', 30, '00000000-0000-0000-0000-0000000000e1') returning id as dc \gset
insert into comisiones_vendedores (vendedor_id, vigente_desde, pct) values ('00000000-0000-0000-0000-0000000000e1', '2000-01-01', 5);
select registrar_comprobante(:'dc', 'factura', current_date - 60, 'C-1', 100000, current_date - 30) is not null as f1,
       registrar_comprobante(:'dc', 'factura', current_date - 10, 'C-2', 200000) is not null as f2,
       registrar_comprobante(:'dc', 'nota_credito', current_date - 5, 'NC-1', 20000) is not null as nc;
insert into pagos (distribuidor_id, importe, medio, numero, estado) values (:'dc', 150000, 'transferencia', 'TC-1', 'confirmado');
-- F1: 80.000 cobrado (la NC achica primero la venta); F2: 70.000. Comisión 5%: 4.000 + 3.500
select comprobante, vendedor, importe, cobrado, pct, devengada, a_liquidar from v_comisiones_facturas where distribuidor_id = :'dc' order by comprobante;
select (select sum(cobrado) from v_comisiones_facturas where distribuidor_id = :'dc') = 150000 as cobrado_igual_pagos;
select liquidar_comisiones('00000000-0000-0000-0000-0000000000e1') as liq1 \gset
select l.importe = 7500 as liq_ok, l.estado, p.razon_social as proveedor, p.vendedor_id is not null as proveedor_vinculado,
       (select bool_and(not activo) from depositos where proveedor_id = p.id) as deposito_inactivo,
       f.importe as factura_proveedor, f.pendiente
from v_comisiones_liquidaciones l join proveedores p on p.id = l.proveedor_id join v_facturas_proveedores f on f.id = l.factura_id
where l.id = :'liq1';
select sum(a_liquidar) as a_liquidar_despues from v_comisiones_facturas where vendedor_id = '00000000-0000-0000-0000-0000000000e1';
-- un cobro nuevo genera la diferencia: 50.000 x 5% = 2.500
insert into pagos (distribuidor_id, importe, medio, numero, estado) values (:'dc', 50000, 'transferencia', 'TC-2', 'confirmado');
select liquidar_comisiones('00000000-0000-0000-0000-0000000000e1', current_date, 'FC-B-0001-00000077') as liq2 \gset
select importe = 2500 as liq2_ok, comprobante from comisiones_liquidaciones where id = :'liq2';
select anular_liquidacion_comisiones(:'liq2');
select (select sum(a_liquidar) from v_comisiones_facturas where vendedor_id = '00000000-0000-0000-0000-0000000000e1') = 2500 as vuelve_a_liquidar,
       (select count(*) from cc_proveedores where comprobante = 'FC-B-0001-00000077') as factura_borrada;
-- se paga la primera liquidación como cualquier factura de proveedor
select registrar_pago_emitido(current_date, 'transferencia', 7500, 'TR-COM', null, null,
         (select proveedor_id from comisiones_liquidaciones where id = :'liq1'), null, null) as pcom \gset
select aplicar_pago(:'pcom', jsonb_build_array(jsonb_build_object('factura_id', (select factura_id from comisiones_liquidaciones where id = :'liq1'), 'importe', 7500)));
select vendedor, pct_actual, cobrado, devengada, liquidado, pagado, pendiente_pago, a_liquidar
from v_comisiones_vendedores where vendedor_id = '00000000-0000-0000-0000-0000000000e1';
select estado from v_comisiones_liquidaciones where id = :'liq1';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- anular una liquidación pagada (debe fallar)'
select anular_liquidacion_comisiones(:'liq1');
rollback to savepoint s;
\echo '-- cambiar el vendedor de una factura ya liquidada (debe fallar)'
select asignar_vendedor_factura((select id from cc_movimientos where comprobante = 'C-1' and distribuidor_id = :'dc'), '00000000-0000-0000-0000-0000000000e2');
rollback to savepoint s;
\echo '-- liquidar sin nada cobrado (debe fallar)'
select liquidar_comisiones('00000000-0000-0000-0000-0000000000e2');
rollback to savepoint s;
\echo '-- la vendedora no puede liquidar (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select liquidar_comisiones('00000000-0000-0000-0000-0000000000e1');
rollback to savepoint s;
\set ON_ERROR_STOP 1
-- cada vendedor ve solo lo suyo; un distribuidor no ve nada
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select 'vendedora' as quien, (select count(*) from v_comisiones_facturas) as facturas, (select count(*) from v_comisiones_liquidaciones) as liquidaciones, (select count(*) from v_comisiones_vendedores) as vendedores;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e2';
select 'otro' as quien, (select count(*) from v_comisiones_facturas) as facturas, (select count(*) from v_comisiones_liquidaciones) as liquidaciones;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select 'distribuidor' as quien, (select count(*) from v_comisiones_facturas) as facturas, (select count(*) from comisiones_vendedores) as porcentajes;
rollback;

\echo '== 30. Revendedores directos: compran en firme, su stock no es de la red'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select lpi.producto_id as prod, lpi.lista_id as lista from lista_precio_items lpi
  join listas_precio l on l.id = lpi.lista_id where l.es_base order by lpi.producto_id limit 1 \gset
insert into distribuidores (razon_social, cuit, tipo, lista_precio_id)
values ('Vinoteca Directa SRL', '30-78888888-8', 'revendedor_directo', :'lista') returning id as rd \gset
select crear_pedido(:'rd', 'firme', current_date, null,
       jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', 12))) as ped \gset
select entregar_pedido(:'ped', current_date, 'D-0001-00000001');
-- la compra queda facturada y en su cuenta; el stock existe pero no es de la red
select (select count(*) from cc_movimientos where distribuidor_id = :'rd' and tipo = 'factura') as facturas,
       (select saldo > 0 from v_saldos where distribuidor_id = :'rd') as debe,
       (select sum(cantidad) from movimientos_stock where distribuidor_id = :'rd' and producto_id = :'prod') as stock_propio,
       (select count(*) from v_stock_detalle where distribuidor_id = :'rd') as en_stock_red,
       (select count(*) from v_rotacion where distribuidor_id = :'rd') as en_rotacion;
-- estadísticas por tipo
select (select sum(unidades) from est_facturacion(current_date, current_date, 'distribuidor', null, 'revendedor_directo') where clave = :'rd') as unidades_directo,
       (select count(*) from est_facturacion(current_date, current_date, 'distribuidor', null, 'distribuidor') where clave = :'rd') as en_distribuidores,
       (select count(*) from est_facturacion(current_date, current_date, 'distribuidor') where clave = :'rd') as en_todos,
       (select tipo from est_roi_distribuidores(current_date, current_date, 'revendedor_directo') where distribuidor_id = :'rd') as roi_tipo,
       (select count(*) from est_roi_distribuidores(current_date, current_date, 'distribuidor') where distribuidor_id = :'rd') as roi_en_distribuidores;
select (select entregas from est_movimientos(current_date, current_date, :'rd')) as entregas_directo,
       coalesce((select entregas from est_movimientos(current_date, current_date)), 0)
       = (select coalesce(sum(m.cantidad), 0) from movimientos_stock m join distribuidores d on d.id = m.distribuidor_id
          where m.fecha = current_date and m.tipo = 'entrega' and d.tipo = 'distribuidor') as red_sin_directos;
-- una devolución del revendedor directo funciona y genera nota de crédito
select aprobar_devolucion(crear_devolucion(:'rd', current_date, 'rotura',
       jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', 2, 'modalidad', 'firme'))));
select (select sum(cantidad) from movimientos_stock where distribuidor_id = :'rd' and producto_id = :'prod') as stock_despues_devolucion,
       (select count(*) from cc_movimientos where distribuidor_id = :'rd' and tipo = 'nota_credito') as notas_credito;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- pedido en consignación a un revendedor directo (debe fallar)'
select crear_pedido(:'rd', 'consignacion', current_date, null, jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', 6)));
rollback to savepoint s;
\echo '-- un revendedor directo registra una venta a cliente (debe fallar)'
select registrar_venta(:'rd', null, current_date, null, null, jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', 1)));
rollback to savepoint s;
\echo '-- pasar a revendedor directo un distribuidor con consignación (debe fallar)'
update distribuidores set tipo = 'revendedor_directo'
where id = (select distribuidor_id from v_stock where consignacion > 0 limit 1);
rollback to savepoint s;
\set ON_ERROR_STOP 1
-- un distribuidor sin consignación sí puede pasar a revendedor directo, y sale de la red
insert into distribuidores (razon_social, cuit) values ('Pasa a Directo SA', '30-77777777-7') returning id as pd \gset
update distribuidores set tipo = 'revendedor_directo' where id = :'pd' returning razon_social as cambiado, tipo;
rollback;

\echo '== 31. Portal de clientes: el cliente solo ve su catálogo (precios sugeridos), sus promos y sus compras'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000e', 'compras@vinotecapalermo.com.ar');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
select id as otro_cli from clientes where distribuidor_id <> :'cli_dist' limit 1 \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-00000000000e';
-- una promo para clientes de la red y una venta del distribuidor a la vinoteca (y otra a otro cliente)
insert into campanas (nombre, tipo, descuento_pct, desde, hasta, audiencia)
values ('Promo vinotecas', 'porcentaje', 50, current_date, current_date + 30, 'clientes_red') returning id as promo \gset
select registrar_venta(:'cli_dist', :'cli', current_date, 'B-0001-00000077', null,
       jsonb_build_array(jsonb_build_object('producto_id', p.id, 'cantidad', 1, 'precio_venta', 9999))) as venta_cli
from productos p join movimientos_stock m on m.producto_id = p.id and m.distribuidor_id = :'cli_dist' and m.modalidad = 'firme'
group by p.id having sum(m.cantidad) > 0 limit 1 \gset
select registrar_venta(d.distribuidor_id, d.id, current_date, 'B-0001-00000078', null,
       jsonb_build_array(jsonb_build_object('producto_id', p.id, 'cantidad', 1, 'precio_venta', 1111)))
from clientes d, productos p
where d.id = :'otro_cli' and exists (select 1 from movimientos_stock m where m.producto_id = p.id and m.distribuidor_id = d.distribuidor_id and m.modalidad = 'firme'
  group by m.producto_id having sum(m.cantidad) > 0) limit 1;
-- la promo para clientes NO se aplica en un pedido de un distribuidor a la bodega
select crear_pedido(:'cli_dist', 'firme', current_date, null,
       jsonb_build_array(jsonb_build_object('producto_id', (select producto_id from lista_precio_items limit 1), 'cantidad', 1))) as ped_promo \gset
select count(*) filter (where campana_id = :'promo') as items_con_promo_clientes from pedido_items where pedido_id = :'ped_promo';
-- lo esperado, calculado como administrador de la base
select count(*) as compras_esperadas from ventas v join venta_items vi on vi.venta_id = v.id where v.cliente_id = :'cli' and not v.anulada \gset
select count(*) as productos_esperados, sum(coalesce(lpi.precio_sugerido_mayorista, 0) + coalesce(lpi.precio_sugerido_publico, 0)) as suma_sugeridos
from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id join productos p on p.id = lpi.producto_id and p.activo
where d.id = :'cli_dist' \gset

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select mi_cliente() = :'cli' as soy_el_cliente, mi_distribuidor() is null as sin_distribuidor, es_interno() as interno, mi_rol() as rol;
select razon_social, distribuidor from portal_cliente();
select count(*) = :productos_esperados as catalogo_completo,
       sum(coalesce(precio_sugerido_mayorista, 0) + coalesce(precio_sugerido_publico, 0)) = :suma_sugeridos as son_los_sugeridos
from precios_cliente();
select nombre, descuento_pct from promos_cliente();
select count(*) = :compras_esperadas as todas_sus_compras, count(*) filter (where comprobante = 'B-0001-00000078') as de_otro_cliente,
       count(*) filter (where comprobante = 'B-0001-00000077') as la_nueva
from compras_cliente();
-- ninguna tabla ni vista le muestra datos (salvo su propio perfil)
do $$
declare r record; n bigint; visibles text := '';
begin
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
           where s.nspname = 'public' and c.relkind in ('r','v','m') order by 1 loop
    begin
      execute format('select count(*) from %I', r.relname) into n;
      if n > 0 then visibles := visibles || r.relname || '(' || n || ') '; end if;
    exception when others then null;  -- sin permiso: no ve nada
    end;
  end loop;
  raise notice 'Tablas y vistas con filas para el cliente: %', coalesce(nullif(visibles, ''), 'ninguna');
end $$;
-- ni las funciones de estadísticas, tablero o cashflow
select (select count(*) from est_facturacion(current_date - 3650, current_date, 'mes')) as est_facturacion,
       (select count(*) from est_roi_distribuidores(current_date - 3650, current_date)) as est_roi,
       (select count(*) from est_sellout(current_date - 3650, current_date, 'cliente')) as est_sellout,
       (select coalesce(sum(entregas), 0) from est_movimientos(current_date - 3650, current_date)) as est_movimientos;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el cliente consulta el tablero de deuda (debe fallar o no devolver nada)'
select count(*) from est_antiguedad_deuda('clientes');
rollback to savepoint s;
\echo '-- el cliente consulta el cashflow (debe fallar o no devolver nada)'
select count(*) from cashflow_movimientos(current_date + 90, 100, 0);
rollback to savepoint s;
\echo '-- el cliente carga una venta (debe fallar)'
insert into ventas (distribuidor_id, cliente_id, fecha) values (:'cli_dist', :'cli', current_date);
rollback to savepoint s;
\echo '-- el cliente carga un pedido a la bodega (debe fallar)'
insert into pedidos (distribuidor_id, modalidad, estado) values (:'cli_dist', 'firme', 'solicitado');
rollback to savepoint s;
\echo '-- el cliente se pide acceso para otro (debe fallar)'
insert into solicitudes_acceso (cliente_id, nombre, email) values (:'otro_cli', 'X', 'x@x.com');
rollback to savepoint s;
\echo '-- el cliente se cambia de cliente o de rol (no cambia nada)'
update perfiles set cliente_id = :'otro_cli', rol = 'admin' where id = auth.uid();
select rol, cliente_id = :'cli' as mismo_cliente from perfiles where id = auth.uid();
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- el distribuidor pide acceso para su cliente; no para el de otro distribuidor ni dos veces
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select mi_distribuidor() = :'cli_dist' as es_su_distribuidor \gset
\if :es_su_distribuidor
\else
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
\endif
insert into solicitudes_acceso (cliente_id, nombre, email) values (:'cli', 'Compras Palermo', ' Compras@VinotecaPalermo.com.ar ')
returning estado, email, distribuidor_id = :'cli_dist' as distribuidor_ok;
select count(*) as solicitudes_que_ve from solicitudes_acceso;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- pedir acceso para un cliente de otro distribuidor (debe fallar)'
insert into solicitudes_acceso (cliente_id, nombre, email) values (:'otro_cli', 'X', 'x@x.com');
rollback to savepoint s;
\echo '-- pedir acceso dos veces para el mismo cliente (debe fallar)'
insert into solicitudes_acceso (cliente_id, nombre, email) values (:'cli', 'Otra', 'otra@x.com');
rollback to savepoint s;
\echo '-- el distribuidor se aprueba la solicitud (no cambia nada)'
update solicitudes_acceso set estado = 'aprobada' where cliente_id = :'cli';
select estado from solicitudes_acceso where cliente_id = :'cli';
rollback to savepoint s;
\set ON_ERROR_STOP 1
-- el admin la rechaza con motivo (sin motivo falla)
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- rechazar sin motivo (debe fallar)'
update solicitudes_acceso set estado = 'rechazada' where cliente_id = :'cli';
rollback to savepoint s;
\set ON_ERROR_STOP 1
update solicitudes_acceso set estado = 'rechazada', motivo = 'Ya tiene usuario' where cliente_id = :'cli'
returning estado, resuelto_por is not null as resuelta_por_alguien, resuelto_en is not null as con_fecha;
-- un cliente dado de baja no ve nada
reset role;
update clientes set activo = false where id = :'cli';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select mi_cliente() is null as baja_sin_acceso, (select count(*) from precios_cliente()) as catalogo, (select count(*) from compras_cliente()) as compras;
rollback;

\echo '== 32. Pedidos de clientes: cliente envía → bodega revisa y deriva → distribuidor confirma y entrega (genera la venta una sola vez)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'pedidos@vinotecapalermo.com.ar');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-00000000000f';
select case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000b' else '00000000-0000-0000-0000-00000000000c' end as dist_user,
       case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000c' else '00000000-0000-0000-0000-00000000000b' end as otro_user \gset
-- un producto con stock en firme y en consignación (para probar que la entrega descuenta primero firme) y otro solo con firme
select ajustar_stock(:'cli_dist', (select id from productos where sku = 'TN-DES'), 'firme', 2, 'Prueba pedidos de clientes');
insert into productos (sku, nombre, marca) values ('FUERA-1', 'Producto fuera de lista', 'Prueba');
select producto_id as p1, stock_actual(:'cli_dist', producto_id, 'firme') as p1_firme, stock_actual(:'cli_dist', producto_id, 'consignacion') as p1_consig
from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id
where d.id = :'cli_dist' and stock_actual(:'cli_dist', producto_id, 'firme') > 0 and stock_actual(:'cli_dist', producto_id, 'consignacion') > 0
limit 1 \gset
select producto_id as p2 from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id
where d.id = :'cli_dist' and lpi.producto_id <> :'p1' and stock_actual(:'cli_dist', producto_id, 'firme') >= 2 limit 1 \gset
select id as p_fuera from productos where id not in (select lpi.producto_id from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id where d.id = :'cli_dist') limit 1 \gset
select count(*) as productos_fuera_de_lista from productos where id = :'p_fuera';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000f';
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', :p1_firme + 1),
                                              jsonb_build_object('producto_id', :'p2', 'cantidad', 1)),
                            'Entregar a la mañana', current_date + 2) as pc \gset
select estado, observaciones, (select count(*) from pedido_cliente_items where pedido_id = :'pc') as renglones,
       (select bool_and(precio_referencia is not distinct from (select precios_cliente.precio_sugerido_mayorista from precios_cliente() where precios_cliente.producto_id = i.producto_id))
        from pedido_cliente_items i where pedido_id = :'pc') as precio_es_el_sugerido
from pedidos_cliente where id = :'pc';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el cliente pide un producto fuera de su catálogo (debe fallar)'
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p_fuera', 'cantidad', 1)));
rollback to savepoint s;
\echo '-- el cliente deriva su propio pedido (debe fallar)'
select derivar_pedido_cliente(:'pc');
rollback to savepoint s;
\echo '-- el cliente escribe directo en la tabla (debe fallar)'
update pedidos_cliente set estado = 'entregado' where id = :'pc';
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- el distribuidor todavía no lo ve (la bodega no lo derivó)
set local request.jwt.claim.sub = :'dist_user';
select (select count(*) from pedidos_cliente) as dist_ve_antes_de_derivar, (select count(*) from pedido_cliente_items) as renglones_que_ve;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el distribuidor confirma un pedido no derivado (debe fallar)'
select confirmar_pedido_cliente(:'pc');
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- la bodega lo ve en alertas, ajusta cantidades y lo deriva
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select count(*) as alerta_sin_revisar from v_alertas where tipo = 'pedido_cliente_sin_revisar';
select editar_pedido_cliente(:'pc', jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', :p1_firme + 1),
                                                      jsonb_build_object('producto_id', :'p2', 'cantidad', 2)));
select derivar_pedido_cliente(:'pc', 'Lo entrega RDP el jueves');
select estado, derivado_en is not null as con_fecha, (select sum(cantidad) from pedido_cliente_items where pedido_id = :'pc') = :p1_firme + 3 as cantidades_editadas
from pedidos_cliente where id = :'pc';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- editar un pedido ya derivado (debe fallar)'
select editar_pedido_cliente(:'pc', jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 1)));
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- otro distribuidor no lo ve ni lo puede tocar
set local request.jwt.claim.sub = :'otro_user';
select count(*) as otro_dist_ve from pedidos_cliente;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- otro distribuidor confirma el pedido (debe fallar)'
select confirmar_pedido_cliente(:'pc');
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- su distribuidor lo ve, tiene la alerta y lo confirma con precio final
set local request.jwt.claim.sub = :'dist_user';
select (select count(*) from pedidos_cliente) as dist_ve, (select count(*) from v_alertas where tipo = 'pedido_cliente_sin_confirmar') as alerta_por_confirmar;
select confirmar_pedido_cliente(:'pc', jsonb_build_array(jsonb_build_object('item_id', (select id from pedido_cliente_items where pedido_id = :'pc' and producto_id = :'p1'), 'precio', 12345)));
select estado, (select string_agg(coalesce(precio_final::text, 'null'), ',' order by producto_id = :'p1' desc) from pedido_cliente_items where pedido_id = :'pc') as precios_finales,
       (select bool_and(precio_final = precio_referencia) from pedido_cliente_items where pedido_id = :'pc' and producto_id = :'p2') as sin_precio_toma_referencia
from pedidos_cliente where id = :'pc';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el cliente cancela un pedido confirmado (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000f';
select cancelar_pedido_cliente(:'pc');
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- entrega: genera la venta al cliente, primero firme y el resto de consignación
set local request.jwt.claim.sub = :'dist_user';
select entregar_pedido_cliente(:'pc', current_date, 'B-0001-00000500') as venta \gset
select estado, venta_id = :'venta' as venta_vinculada from pedidos_cliente where id = :'pc';
select vi.modalidad, sum(vi.cantidad) as unidades, min(vi.precio_venta) as precio
from venta_items vi join ventas v on v.id = vi.venta_id where v.id = :'venta' and vi.producto_id = :'p1' group by 1 order by 1;
reset role;
select stock_actual(:'cli_dist', :'p1', 'firme') as p1_firme_despues, stock_actual(:'cli_dist', :'p1', 'consignacion') = :p1_consig - 1 as consig_bajo_uno,
       (select cliente_id = :'cli' from ventas where id = :'venta') as venta_al_cliente;
set local role authenticated;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- entregar dos veces (debe fallar)'
select entregar_pedido_cliente(:'pc');
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- el cliente ve el pedido entregado y la compra
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000f';
select estado, nota_bodega from pedidos_cliente where id = :'pc';
select count(*) as renglones_en_mis_compras from compras_cliente() where comprobante = 'B-0001-00000500';
-- un pedido que el cliente cancela y otro que la bodega rechaza
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p2', 'cantidad', 1))) as pc2 \gset
select cancelar_pedido_cliente(:'pc2');
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p2', 'cantidad', 1))) as pc3 \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- rechazar sin motivo (debe fallar)'
select rechazar_pedido_cliente(:'pc3', ' ');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select rechazar_pedido_cliente(:'pc3', 'Producto discontinuado');
select numero is not null as numerado, estado, rechazado_por, motivo_rechazo from pedidos_cliente where id in (:'pc2', :'pc3') order by numero;
rollback;

\echo '== 33. Apoyo comercial y material descargable'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000010', 'apoyo@vinotecapalermo.com.ar');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
select id as otro_cli from clientes where distribuidor_id <> :'cli_dist' limit 1 \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-000000000010';
select case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000b' else '00000000-0000-0000-0000-00000000000c' end as dist_user,
       case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000c' else '00000000-0000-0000-0000-00000000000b' end as otro_user \gset
insert into recursos (titulo, tipo, url, visible_para) values
  ('Ficha Traje Negro Malbec', 'ficha_tecnica', 'https://example.com/ficha.pdf', 'todos'),
  ('Presentación de márgenes para distribuidores', 'presentacion', 'https://example.com/margenes.pdf', 'distribuidores'),
  ('Logo viejo', 'logo', 'https://example.com/logo.png', 'todos');
update recursos set activo = false where titulo = 'Logo viejo';

set local role authenticated;
-- el cliente pide una degustación (intenta elegir otro cliente, distribuidor y estado: la base lo corrige)
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000010';
insert into solicitudes_apoyo (tipo, descripcion, distribuidor_id, cliente_id, estado, respuesta)
values ('degustacion', 'Degustación el viernes a la noche', (select distribuidor_id from clientes where id = :'otro_cli'), :'cli', 'resuelta', 'trucho')
returning numero is not null as numerada, solicitado_por, distribuidor_id = :'cli_dist' as distribuidor_ok, estado, respuesta, id as sol_cli \gset
select solicitado_por, distribuidor_id = :'cli_dist' as distribuidor_ok, estado, respuesta is null as sin_respuesta from solicitudes_apoyo where id = :'sol_cli';
select count(*) as cliente_ve_solicitudes from solicitudes_apoyo;
select string_agg(titulo, ' | ' order by titulo) as cliente_ve_material from recursos;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el cliente pide para otro cliente (la base la pone a su nombre)'
insert into solicitudes_apoyo (tipo, descripcion, cliente_id) values ('otro', 'x', :'otro_cli') returning cliente_id = :'cli' as a_su_nombre;
rollback to savepoint s;
\echo '-- el cliente marca su solicitud resuelta (no cambia nada)'
update solicitudes_apoyo set estado = 'resuelta' where id = :'sol_cli';
select estado from solicitudes_apoyo where id = :'sol_cli';
rollback to savepoint s;
\echo '-- el cliente lee notas internas (no ve nada)'
select count(*) from solicitudes_apoyo_notas;
rollback to savepoint s;
\echo '-- el cliente sube material (debe fallar)'
insert into recursos (titulo, url) values ('x', 'https://x.com');
rollback to savepoint s;
\set ON_ERROR_STOP 1

-- el distribuidor ve la del cliente, pide material POP para su cliente, y no puede pedir para el de otro
set local request.jwt.claim.sub = :'dist_user';
insert into solicitudes_apoyo (tipo, descripcion, cliente_id) values ('material_pop', 'Exhibidor para la vinoteca', :'cli')
returning solicitado_por, distribuidor_id = :'cli_dist' as distribuidor_ok, estado;
select count(*) as dist_ve_solicitudes, count(*) filter (where solicitado_por = 'cliente') as de_su_cliente from solicitudes_apoyo;
select count(*) as dist_ve_material from recursos;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el distribuidor pide para un cliente de otro distribuidor (debe fallar)'
insert into solicitudes_apoyo (tipo, descripcion, cliente_id) values ('otro', 'x', :'otro_cli');
rollback to savepoint s;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub = :'otro_user';
select count(*) as otro_dist_ve from solicitudes_apoyo;

-- la bodega la ve en alertas, la atiende, anota internamente y registra el gasto
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select count(*) as alertas_apoyo from v_alertas where tipo = 'apoyo_nuevo';
update solicitudes_apoyo set estado = 'en_curso', responsable_id = auth.uid() where id = :'sol_cli';
insert into solicitudes_apoyo_notas (solicitud_id, notas) values (:'sol_cli', 'Llevar 2 cajas de Traje Negro');
select registrar_gasto_apoyo(:'sol_cli', 45000, current_date, null) is not null as gasto_registrado;
select g.categoria, g.importe, g.distribuidor_id = :'cli_dist' as imputado_al_distribuidor
from gastos_comerciales g join solicitudes_apoyo s on s.gasto_id = g.id where s.id = :'sol_cli';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- registrar el gasto dos veces (debe fallar)'
select registrar_gasto_apoyo(:'sol_cli', 1000);
rollback to savepoint s;
\echo '-- rechazar sin respuesta (debe fallar)'
update solicitudes_apoyo set estado = 'rechazada' where solicitado_por = 'distribuidor';
rollback to savepoint s;
\set ON_ERROR_STOP 1
update solicitudes_apoyo set estado = 'resuelta', respuesta = 'Confirmada para el viernes 20 h' where id = :'sol_cli'
returning estado, resuelto_en is not null as con_fecha;
-- el cliente ve la respuesta pero no las notas internas
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000010';
select estado, respuesta, gasto_id is not null as tiene_gasto from solicitudes_apoyo where id = :'sol_cli';
rollback;

\echo '== 34. Avisos por email: se encolan al cambiar de estado, sin el autor, respetando la baja y escapando el texto'
begin;
set constraints all immediate;  -- los triggers de avisos son diferidos: acá corren al final de cada sentencia
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000011', 'avisos@vinotecapalermo.com.ar');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-000000000011';
select case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000b' else '00000000-0000-0000-0000-00000000000c' end as dist_user \gset
select lpi.producto_id as p1 from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id where d.id = :'cli_dist' limit 1 \gset

-- desactivados: no se encola nada
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 1))) as pc0 \gset
reset role;
select count(*) as avisos_desactivados from avisos;

update config_avisos set activo = true;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 3)), 'Tocar timbre <script>alert(1)</script>') as pc \gset
select count(*) as cliente_ve_avisos from avisos;
reset role;
select tipo, count(*) as cant, bool_and(p.rol in ('admin','vendedor')) as solo_internos,
       bool_and(a.html like '%&lt;script&gt;%' and a.html not like '%<script>%') as texto_escapado,
       bool_and(a.html like '%/pedidos-clientes/' || :'pc' || '%') as con_link
from avisos a join perfiles p on p.id = a.perfil_id where referencia_id = :'pc' group by tipo;

-- la bodega lo deriva: avisa al distribuidor y al cliente, no al admin que lo hizo
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select derivar_pedido_cliente(:'pc', 'Lo entrega el jueves');
reset role;
select string_agg(p.rol::text, ',' order by p.rol::text) as derivado_avisa_a,
       bool_or(a.perfil_id = '00000000-0000-0000-0000-00000000000a') as avisa_al_autor
from avisos a join perfiles p on p.id = a.perfil_id where referencia_id = :'pc' and tipo = 'pedido_cliente_derivado';

-- 48 h sin confirmar: un solo recordatorio
update pedidos_cliente set derivado_en = now() - interval '3 days' where id = :'pc';
select recordar_pedidos_cliente() > 0 as recordo, recordar_pedidos_cliente() as la_segunda_vez;

-- el distribuidor confirma: al cliente le llega con el total
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
select confirmar_pedido_cliente(:'pc', jsonb_build_array(jsonb_build_object('item_id', (select id from pedido_cliente_items where pedido_id = :'pc'), 'precio', 1000)));
reset role;
select count(*) as confirmado_al_cliente, bool_and(html like '%Total%') as con_total
from avisos where referencia_id = :'pc' and tipo = 'pedido_cliente_confirmado' and perfil_id = '00000000-0000-0000-0000-000000000011';

-- el cliente se da de baja: el rechazo de otro pedido no le llega
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
select cambiar_recibe_avisos(false);
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select rechazar_pedido_cliente(:'pc0', 'Sin stock');
reset role;
select count(*) as rechazo_al_cliente_dado_de_baja from avisos where referencia_id = :'pc0' and tipo = 'pedido_cliente_rechazado';

-- apoyo comercial, pedido y pago del distribuidor avisan a la bodega
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
insert into solicitudes_apoyo (tipo, descripcion) values ('degustacion', 'Degustación en el local');
insert into pagos (distribuidor_id, importe, medio) values (:'cli_dist', 5000, 'transferencia');
reset role;
select tipo, count(*) from avisos where tipo in ('apoyo_nuevo','pago_informado') group by tipo order by tipo;

-- solo el admin ve y configura; nadie dispara el envío desde la app
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select (estado_avisos()->>'pendientes')::int > 0 as admin_ve_pendientes, count(*) > 0 as admin_lee_avisos from avisos;
select probar_avisos() as prueba_encolada;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- configurar el remitente sin email (debe fallar)'
select configurar_avisos(false, 'Descomunal', null, 'https://x.com');
rollback to savepoint s;
\echo '-- activar sin API key (debe fallar)'
select configurar_avisos(true, 'Descomunal <avisos@x.com>', null, 'https://x.com');
rollback to savepoint s;
set local request.jwt.claim.sub = :'dist_user';
\echo '-- el distribuidor ve la configuración (debe fallar)'
select estado_avisos();
rollback to savepoint s;
\echo '-- el distribuidor dispara el envío (debe fallar)'
select enviar_avisos();
rollback to savepoint s;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub = :'dist_user';
select count(*) as distribuidor_lee_avisos from avisos;
reset role;
select enviar_avisos() as enviados_sin_pg_net;
rollback;

\echo '== 35. Auditoría de seguridad: sin sesión no hay permisos; el % de comisión solo lo ven el admin y el propio vendedor'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e2', 'vende2@descomunal.com');
update perfiles set rol = 'vendedor' where id = '00000000-0000-0000-0000-0000000000e2';
insert into comisiones_vendedores (vendedor_id, vigente_desde, pct) values ('00000000-0000-0000-0000-0000000000e2', '2000-01-01', 7);
select count(*) as permisos_de_anon_sobre_tablas from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public';
select count(*) as funciones_ejecutables_por_anon from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pct_comision('00000000-0000-0000-0000-0000000000e2', current_date) as distribuidor_ve_pct;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e2';
select pct_comision('00000000-0000-0000-0000-0000000000e2', current_date) as vendedor_ve_el_suyo;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pct_comision('00000000-0000-0000-0000-0000000000e2', current_date) as admin_lo_ve;
-- un usuario recién registrado (rol pendiente) no ve ninguna fila de ninguna tabla ni vista
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e3', 'intruso@x.com');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e3';
do $$
declare t text; n bigint; ve text := '';
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v') order by 1 loop
    begin
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then ve := ve || t || '(' || n || ') '; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'pendiente ve: %', coalesce(nullif(ve, ''), 'nada');
end $$;
rollback;

\echo '== 36. Solicitudes de acceso desde el login: solo el servidor las crea, solo los admin las ven y les llega el aviso'
begin;
update config_avisos set activo = true;
select email as email_existente from perfiles where email is not null limit 1 \gset
select has_function_privilege('anon', 'registrar_solicitud_registro(text,text,text,text,text,text,text,text,text)', 'execute') as anon_puede_pedir,
       has_function_privilege('authenticated', 'registrar_solicitud_registro(text,text,text,text,text,text,text,text,text)', 'execute') as usuario_puede_pedir,
       has_function_privilege('service_role', 'registrar_solicitud_registro(text,text,text,text,text,text,text,text,text)', 'execute') as servidor_puede_pedir;
set local role service_role;
select registrar_solicitud_registro('Ana Pérez', ' Ana@Vinoteca.com ', '351 555', 'Vinoteca <b>Ana</b>', null, 'Córdoba', 'distribuidor', null, 'Quiero vender sus vinos');
-- repetida, o de un email que ya tiene usuario: responde igual y no guarda nada
select registrar_solicitud_registro('Ana otra vez', 'ana@vinoteca.com', null, null, null, null, 'cliente', null, null) as repetida_responde_igual;
select registrar_solicitud_registro('Ya existe', :'email_existente', null, null, null, null, 'otro', null, null) as existente_responde_igual;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- email inválido (debe fallar)'
select registrar_solicitud_registro('Pepe', 'no-es-email', null, null, null, null, 'otro', null, null);
rollback to savepoint s;
\set ON_ERROR_STOP 1
reset role;
set constraints all immediate;
select count(*) as solicitudes_guardadas, min(email) as email_normalizado from solicitudes_registro;
select count(*) as avisos_a_admins, bool_and(html like '%Vinoteca &lt;b&gt;Ana&lt;/b&gt;%') as html_escapado
  from avisos where tipo = 'registro_solicitado';
\set ON_ERROR_STOP 0
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
savepoint s;
\echo '-- un usuario común crea la solicitud (debe fallar)'
select registrar_solicitud_registro('X', 'x@x.com', null, null, null, null, 'otro', null, null);
rollback to savepoint s;
set local request.jwt.claim.sub = :'dist_user';
\echo '-- un usuario común la inserta directo (debe fallar)'
insert into solicitudes_registro (nombre, email) values ('X', 'x@x.com');
rollback to savepoint s;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo '-- el admin la descarta sin motivo (debe fallar)'
update solicitudes_registro set estado = 'descartada';
rollback to savepoint s;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo '-- el admin cambia los datos que mandó la persona (debe fallar)'
update solicitudes_registro set email = 'otro@x.com';
rollback to savepoint s;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub = :'dist_user';
select count(*) as distribuidor_ve_solicitudes from solicitudes_registro;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select count(*) as admin_ve_solicitudes from solicitudes_registro;
update solicitudes_registro set estado = 'descartada', motivo = 'Zona cubierta';
select estado, resuelto_por is not null as sellado from solicitudes_registro;
rollback;

\echo '== 37. Reasignar un cliente a otro distribuidor: solo la bodega, sin pedidos derivados abiertos; los enviados lo siguen'
begin;
select c.id as cli37, c.distribuidor_id as dist37_ant, (select id from distribuidores d where d.id <> c.distribuidor_id and d.tipo = 'distribuidor' order by razon_social limit 1) as dist37_nuevo
  from clientes c join distribuidores d on d.id = c.distribuidor_id where d.tipo = 'distribuidor' order by c.razon_social limit 1 \gset
insert into pedidos_cliente (cliente_id, distribuidor_id, estado) values (:'cli37', :'dist37_ant', 'enviado');
select (select count(*) from ventas where cliente_id = :'cli37') as ventas_antes;
-- el distribuidor intenta pasarlo: forzar_distribuidor lo deja en el suyo (o RLS no lo deja ver)
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
update clientes set distribuidor_id = :'dist37_nuevo' where id = :'cli37';
reset role;
select distribuidor_id = :'dist37_ant' as distribuidor_no_pudo_moverlo from clientes where id = :'cli37';
-- con un pedido derivado abierto no se puede
update pedidos_cliente set estado = 'derivado', derivado_en = now() where cliente_id = :'cli37';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- reasignar con un pedido derivado sin entregar (debe fallar)'
update clientes set distribuidor_id = :'dist37_nuevo' where id = :'cli37';
rollback to savepoint s;
\set ON_ERROR_STOP 1
reset role;
update pedidos_cliente set estado = 'enviado', derivado_en = null where cliente_id = :'cli37';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update clientes set distribuidor_id = :'dist37_nuevo' where id = :'cli37';
reset role;
select c.distribuidor_id = :'dist37_nuevo' as cliente_reasignado,
       (select bool_and(distribuidor_id = :'dist37_nuevo') from pedidos_cliente where cliente_id = :'cli37') as pedido_enviado_lo_sigue,
       (select count(*) from ventas where cliente_id = :'cli37' and distribuidor_id = :'dist37_ant') as ventas_quedan_con_el_anterior
  from clientes c where c.id = :'cli37';
rollback;

\echo '== 38. Comprobante del pago: el distribuidor solo adjunta archivos de su carpeta'
begin;
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
insert into pagos (distribuidor_id, importe, comprobante_archivo) values (mi_distribuidor(), 1000, :'dist_user' || '/abc.jpg');
select count(*) as pago_con_comprobante from pagos where comprobante_archivo = :'dist_user' || '/abc.jpg';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- adjuntar un archivo de otra carpeta (debe fallar)'
insert into pagos (distribuidor_id, importe, comprobante_archivo) values (mi_distribuidor(), 1000, '00000000-0000-0000-0000-00000000000a/x.jpg');
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 39. Bonificación 11 + 1: el mínimo es 12 (incluye la sin cargo); 11 no bonifica, 12 paga 11, 25 paga 23'
begin;
update campanas set activa = false;
insert into campanas (nombre, tipo, compra_unidades, bonifica_unidades, desde, hasta) values ('Prueba 11+1', 'bonificacion', 11, 1, current_date - 1, current_date + 1);
select d.id as dist39, i.producto_id as prod39 from distribuidores d join lista_precio_items i on i.lista_id = d.lista_precio_id
 where d.tipo = 'distribuidor' order by d.razon_social, i.producto_id limit 1 \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select crear_pedido(:'dist39', 'firme', current_date, null,
  jsonb_build_array(jsonb_build_object('producto_id', :'prod39', 'cantidad', 11))) as ped11 \gset
select crear_pedido(:'dist39', 'firme', current_date, null,
  jsonb_build_array(jsonb_build_object('producto_id', :'prod39', 'cantidad', 12))) as ped12 \gset
select crear_pedido(:'dist39', 'firme', current_date, null,
  jsonb_build_array(jsonb_build_object('producto_id', :'prod39', 'cantidad', 25))) as ped25 \gset
select (select cantidad || ' pagas + ' || bonificadas || ' sin cargo' from pedido_items where pedido_id = :'ped11') as pide_11,
       (select cantidad || ' pagas + ' || bonificadas || ' sin cargo' from pedido_items where pedido_id = :'ped12') as pide_12,
       (select cantidad || ' pagas + ' || bonificadas || ' sin cargo' from pedido_items where pedido_id = :'ped25') as pide_25;
-- un UPDATE que no toca la cantidad no pierde la bonificación
update pedido_items set precio_lista = precio_lista where pedido_id = :'ped12';
select cantidad || ' pagas + ' || bonificadas || ' sin cargo' as pide_12_tras_update from pedido_items where pedido_id = :'ped12';
rollback;

\echo '== 40. Categorías de insumos editables: la nueva guarda "otro" en el enum, el enum de la app anterior se traduce, el distribuidor no las ve'
begin;
select count(*) as insumos_sin_categoria from insumos where categoria_id is null;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into categorias_insumo (nombre) values ('  Estuche ') returning nombre as nueva \gset
update categorias_insumo set nombre = 'Estuche de madera' where nombre = 'Estuche';
insert into insumos (codigo, nombre, categoria_id) values ('PR40', 'Prueba 40', (select id from categorias_insumo where nombre = 'Estuche de madera'));
select categoria as enum_con_categoria_nueva from insumos where codigo = 'PR40';
update insumos set categoria = 'botella' where codigo = 'PR40';
select c.nombre as tras_cambio_de_enum from insumos i join categorias_insumo c on c.id = i.categoria_id where i.codigo = 'PR40';
insert into insumos (codigo, nombre, categoria) values ('PR40B', 'Prueba 40 B', 'caja');
select c.nombre as alta_app_anterior from insumos i join categorias_insumo c on c.id = i.categoria_id where i.codigo = 'PR40B';
select count(*) as vista_con_categoria_id from v_stock_insumos where categoria_id is not null and codigo like 'PR40%';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- nombre repetido (debe fallar)'
insert into categorias_insumo (nombre) values ('botella');
rollback to savepoint s;
\echo '-- cambiar la clave (debe fallar)'
update categorias_insumo set clave = 'caja' where clave = 'tapa';
rollback to savepoint s;
\echo '-- borrar una categoría (debe fallar: sin permiso)'
delete from categorias_insumo where clave = 'tapa';
rollback to savepoint s;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as distribuidor_ve_categorias from categorias_insumo;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el distribuidor crea una categoría (debe fallar)'
insert into categorias_insumo (nombre) values ('Hackeo');
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 41. Tareas del CRM en alertas: vencidas y de hoy, mías o sin responsable; el distribuidor no las ve'
begin;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into crm_cuentas (nombre, tipo) values ('Vinoteca Prueba 41', 'cliente_directo') returning id as cta41 \gset
insert into crm_actividades (cuenta_id, tipo, fecha, descripcion, pendiente, responsable_id) values
  (:'cta41', 'llamada', current_date - 2, 'Llamar por la propuesta', true, '00000000-0000-0000-0000-00000000000a'),
  (:'cta41', 'visita', current_date, 'Visitar con muestras', true, null),
  (:'cta41', 'email', current_date + 3, 'Mandar lista (futura, no aparece)', true, '00000000-0000-0000-0000-00000000000a'),
  (:'cta41', 'llamada', current_date - 1, 'De otro responsable (no aparece)', true, '00000000-0000-0000-0000-00000000000b'),
  (:'cta41', 'llamada', current_date - 1, 'Ya hecha (no aparece)', false, '00000000-0000-0000-0000-00000000000a');
select severidad, mensaje, enlace like '/crm/cuentas/%' as con_enlace from v_alertas where tipo = 'crm_tarea' order by severidad, mensaje;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as distribuidor_ve_tareas_crm from v_alertas where tipo = 'crm_tarea';
rollback;

\echo '== 42. Listas de clientes por distribuidor, historiales de precios, de listas asignadas y de costos'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000042', 'cliente42@prueba.com');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-000000000042';
select case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000b' else '00000000-0000-0000-0000-00000000000c' end as dist_user,
       case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000c' else '00000000-0000-0000-0000-00000000000b' end as otro_user \gset
select lpi.producto_id as p1, lpi.lista_id as lista_dist from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id
 where d.id = :'cli_dist' order by lpi.producto_id limit 1 \gset
select lpi.producto_id as p2 from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id
 where d.id = :'cli_dist' and lpi.producto_id <> :'p1' order by lpi.producto_id limit 1 \gset

\echo '-- el distribuidor arma su lista "Vinotecas" (se le fija su distribuidor aunque mande otro)'
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
insert into listas_cliente (distribuidor_id, nombre) values ((select id from distribuidores where id <> :'cli_dist' limit 1), ' Vinotecas ')
  returning id as lc, distribuidor_id = :'cli_dist' as quedo_en_su_distribuidor, nombre \gset
select :'quedo_en_su_distribuidor' as quedo_en_su_distribuidor, :'nombre' as nombre;
insert into lista_cliente_items (lista_id, producto_id, precio) values (:'lc', :'p1', 1000), (:'lc', :'p2', 2000);
update lista_cliente_items set precio = 1100 where lista_id = :'lc' and producto_id = :'p1';
update lista_cliente_items set precio = 1100 where lista_id = :'lc' and producto_id = :'p1';  -- sin cambio: no registra
delete from lista_cliente_items where lista_id = :'lc' and producto_id = :'p2';
select string_agg(accion || coalesce(' ' || precio_anterior, '') || coalesce(' → ' || precio_nuevo, ''), ', ' order by fecha, accion) as historial_lista
from historial_lista_cliente_items where lista_id = :'lc';
update clientes set lista_cliente_id = :'lc' where id = :'cli';
select entidad, nombre_anterior, nombre_nuevo from historial_listas_asignadas where cliente_id = :'cli';

\echo '-- el otro distribuidor no ve la lista ni su historial'
set local request.jwt.claim.sub = :'otro_user';
select (select count(*) from listas_cliente where id = :'lc') as ve_lista, (select count(*) from historial_lista_cliente_items where lista_id = :'lc') as ve_historial,
       (select count(*) from historial_listas_asignadas where cliente_id = :'cli') as ve_asignacion;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el otro distribuidor asigna esa lista a un cliente suyo (debe fallar)'
update clientes set lista_cliente_id = :'lc' where distribuidor_id = mi_distribuidor();
rollback to savepoint s;
\echo '-- el distribuidor escribe en el historial (debe fallar)'
insert into historial_lista_cliente_items (lista_id, producto_id, accion) values (:'lc', :'p1', 'alta');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el cliente: su catálogo trae el precio de su lista y el pedido lo propone'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000042';
select precio_lista as precio_lista_p1 from precios_cliente() where producto_id = :'p1';
select count(*) filter (where precio_lista is null) as sin_precio_de_lista from precios_cliente();
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 1), jsonb_build_object('producto_id', :'p2', 'cantidad', 1)), null, null) as pc42 \gset
reset role;
select (select precio_referencia from pedido_cliente_items where pedido_id = :'pc42' and producto_id = :'p1') as propuesto_de_lista,
       (select precio_referencia = (select precio_sugerido_mayorista from lista_precio_items where lista_id = :'lista_dist' and producto_id = :'p2')
          from pedido_cliente_items where pedido_id = :'pc42' and producto_id = :'p2') as sin_lista_usa_mayorista;

\echo '-- lista a una fecha (se corren las fechas del historial para simular días anteriores)'
update historial_lista_cliente_items set fecha = now() - case accion when 'alta' then interval '10 days' when 'cambio' then interval '5 days' else interval '1 day' end where lista_id = :'lc';
select (select count(*) from precios_lista_cliente_a_fecha(:'lc', current_date - 20)) as hace_20_dias,
       (select string_agg(precio::text, ',' order by precio) from precios_lista_cliente_a_fecha(:'lc', current_date - 7)) as hace_7_dias,
       (select string_agg(precio::text, ',' order by precio) from precios_lista_cliente_a_fecha(:'lc', current_date - 3)) as hace_3_dias,
       (select string_agg(precio::text, ',' order by precio) from precios_lista_cliente_a_fecha(:'lc', current_date)) as hoy;

\echo '-- lista de distribuidores: el historial guarda los tres precios y se reconstruye a una fecha'
select precio_distribuidor as pd_antes from lista_precio_items where lista_id = :'lista_dist' and producto_id = :'p1' \gset
update lista_precio_items set precio_distribuidor = precio_distribuidor + 100, precio_sugerido_mayorista = 7777 where lista_id = :'lista_dist' and producto_id = :'p1';
select accion, precio_nuevo - precio_anterior as suba, mayorista_nuevo from historial_precios where lista_id = :'lista_dist' and producto_id = :'p1' order by fecha desc limit 1;
select (select precio_sugerido_mayorista from precios_lista_a_fecha(:'lista_dist', current_date) where producto_id = :'p1') as hoy_mayorista,
       (select precio_distribuidor from precios_lista_a_fecha(:'lista_dist', current_date - 1) where producto_id = :'p1')
         is not distinct from (select case when accion = 'alta' then null else precio_anterior end from historial_precios where lista_id = :'lista_dist' and producto_id = :'p1' order by fecha, id limit 1) as ayer_precio_anterior;

\echo '-- qué lista tuvo el distribuidor'
update distribuidores set lista_precio_id = null where id = :'cli_dist';
update distribuidores set lista_precio_id = :'lista_dist' where id = :'cli_dist';
select count(*) as cambios_de_lista_del_distribuidor from historial_listas_asignadas where entidad = 'distribuidor' and distribuidor_id = :'cli_dist';

\echo '-- si el cliente pasa a otro distribuidor pierde la lista (era del anterior)'
update pedidos_cliente set estado = 'cancelado' where id = :'pc42';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update clientes set distribuidor_id = (select id from distribuidores where id <> :'cli_dist' and tipo = 'distribuidor' limit 1) where id = :'cli';
select lista_cliente_id is null as sin_lista_tras_reasignar from clientes where id = :'cli';

\echo '-- costos: cada cambio queda con su detalle'
select id as prod42 from productos where activo order by sku limit 1 \gset
insert into costo_componentes (producto_id, concepto, importe) values (:'prod42', 'Prueba 42 fasón', 10), (:'prod42', 'Prueba 42 flete', 5);
select jsonb_array_length(componentes) >= 2 as detalle_guardado, componentes @> '[{"concepto":"Prueba 42 fasón"}]' as con_fason
from historial_costos_productos where producto_id = :'prod42' order by fecha desc limit 1;
insert into insumos (codigo, nombre) values ('PR42', 'Insumo 42') returning id as ins42 \gset
insert into historial_costos_insumos (insumo_id, vigente_desde, costo) values (:'ins42', current_date, 10);
update historial_costos_insumos set costo = 12 where insumo_id = :'ins42';
select string_agg(accion || ' ' || coalesce(costo_anterior::text, '-') || ' → ' || coalesce(costo_nuevo::text, '-'), ', ' order by fecha, accion) as cambios_insumo,
       bool_and(cambiado_por = '00000000-0000-0000-0000-00000000000a') as con_autor
from cambios_costos_insumos where insumo_id = :'ins42';
set local request.jwt.claim.sub = :'dist_user';
select (select count(*) from historial_costos_productos) as dist_ve_costos, (select count(*) from cambios_costos_insumos) as dist_ve_costos_insumos;
rollback;

\echo '== 43. Avisos de listas: asignación automática y botón "Avisar cambios" (un email con todo, sin costo ni nombre de lista al cliente)'
begin;
update config_avisos set activo = true;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000043', 'cliente43@prueba.com');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-000000000043';
select case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000b' else '00000000-0000-0000-0000-00000000000c' end as dist_user,
       case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000c' else '00000000-0000-0000-0000-00000000000b' end as otro_user \gset
select lpi.producto_id as p1, lpi.lista_id as lista_dist from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id
 where d.id = :'cli_dist' order by lpi.producto_id limit 1 \gset
select lpi.producto_id as p2 from lista_precio_items lpi join distribuidores d on d.lista_precio_id = lpi.lista_id
 where d.id = :'cli_dist' and lpi.producto_id <> :'p1' order by lpi.producto_id limit 1 \gset
delete from avisos;

\echo '-- el distribuidor arma la lista "Chinos <b>" y se la asigna al cliente: aviso automático al cliente, sin el nombre de la lista'
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
insert into listas_cliente (distribuidor_id, nombre) values (:'cli_dist', 'Chinos <b>') returning id as lc \gset
insert into lista_cliente_items (lista_id, producto_id, precio, precio_publico) values (:'lc', :'p1', 1000, 1500), (:'lc', :'p2', 2000, null);
update clientes set lista_cliente_id = :'lc' where id = :'cli';
reset role;
select tipo, count(*) as cant, bool_and(perfil_id = '00000000-0000-0000-0000-000000000043') as al_cliente,
       bool_and(html not like '%Chinos%') as sin_nombre_de_lista, bool_and(html like '%/cliente/catalogo%') as con_link
from avisos group by tipo;

\echo '-- cambios: se juntan por producto desde el último aviso (simulamos días con las fechas)'
update historial_lista_cliente_items set fecha = now() - interval '3 days' where lista_id = :'lc';
update listas_cliente set avisado_hasta = now() - interval '2 days' where id = :'lc';  -- el alta ya estaba avisada
update lista_cliente_items set precio = 1100 where lista_id = :'lc' and producto_id = :'p1';
update historial_lista_cliente_items set fecha = now() - interval '1 day' where lista_id = :'lc' and accion = 'cambio';
update lista_cliente_items set precio = 1200 where lista_id = :'lc' and producto_id = :'p1';
delete from lista_cliente_items where lista_id = :'lc' and producto_id = :'p2';
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
select accion, precio_anterior, precio_nuevo from cambios_sin_avisar_lista_cliente(:'lc') order by accion;

\echo '-- el otro distribuidor no ve los cambios ni puede avisar'
set local request.jwt.claim.sub = :'otro_user';
select count(*) as otro_ve_cambios from cambios_sin_avisar_lista_cliente(:'lc');
\set ON_ERROR_STOP 0
savepoint s;
select avisar_cambios_lista_cliente(:'lc');
rollback to savepoint s;
\echo '-- el cliente no puede avisar (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000043';
select avisar_cambios_lista_cliente(:'lc');
rollback to savepoint s;
\echo '-- el distribuidor no puede avisar la lista de la bodega (debe fallar)'
set local request.jwt.claim.sub = :'dist_user';
select avisar_cambios_lista(:'lista_dist');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el distribuidor avisa: un solo email al cliente con los dos productos, el mensaje escapado, sin costo'
set local request.jwt.claim.sub = :'dist_user';
select avisar_cambios_lista_cliente(:'lc', 'Rigen desde el <i>lunes</i>') as emails;
reset role;
select count(*) as cant, bool_and(perfil_id = '00000000-0000-0000-0000-000000000043') as al_cliente,
       bool_and(html like '%Ya no está%' and html like '%+20.0%%') as con_cambios,
       bool_and(html like '%&lt;i&gt;lunes%' and html not like '%<i>lunes%') as mensaje_escapado,
       bool_and(html not like '%Chinos%') as sin_nombre_de_lista
from avisos where tipo = 'lista_cliente_cambio';
select avisado_hasta is not null as marcada from listas_cliente where id = :'lc';
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- avisar de nuevo sin cambios nuevos (debe fallar)'
update listas_cliente set avisado_hasta = now() + interval '1 second' where id = :'lc';
select avisar_cambios_lista_cliente(:'lc');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- lista de la bodega: la bodega avisa a los distribuidores que la tienen'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update listas_precio set avisado_hasta = now() - interval '1 day' where id = :'lista_dist';
update historial_precios set fecha = now() - interval '2 days' where lista_id = :'lista_dist';
update lista_precio_items set precio_distribuidor = precio_distribuidor * 1.1 where lista_id = :'lista_dist' and producto_id = :'p1';
select count(*) as cambios_bodega from cambios_sin_avisar_lista(:'lista_dist');
select avisar_cambios_lista(:'lista_dist', null) > 0 as encolo;
reset role;
select bool_and(p.rol = 'distribuidor' and p.distribuidor_id in (select id from distribuidores where lista_precio_id = :'lista_dist')) as solo_distribuidores_de_la_lista,
       bool_and(a.html like '%/listas%') as con_link
from avisos a join perfiles p on p.id = a.perfil_id where a.tipo = 'lista_precios_cambio';

\echo '-- asignar otra lista a un distribuidor avisa a sus usuarios'
update distribuidores set lista_precio_id = null where id = :'cli_dist';
update distribuidores set lista_precio_id = :'lista_dist' where id = :'cli_dist';
select count(*) as avisos_asignacion_dist, bool_and(p.distribuidor_id = :'cli_dist') as a_ese_distribuidor
from avisos a join perfiles p on p.id = a.perfil_id where a.tipo = 'lista_precios_asignada';

\echo '-- con los avisos desactivados el botón avisa el motivo (debe fallar)'
update config_avisos set activo = false;
\set ON_ERROR_STOP 0
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select avisar_cambios_lista(:'lista_dist');
\set ON_ERROR_STOP 1
rollback;

\echo '== 44. Modelos de listas: la bodega los define, el distribuidor arma su lista desde un modelo'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000044', 'cliente44@prueba.com');
select id as cli, distribuidor_id as cli_dist from clientes where razon_social = 'Vinoteca Palermo' \gset
update perfiles set rol = 'cliente', cliente_id = :'cli' where id = '00000000-0000-0000-0000-000000000044';
select case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000b' else '00000000-0000-0000-0000-00000000000c' end as dist_user,
       case when (select distribuidor_id from perfiles where id = '00000000-0000-0000-0000-00000000000b') = :'cli_dist'
            then '00000000-0000-0000-0000-00000000000c' else '00000000-0000-0000-0000-00000000000b' end as otro_user \gset
select lpi.producto_id as p1, lpi.lista_id as lista_dist, lpi.precio_sugerido_mayorista as may1 from lista_precio_items lpi
  join distribuidores d on d.lista_precio_id = lpi.lista_id
 where d.id = :'cli_dist' and lpi.precio_sugerido_mayorista is not null order by lpi.producto_id limit 1 \gset

\echo '-- la bodega crea el modelo "Vinotecas" (+5%, redondeo $10)'
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into modelos_lista_cliente (nombre, pct, redondeo) values ('  Vinotecas ', 5, 10) returning id as mod, nombre \gset
insert into modelos_lista_cliente (nombre, base, pct, redondeo, activo) values ('Viejo', 'publico', -10, 1, false) returning id as mod_inactivo \gset

\echo '-- el distribuidor ve solo los activos; el cliente no ve ninguno'
set local request.jwt.claim.sub = :'dist_user';
select count(*) as dist_ve_modelos from modelos_lista_cliente;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000044';
select count(*) as cliente_ve_modelos from modelos_lista_cliente;

\echo '-- el distribuidor arma su lista desde el modelo'
set local request.jwt.claim.sub = :'dist_user';
insert into listas_cliente (distribuidor_id, nombre) values (:'cli_dist', 'Mis vinotecas') returning id as lc \gset
select aplicar_modelo_lista(:'lc', :'mod') = (select count(*) from lista_precio_items i join productos p on p.id = i.producto_id and p.activo
                                                where i.lista_id = :'lista_dist' and i.precio_sugerido_mayorista is not null) as aplico_todos;
select precio = round(:may1 * 1.05 / 10) * 10 as precio_con_modelo, precio % 10 = 0 as redondeado
from lista_cliente_items where lista_id = :'lc' and producto_id = :'p1';
select modelo_id = :'mod' as queda_el_modelo from listas_cliente where id = :'lc';
select aplicar_modelo_lista(:'lc', :'mod') as reaplicar_sin_cambios;
update lista_cliente_items set precio = 1 where lista_id = :'lc' and producto_id = :'p1';
select aplicar_modelo_lista(:'lc', :'mod') as reaplicar_pisa_uno;
select count(*) >= 2 as cambios_en_historial from historial_lista_cliente_items where lista_id = :'lc' and producto_id = :'p1';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el distribuidor crea un modelo (debe fallar)'
insert into modelos_lista_cliente (nombre) values ('Trucho');
rollback to savepoint s;
\echo '-- aplicar un modelo inactivo (debe fallar)'
select aplicar_modelo_lista(:'lc', :'mod_inactivo');
rollback to savepoint s;
\echo '-- el otro distribuidor aplica un modelo a una lista ajena (debe fallar)'
set local request.jwt.claim.sub = :'otro_user';
select aplicar_modelo_lista(:'lc', :'mod');
rollback to savepoint s;
\echo '-- el cliente aplica un modelo (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000044';
select aplicar_modelo_lista(:'lc', :'mod');
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 45. Bodega: vasijas, lotes y movimientos de vino (saldo = suma de confirmados)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000451', 'enologo45@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000452', 'operario45@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000451';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000452';
insert into proveedores (razon_social) values ('Productor Uno 45') returning id as prod1 \gset
insert into proveedores (razon_social) values ('Productor Dos 45') returning id as prod2 \gset

set local role authenticated;
\echo '-- el enólogo arma la bodega: establecimiento, sector y vasijas'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000451';
insert into establecimientos (nombre) values (' Bodega Central ') returning id as est \gset
insert into sectores (establecimiento_id, nombre) values (:'est', 'Nave 1') returning id as sec \gset
insert into vasijas (codigo, sector_id, tipo, capacidad_l) values ('t1', :'sec', 'tanque', 10000) returning id as t1 \gset
insert into vasijas (codigo, sector_id, tipo, capacidad_l) values ('T2', :'sec', 'tanque', 5000) returning id as t2 \gset
insert into vasijas (codigo, sector_id, tipo, capacidad_l) values ('T3', :'sec', 'tanque', 8000) returning id as t3 \gset
insert into vasijas (codigo, sector_id, tipo, capacidad_l) values ('T4', :'sec', 'pileta', 20000) returning id as t4 \gset
select codigo from vasijas where id = :'t1';
select (select count(*) from propietarios_bodega() where nombre like 'Productor%45') as ve_productores;

\echo '-- ingreso confirmado de un Malbec propio (8000 L en T1) y un Cabernet (3000 L en T2)'
select registrar_movimiento_vino(jsonb_build_object('tipo','ingreso','id_cliente','ing-45-1',
  'nuevo_lote', jsonb_build_object('nombre','Malbec 2027','color','tinto','composicion', jsonb_build_array(jsonb_build_object('varietal','Malbec','anada',2027,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'t1','litros',8000))), true)->>'lote_id' as malbec \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','ingreso',
  'nuevo_lote', jsonb_build_object('nombre','Cabernet 2027','composicion', jsonb_build_array(jsonb_build_object('varietal','Cabernet Sauvignon','anada',2027,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'t2','litros',3000))), true)->>'lote_id' as cab \gset
select codigo like 'L__-____' as codigo_auto, litros, vasijas, composicion from v_lotes where id = :'malbec';
\echo '-- reintento con el mismo id_cliente: no duplica'
select (registrar_movimiento_vino(jsonb_build_object('tipo','ingreso','id_cliente','ing-45-1',
  'nuevo_lote', jsonb_build_object('nombre','x'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'t1','litros',8000))), true)->>'repetido')::boolean as repetido;
select litros from v_vasijas where id = :'t1';

\echo '-- el operario registra un trasiego parcial (queda pendiente y reserva)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000452';
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-3000),
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t3','litros',3000))), true) as r \gset
select :'r'::jsonb->>'estado' as estado_operario;
select saldo, reservado, disponible from v_existencias where lote_id = :'malbec' and vasija_id = :'t1';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- otro trasiego que pasa lo disponible (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-6000),
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t4','litros',6000))), false);
rollback to savepoint s;
\echo '-- el operario confirma (debe fallar)'
select confirmar_movimiento_vino((:'r'::jsonb->>'id')::uuid);
rollback to savepoint s;
\echo '-- el operario crea una vasija (debe fallar)'
insert into vasijas (codigo, sector_id, capacidad_l) values ('X1', :'sec', 100);
rollback to savepoint s;
\echo '-- el operario hace un ajuste (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','ajuste','motivo','x','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',10))), false);
rollback to savepoint s;
\echo '-- el operario escribe un movimiento directo (debe fallar)'
insert into movimientos_vino (tipo) values ('ajuste');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el enólogo confirma: T1 5000, T3 3000'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000451';
select confirmar_movimiento_vino((:'r'::jsonb->>'id')::uuid);
select codigo, litros, ocupacion_pct from v_vasijas where id in (:'t1', :'t3') order by codigo;

\echo '-- corte 60/40: 3000 Malbec (T3) + 2000 Cabernet (T2) a T4'
select registrar_movimiento_vino(jsonb_build_object('tipo','corte',
  'nuevo_lote', jsonb_build_object('nombre','Blend 45'),
  'items', jsonb_build_array(
    jsonb_build_object('lote_id',:'malbec','vasija_id',:'t3','litros',-3000),
    jsonb_build_object('lote_id',:'cab','vasija_id',:'t2','litros',-2000),
    jsonb_build_object('lote','nuevo','vasija_id',:'t4','litros',5000))), true) as rc \gset
select tipo, litros, composicion from v_lotes where id = (:'rc'::jsonb->>'lote_id')::uuid;
select count(*) as padres from lote_padres where lote_id = (:'rc'::jsonb->>'lote_id')::uuid;
select codigo, litros from v_vasijas where id in (:'t2', :'t3', :'t4') order by codigo;

\echo '-- vino de un tercero (elaboración para Productor Uno) en T3, que quedó vacía'
select registrar_movimiento_vino(jsonb_build_object('tipo','ingreso',
  'nuevo_lote', jsonb_build_object('nombre','Bonarda P1','regimen','terceros','propietario_id',:'prod1'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'t3','litros',2000))), true)->>'lote_id' as terc \gset
select propietario, regimen from v_lotes where id = :'terc';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- pasar de la capacidad de T2 (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-5000),
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t2','litros',5000))), true);
rollback to savepoint s;
\echo '-- juntar dos lotes en una vasija sin permiso de mezcla (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-1000),
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t2','litros',1000))), true);
rollback to savepoint s;
\echo '-- juntar vino de dueños distintos aun con permiso de mezcla (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','permite_mezcla',true,'items', jsonb_build_array(
  jsonb_build_object('lote_id',:'terc','vasija_id',:'t3','litros',-1000),
  jsonb_build_object('lote_id',:'terc','vasija_id',:'t1','litros',1000))), true);
rollback to savepoint s;
\echo '-- cortar vinos de dueños distintos (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','corte','nuevo_lote','{}'::jsonb,'items', jsonb_build_array(
  jsonb_build_object('lote_id',:'terc','vasija_id',:'t3','litros',-1000),
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-1000),
  jsonb_build_object('lote','nuevo','vasija_id',:'t2','litros',2000))), true);
rollback to savepoint s;
\echo '-- trasiego que no cierra (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-1000),
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t4','litros',900))), true);
rollback to savepoint s;
\echo '-- un tercero sin dueño (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','ingreso','nuevo_lote', jsonb_build_object('regimen','terceros'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'t3','litros',10))), true);
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- merma por evaporación de 50 L en T1 y su anulación (contramovimiento)'
select (registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','evaporacion','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-50))), true)->>'id') as merma \gset
select litros from v_vasijas where id = :'t1';
select anular_movimiento_vino(:'merma', 'cargada de más') is not null as hubo_contramovimiento;
select litros from v_vasijas where id = :'t1';
select estado, anulado_por_mov is not null as compensado from movimientos_vino where id = :'merma';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- anularla otra vez (debe fallar)'
select anular_movimiento_vino(:'merma', 'de nuevo');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- anular el primer trasiego con movimientos posteriores sobre el lote (debe fallar)'
select anular_movimiento_vino((:'r'::jsonb->>'id')::uuid, 'error');
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- un par anulado + contramovimiento no bloquea: merma del tercero anulada y después se anula su ingreso'
select (registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','derrame','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'terc','vasija_id',:'t3','litros',-10))), true)->>'id') as merma2 \gset
select anular_movimiento_vino(:'merma2', 'no fue') is not null as merma2_anulada;
select anular_movimiento_vino(m.id, 'el ingreso era de otra bodega') is not null as ingreso_anulado
  from movimientos_vino m join movimiento_vino_items i on i.movimiento_id = m.id
 where i.lote_id = :'terc' and m.tipo = 'ingreso';
select litros from v_vasijas where id = :'t3';

\echo '-- un distribuidor no ve nada de bodega ni puede registrar'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from vasijas) + (select count(*) from lotes_vino) + (select count(*) from movimientos_vino)
     + (select count(*) from v_existencias) + (select count(*) from propietarios_bodega()) as dist_ve;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el distribuidor registra un movimiento (debe fallar)'
select registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','otro','items', jsonb_build_array(
  jsonb_build_object('lote_id',:'malbec','vasija_id',:'t1','litros',-1))), false);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- un vendedor ve pero no registra'
reset role;
update perfiles set rol = 'vendedor' where id = '00000000-0000-0000-0000-000000000452';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000452';
select count(*) > 0 as vendedor_ve from v_vasijas;
select opera_bodega() as vendedor_opera;
rollback;

\echo '== 46. Bodega: importación inicial de vasijas y saldos (todo o nada, con vista previa)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000461', 'enologo46@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000461';
insert into proveedores (razon_social) values ('Finca Tercero 46');
\echo '-- composición en texto (función interna)'
select parsear_composicion('Malbec 2025 85; Cabernet Sauvignon 2025 15%') as comp_dos;
select parsear_composicion('Torrontés') as comp_uno;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000461';

\echo '-- vista previa de vasijas: cuenta pero no guarda'
select importar_vasijas('[
  {"establecimiento":"Bodega 46","sector":"Nave A","codigo":"p-01","tipo":"Pileta","capacidad_l":"20.000"},
  {"establecimiento":"Bodega 46","sector":"Nave A","codigo":"T-02","tipo":"tanque","capacidad_l":"10000","control_temperatura":"sí"},
  {"establecimiento":"Bodega 46","sector":"Sala barricas","codigo":"B-001","tipo":"barricas","capacidad_l":"225","tonelero":"Taransaud","anio":"2023","usos":"1"}
]'::jsonb, true) as previa;
select count(*) as vasijas_tras_previa from vasijas where codigo in ('P-01','T-02','B-001');

\echo '-- importación real; al repetirla actualiza en vez de duplicar'
select importar_vasijas('[
  {"establecimiento":"Bodega 46","sector":"Nave A","codigo":"p-01","tipo":"Pileta","capacidad_l":"20.000"},
  {"establecimiento":"Bodega 46","sector":"Nave A","codigo":"T-02","tipo":"tanque","capacidad_l":"10000","control_temperatura":"sí"},
  {"establecimiento":"Bodega 46","sector":"Sala barricas","codigo":"B-001","tipo":"barricas","capacidad_l":"225","tonelero":"Taransaud","anio":"2023","usos":"1"}
]'::jsonb, false) as importadas;
select importar_vasijas('[{"establecimiento":"Bodega 46","sector":"Nave A","codigo":"T-02","tipo":"tanque","capacidad_l":"12000"}]'::jsonb, false) as reimportada;
select codigo, tipo, capacidad_l, control_temperatura from vasijas where codigo in ('P-01','T-02','B-001') order by codigo;

\echo '-- saldos: un lote propio en dos vasijas (con su código), uno de terceros y uno en barrica'
select importar_saldos_iniciales('[
  {"vasija":"P-01","lote":"mb-25-01","nombre":"Malbec 2025","composicion":"Malbec 2025 100","litros":"15000","color":"tinto","estado":"en crianza"},
  {"vasija":"B-001","lote":"MB-25-01","nombre":"Malbec 2025","litros":"200"},
  {"vasija":"T-02","nombre":"Bonarda Tercero","composicion":"Bonarda 2025","litros":"8000","dueno":"finca tercero 46","color":"tinto"}
]'::jsonb, '2026-12-01', false) as saldos;
select codigo, regimen, propietario, litros, vasijas, composicion from v_lotes where codigo = 'MB-25-01' or nombre = 'Bonarda Tercero' order by codigo;
select count(*) as movimientos_saldo_inicial from movimientos_vino where tipo = 'saldo_inicial' and estado = 'confirmado' and fecha_efecto = '2026-12-01';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- importar dos veces el mismo lote (debe fallar)'
select importar_saldos_iniciales('[{"vasija":"P-01","lote":"MB-25-01","litros":"10"}]'::jsonb, current_date, false);
rollback to savepoint s;
\echo '-- vasija inexistente, con número de fila (debe fallar)'
select importar_saldos_iniciales('[{"vasija":"P-01","nombre":"X","litros":"1"},{"vasija":"NO-EXISTE","nombre":"Y","litros":"5"}]'::jsonb, current_date, true);
rollback to savepoint s;
\echo '-- pasar la capacidad (debe fallar y no guardar nada)'
select importar_saldos_iniciales('[{"vasija":"B-001","nombre":"Cabernet Z","composicion":"Cabernet Sauvignon","litros":"500"}]'::jsonb, current_date, false);
rollback to savepoint s;
\echo '-- dueño que no está en proveedores (debe fallar)'
select importar_saldos_iniciales('[{"vasija":"T-02","nombre":"W","litros":"5","dueno":"Nadie"}]'::jsonb, current_date, true);
rollback to savepoint s;
\echo '-- composición que no suma 100 (debe fallar)'
select importar_saldos_iniciales('[{"vasija":"P-01","nombre":"Q","composicion":"Malbec 60; Merlot 30","litros":"5"}]'::jsonb, current_date, true);
rollback to savepoint s;
\echo '-- capacidad no numérica en vasijas (debe fallar)'
select importar_vasijas('[{"establecimiento":"Bodega 46","sector":"Nave A","codigo":"T-09","capacidad_l":"mucho"}]'::jsonb, true);
rollback to savepoint s;
\echo '-- un operario importa (debe fallar)'
reset role;
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000461';
set local role authenticated;
select importar_vasijas('[{"establecimiento":"X","sector":"Y","codigo":"Z","capacidad_l":"1"}]'::jsonb, true);
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 47. Bodega: vendimia (pesadas, encubado propio y de terceros, fermentación, tablero)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000471', 'enologo47@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000472', 'operario47@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000471';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000472';
insert into proveedores (razon_social) values ('Viñedo Elaboración 47'), ('Viñedo Compra 47'), ('Otro Productor 47');
select id as p_elab from proveedores where razon_social = 'Viñedo Elaboración 47' \gset
select id as p_compra from proveedores where razon_social = 'Viñedo Compra 47' \gset
select id as p_otro from proveedores where razon_social = 'Otro Productor 47' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000471';
select importar_vasijas('[
  {"establecimiento":"Bodega 47","sector":"Nave","codigo":"V47-1","tipo":"pileta","capacidad_l":"20000"},
  {"establecimiento":"Bodega 47","sector":"Nave","codigo":"V47-2","tipo":"pileta","capacidad_l":"20000"},
  {"establecimiento":"Bodega 47","sector":"Nave","codigo":"V47-3","tipo":"tanque","capacidad_l":"5000"}
]'::jsonb, false) is not null as vasijas_ok;
select id as v1 from vasijas where codigo = 'V47-1' \gset
select id as v2 from vasijas where codigo = 'V47-2' \gset
select id as v3 from vasijas where codigo = 'V47-3' \gset

\echo '-- acuerdos: compra y elaboración'
insert into acuerdos_uva (proveedor_id, campania, tipo, varietal, kg_estimados) values
  (:'p_compra', 2027, 'compra', 'Malbec', 20000), (:'p_elab', 2027, 'elaboracion', 'Bonarda', 10000);
select id as a_compra from acuerdos_uva where proveedor_id = :'p_compra' \gset
select id as a_elab from acuerdos_uva where proveedor_id = :'p_elab' \gset

\echo '-- el operario carga las pesadas (propia, comprada y de terceros)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000472';
insert into recepciones_uva (fecha, regimen, varietal, origen, bruto_kg, tara_kg, brix, sanidad)
  values ('2027-03-01', 'propio', 'Malbec', 'Gualtallary', 12000, 2000, 24.5, 'buena');
insert into recepciones_uva (fecha, regimen, proveedor_id, acuerdo_id, varietal, bruto_kg, tara_kg, brix)
  values ('2027-03-01', 'compra', :'p_compra', :'a_compra', 'Malbec', 7000, 2000, 23.5);
insert into recepciones_uva (fecha, regimen, proveedor_id, acuerdo_id, varietal, bruto_kg, tara_kg, brix)
  values ('2027-03-02', 'terceros', :'p_elab', :'a_elab', 'Bonarda', 8000, 2000, 22);
insert into recepciones_uva (fecha, regimen, varietal, bruto_kg) values ('2027-03-02', 'propio', 'Cabernet Franc', 1000);
select numero, campania, regimen, productor, neto_kg, estado, creado_por_nombre is not null as autor
  from v_recepciones where campania = 2027 order by numero;
select id as r_propia from recepciones_uva where campania = 2027 and varietal = 'Malbec' and regimen = 'propio' \gset
select id as r_compra from recepciones_uva where campania = 2027 and regimen = 'compra' \gset
select id as r_terc from recepciones_uva where campania = 2027 and regimen = 'terceros' \gset
select id as r_cf from recepciones_uva where campania = 2027 and varietal = 'Cabernet Franc' \gset
\echo '-- la muestra se corrige; los kg no'
update recepciones_uva set brix = 25 where id = :'r_propia';
select brix, bruto_kg from recepciones_uva where id = :'r_propia';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- cambiar los kg de una pesada (debe fallar)'
update recepciones_uva set bruto_kg = 1 where id = :'r_propia';
rollback to savepoint s;
\echo '-- terceros sin productor (debe fallar)'
insert into recepciones_uva (regimen, varietal, bruto_kg) values ('terceros', 'Malbec', 100);
rollback to savepoint s;
\echo '-- acuerdo de compra en una recepción de terceros (debe fallar)'
insert into recepciones_uva (fecha, regimen, proveedor_id, acuerdo_id, varietal, bruto_kg)
  values ('2027-03-01', 'terceros', :'p_compra', :'a_compra', 'Malbec', 100);
rollback to savepoint s;
\echo '-- tara mayor que el bruto (debe fallar)'
insert into recepciones_uva (regimen, varietal, bruto_kg, tara_kg) values ('propio', 'Malbec', 100, 200);
rollback to savepoint s;
\echo '-- juntar uva de terceros con la propia (debe fallar)'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_terc', :'r_propia'),
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 5000))), false);
rollback to savepoint s;
\echo '-- rendimiento imposible (debe fallar)'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_cf'),
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v3', 'litros', 950))), false);
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el operario encuba la propia + la comprada en V47-1 (queda pendiente, lote en régimen compra)'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_propia', :'r_compra'), 'fecha', '2027-03-01',
  'nombre', 'Malbec 2027', 'color', 'tinto', 'id_cliente', 'enc-47-1',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 10500))), true) as enc1 \gset
select :'enc1'::jsonb->>'estado' as estado_enc1;
select (:'enc1'::jsonb->>'lote_id') as lote1 \gset
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_propia', :'r_compra'), 'id_cliente', 'enc-47-1',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 10500))), true)->>'repetido' as reintento;
select count(*) as encubados_lote1 from encubados where lote_id = :'lote1';
select codigo is not null as tiene_codigo, regimen, estado, propietario, composicion from v_lotes where id = :'lote1';
select estado, lote_codigo is not null as con_lote from v_recepciones where id in (:'r_propia', :'r_compra');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- encubar otra vez la misma recepción (debe fallar)'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_compra'),
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v2', 'litros', 3000))), false);
rollback to savepoint s;
\echo '-- anular una recepción encubada (debe fallar)'
select anular_recepcion_uva(:'r_compra', 'error');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el enólogo confirma; el saldo aparece en la vasija'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000471';
select confirmar_movimiento_vino((:'enc1'::jsonb->>'movimiento_id')::uuid);
select litros, lote_estado from v_vasijas where id = :'v1';

\echo '-- se suma el Cabernet Franc al mismo lote (composición por kg)'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_cf'), 'lote_id', :'lote1',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 700))), true)->>'estado' as enc_cf;
select varietal, anada, pct from lote_composicion where lote_id = :'lote1' order by pct desc;
select litros from v_vasijas where id = :'v1';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- sumar uva de terceros a un lote propio (debe fallar)'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_terc'), 'lote_id', :'lote1',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 3000))), true);
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- elaboración para el productor: el lote queda a su nombre en V47-2'
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r_terc'), 'estado', 'en_fermentacion',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v2', 'litros', 4300))), true) as enc3 \gset
select regimen, propietario, litros, composicion from v_lotes where id = (:'enc3'::jsonb->>'lote_id')::uuid;

\echo '-- controles de fermentación (el operario carga)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000472';
insert into controles_fermentacion (lote_id, vasija_id, fecha, densidad, temperatura) values
  (:'lote1', :'v1', '2027-03-02 08:00', 1.095, 18), (:'lote1', :'v1', '2027-03-03 08:00', 1.060, 26);
insert into controles_fermentacion (lote_id, labor, producto, dosis) values (:'lote1', 'inoculacion', 'Levadura X', '20 g/hL');
select codigo is not null, densidad, temperatura, controles, kg, inicio from v_fermentaciones where lote_id = :'lote1';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- control sin ningún dato (debe fallar)'
insert into controles_fermentacion (lote_id) values (:'lote1');
rollback to savepoint s;
\echo '-- el operario borra un control (no borra nada: solo el enólogo)'
\set ON_ERROR_STOP 1
delete from controles_fermentacion where lote_id = :'lote1';
select count(*) as controles_siguen from controles_fermentacion where lote_id = :'lote1';

\echo '-- tablero de la campaña'
select r->>'kg' as kg, r->>'kg_sin_encubar' as sin_encubar, r->>'litros' as litros, r->>'rendimiento' as rend,
       r->>'brix_promedio' as brix, jsonb_array_length(r->'por_dia') as dias, r->'por_regimen' as regimen
  from (select resumen_vendimia(2027) as r) x;
select productor, kg_recibidos, recepciones from v_acuerdos_uva where campania = 2027 order by productor;

\echo '-- anular el encubado de terceros: la recepción vuelve a quedar recibida'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000471';
select anular_movimiento_vino((:'enc3'::jsonb->>'movimiento_id')::uuid, 'era para otra pileta') is not null as anulado;
select estado from v_recepciones where id = :'r_terc';
select resumen_vendimia(2027)->>'kg_sin_encubar' as sin_encubar;
\echo '-- y se puede anular la pesada'
select anular_recepcion_uva(:'r_terc', 'pesada repetida');
select estado from v_recepciones where id = :'r_terc';

\echo '-- un distribuidor no ve nada de vendimia'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from recepciones_uva) + (select count(*) from acuerdos_uva) + (select count(*) from encubados)
     + (select count(*) from controles_fermentacion) + (select count(*) from v_recepciones) as dist_ve,
       resumen_vendimia(2027)->>'kg' as dist_kg;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el distribuidor carga una pesada (debe fallar)'
insert into recepciones_uva (regimen, varietal, bruto_kg) values ('propio', 'Malbec', 100);
rollback to savepoint s;
\echo '-- el operario crea un acuerdo (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000472';
insert into acuerdos_uva (proveedor_id, campania, tipo) values (:'p_otro', 2027, 'compra');
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 48. Bodega: liquidaciones de uva, cambio de dueño y pago en vino'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000481', 'enologo48@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000482', 'admin48@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000481';
update perfiles set rol = 'admin' where id = '00000000-0000-0000-0000-000000000482';
insert into proveedores (razon_social, dias_pago) values ('Productor Compra 48', 30), ('Productor Elab 48', 0);
select id as p_compra from proveedores where razon_social = 'Productor Compra 48' \gset
select id as p_elab from proveedores where razon_social = 'Productor Elab 48' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000481';
select importar_vasijas('[
  {"establecimiento":"Bodega 48","sector":"Nave","codigo":"V48-1","capacidad_l":"20000"},
  {"establecimiento":"Bodega 48","sector":"Nave","codigo":"V48-2","capacidad_l":"20000"},
  {"establecimiento":"Bodega 48","sector":"Nave","codigo":"V48-3","capacidad_l":"20000"}
]'::jsonb, false) is not null as vasijas_ok;
select id as v1 from vasijas where codigo = 'V48-1' \gset
select id as v2 from vasijas where codigo = 'V48-2' \gset
select id as v3 from vasijas where codigo = 'V48-3' \gset

\echo '-- el enólogo crea los acuerdos'
insert into acuerdos_uva (proveedor_id, campania, tipo) values (:'p_compra', 2027, 'compra'), (:'p_elab', 2027, 'elaboracion');
select id as a_compra from acuerdos_uva where proveedor_id = :'p_compra' \gset
select id as a_elab from acuerdos_uva where proveedor_id = :'p_elab' \gset
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el enólogo pone un precio (debe fallar: los precios son de los internos)'
insert into acuerdos_uva_precios (acuerdo_id, precio_kg) values (:'a_compra', 999);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- el admin pone los precios'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000482';
insert into acuerdos_uva_precios (acuerdo_id, precio_kg) values (:'a_compra', 450);
insert into acuerdos_uva_precios (acuerdo_id, precio_servicio, unidad_servicio) values (:'a_elab', 300, 'litro');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000481';
insert into recepciones_uva (fecha, regimen, proveedor_id, acuerdo_id, varietal, bruto_kg) values
  ('2027-03-05', 'compra', :'p_compra', :'a_compra', 'Malbec', 4000),
  ('2027-03-06', 'compra', :'p_compra', :'a_compra', 'Malbec', 6000),
  ('2027-03-05', 'terceros', :'p_elab', :'a_elab', 'Syrah', 10000);
select id as rc1 from recepciones_uva where proveedor_id = :'p_compra' and bruto_kg = 4000 \gset
select id as rc2 from recepciones_uva where proveedor_id = :'p_compra' and bruto_kg = 6000 \gset
select id as re1 from recepciones_uva where proveedor_id = :'p_elab' \gset
select (encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'re1'), 'nombre', 'Syrah tercero',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 7000))), true)->>'lote_id') as lote_terc \gset

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el enólogo liquida (debe fallar: es plata)'
select liquidar_uva(jsonb_build_object('tipo','compra','proveedor_id',:'p_compra','recepciones',jsonb_build_array(:'rc1')));
rollback to savepoint s;
\echo '-- parte del vino del productor a la bodega en la misma vasija (debe fallar: dos dueños)'
select cambiar_dueno_vino(jsonb_build_object('lote_id', :'lote_terc', 'motivo', 'pago', 'items',
  jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 2100))), true);
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- cobro en vino: 2.100 L del productor pasan a la bodega, a otra vasija'
select cambiar_dueno_vino(jsonb_build_object('lote_id', :'lote_terc', 'motivo', 'Pago del servicio en vino', 'items',
  jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 2100, 'destino_vasija_id', :'v2'))), true) as cd \gset
select l.regimen, l.propietario, l.litros, l.tipo, l.composicion from v_lotes l where l.id = (:'cd'::jsonb->>'lote_id')::uuid;
select litros, propietario from v_vasijas where id in (:'v1', :'v2') order by codigo;

\echo '-- todo lo que queda en V48-1 pasa a otro productor en la misma vasija (sí se puede)'
reset role;
insert into proveedores (razon_social) values ('Comprador 48');
select id as p_comprador from proveedores where razon_social = 'Comprador 48' \gset
set local role authenticated;
select cambiar_dueno_vino(jsonb_build_object('lote_id', :'lote_terc', 'nuevo_dueno', :'p_comprador',
  'motivo', 'Venta entre productores', 'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v1', 'litros', 4900))), true)->>'estado' as todo_en_su_vasija;
select propietario, litros from v_vasijas where id = :'v1';

\echo '-- el admin liquida la compra (precio del acuerdo): factura en la cuenta del productor'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000482';
select count(*) as a_liquidar from v_uva_a_liquidar where proveedor_id in (:'p_compra', :'p_elab');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- pago en vino en una compra (debe fallar)'
select liquidar_uva(jsonb_build_object('tipo','compra','proveedor_id',:'p_compra','recepciones',jsonb_build_array(:'rc1'),
  'vino_movimiento_id', :'cd'::jsonb->>'id', 'vino_precio_l', 1000));
rollback to savepoint s;
\set ON_ERROR_STOP 1
select liquidar_uva(jsonb_build_object('tipo','compra','proveedor_id',:'p_compra','fecha','2027-04-01',
  'recepciones',jsonb_build_array(:'rc1', :'rc2'))) as lc \gset
select tipo, cantidad, precio, importe, recepciones from v_liquidaciones_uva where id = (:'lc'::jsonb->>'id')::uuid;
select tipo, importe, vencimiento, comprobante from cc_proveedores where proveedor_id = :'p_compra';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- liquidar otra vez la misma pesada (debe fallar)'
select liquidar_uva(jsonb_build_object('tipo','compra','proveedor_id',:'p_compra','recepciones',jsonb_build_array(:'rc1')));
rollback to savepoint s;
\echo '-- pesada de otro productor (debe fallar)'
select liquidar_uva(jsonb_build_object('tipo','elaboracion','proveedor_id',:'p_compra','recepciones',jsonb_build_array(:'re1')));
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- elaboración por litro (7.000 L x 300) pagada en parte con vino (2.100 L x 800)'
select count(*) as vino_disponible from v_vino_recibido_sin_liquidar where proveedor_id = :'p_elab';
select liquidar_uva(jsonb_build_object('tipo','elaboracion','proveedor_id',:'p_elab','recepciones',jsonb_build_array(:'re1'),
  'vino_movimiento_id', :'cd'::jsonb->>'id', 'vino_precio_l', 800)) as le \gset
select unidad, cantidad, importe, vino_litros, vino_importe, saldo from v_liquidaciones_uva where id = (:'le'::jsonb->>'id')::uuid;
select tipo, importe from cc_proveedores where proveedor_id = :'p_elab' order by importe;
select saldo from v_saldos_proveedores where proveedor_id = :'p_elab';
select count(*) as vino_ya_usado from v_vino_recibido_sin_liquidar where proveedor_id = :'p_elab';

\echo '-- anular la liquidación de elaboración: se borran sus movimientos y la pesada vuelve a estar a liquidar'
select anular_liquidacion_uva((:'le'::jsonb->>'id')::uuid, 'precio equivocado');
select count(*) as cc_elab from cc_proveedores where proveedor_id = :'p_elab';
select count(*) as vuelve_a_liquidar from v_uva_a_liquidar where id = :'re1';

\echo '-- un enólogo no ve liquidaciones'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000481';
select (select count(*) from liquidaciones_uva) + (select count(*) from v_liquidaciones_uva)
     + (select count(*) from acuerdos_uva_precios) as enologo_ve;
\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from liquidaciones_uva) + (select count(*) from v_uva_a_liquidar) + (select count(*) from v_vino_recibido_sin_liquidar) as dist_ve;
rollback;

\echo '== 49. Bodega: inventario físico, flujo del vino y tablero'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000491', 'enologo49@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000492', 'operario49@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000491';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000492';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000491';
select importar_vasijas('[
  {"establecimiento":"Bodega 49","sector":"Nave","codigo":"V49-1","tipo":"pileta","capacidad_l":"10000"},
  {"establecimiento":"Bodega 49","sector":"Nave","codigo":"V49-2","tipo":"pileta","capacidad_l":"10000"},
  {"establecimiento":"Bodega 49","sector":"Barricas","codigo":"V49-3","tipo":"tanque","capacidad_l":"5000"}
]'::jsonb, false) is not null as vasijas_ok;
select id as v1 from vasijas where codigo = 'V49-1' \gset
select id as v2 from vasijas where codigo = 'V49-2' \gset
select id as v3 from vasijas where codigo = 'V49-3' \gset
select id as est from establecimientos where nombre = 'Bodega 49' \gset
select id as sec_barr from sectores where nombre = 'Barricas' and establecimiento_id = :'est' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto','2026-06-01',
  'nuevo_lote', jsonb_build_object('nombre','Malbec 49','color','tinto','composicion', jsonb_build_array(jsonb_build_object('varietal','Malbec','anada',2026,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v1','litros',8000))), true)->>'lote_id' as la \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto','2026-06-01',
  'nuevo_lote', jsonb_build_object('nombre','Bonarda 49','color','tinto','composicion', jsonb_build_array(jsonb_build_object('varietal','Bonarda','anada',2026,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v2','litros',4000))), true)->>'lote_id' as lb \gset

\echo '-- el enólogo abre el inventario de la bodega 49'
select abrir_inventario_vino(jsonb_build_object('establecimiento_id', :'est', 'fecha', '2026-12-01')) as inv \gset
select :'inv'::jsonb->>'vasijas' as vasijas;
select (:'inv'::jsonb->>'id') as inv_id \gset
select codigo, litros_sistema from v_inventario_vino_items where inventario_id = :'inv_id' order by codigo;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- otro inventario con las mismas vasijas (debe fallar)'
select abrir_inventario_vino(jsonb_build_object('sector_id', :'sec_barr'));
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el operario mide'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000492';
select medir_vasija_inventario(:'inv_id', :'v1', 7950, 'varilla', null, null);
select medir_vasija_inventario(:'inv_id', :'v2', 4000, 'caudalimetro', null, null);
select medir_vasija_inventario(:'inv_id', :'v3', 300, 'visual', 'restos en el tanque', null);
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- más de lo que entra (debe fallar)'
select medir_vasija_inventario(:'inv_id', :'v3', 6000, 'varilla', null, null);
rollback to savepoint s;
savepoint s;
\echo '-- el operario no cierra (debe fallar)'
select cerrar_inventario_vino(:'inv_id');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select medidas, vasijas from v_inventarios_vino where id = :'inv_id';

\echo '-- el enólogo cierra: V49-3 tiene vino pero está vacía en el sistema (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000491';
\set ON_ERROR_STOP 0
savepoint s;
select cerrar_inventario_vino(:'inv_id');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select medir_vasija_inventario(:'inv_id', :'v3', 300, 'visual', 'restos en el tanque', :'lb');

\echo '-- se movió vino en V49-2 después de medirla (debe fallar al cerrar)'
reset role;
update inventario_vino_items set medido_en = now() - interval '1 hour' where inventario_id = :'inv_id' and vasija_id = :'v2';
set local role authenticated;
select registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','evaporacion',
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'lb','vasija_id',:'v2','litros',-20))), true)->>'estado' as merma;
select movida_despues from v_inventario_vino_items where inventario_id = :'inv_id' and vasija_id = :'v2';
\set ON_ERROR_STOP 0
savepoint s;
select cerrar_inventario_vino(:'inv_id');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select medir_vasija_inventario(:'inv_id', :'v2', 3980, 'caudalimetro', null, null);
select cerrar_inventario_vino(:'inv_id') as cierre;
select estado, diferencia, con_diferencia, ajuste_numero is not null as con_ajuste from v_inventarios_vino where id = :'inv_id';
select codigo, saldo_cierre, litros_medidos, diferencia from v_inventario_vino_items where inventario_id = :'inv_id' order by codigo;
select codigo, litros, lote_codigo is not null as con_lote from v_vasijas where id in (:'v1', :'v2', :'v3') order by codigo;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- un inventario cerrado no se anula (debe fallar)'
select anular_inventario_vino(:'inv_id', 'x');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- flujo del vino: existencia + entradas = salidas + mermas + final'
select origen, destino, litros from flujo_vino('2026-01-01', '2027-12-31') order by origen, destino;
select origen, destino, litros from flujo_vino('2026-07-01', '2027-12-31') where origen = 'inicial';
select (r->>'pendientes')::int as pendientes, (r->>'inventarios_abiertos')::int as abiertos,
       (r->'ultimo_inventario'->>'diferencia')::numeric as ult_dif, jsonb_array_length(r->'meses') > 0 as con_meses
  from resumen_bodega('2026-01-01', '2027-12-31') r;

\echo '-- abrir y anular un inventario de un sector'
select abrir_inventario_vino(jsonb_build_object('sector_id', :'sec_barr'))->>'vasijas' as vasijas_sector;
select id as inv2 from inventarios_vino where sector_id = :'sec_barr' and estado = 'abierto' \gset
select anular_inventario_vino(:'inv2', 'era de prueba');
select estado from inventarios_vino where id = :'inv2';

\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from inventarios_vino) + (select count(*) from v_inventario_vino_items)
     + (select count(*) from flujo_vino('2026-01-01', '2027-12-31')) as dist_ve;
rollback;

\echo '== 50. Bodega: rellenos de barricas y órdenes de trabajo'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000501', 'enologo50@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000502', 'operario50@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000503', 'otro50@prueba.com');
update perfiles set rol = 'enologo', nombre = 'Enóloga 50' where id = '00000000-0000-0000-0000-000000000501';
update perfiles set rol = 'operario_bodega', nombre = 'Operario 50' where id = '00000000-0000-0000-0000-000000000502';
update perfiles set rol = 'operario_bodega', nombre = 'Otro 50' where id = '00000000-0000-0000-0000-000000000503';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000501';
select importar_vasijas('[
  {"establecimiento":"Bodega 50","sector":"Sala","codigo":"T50","tipo":"tanque","capacidad_l":"1000"},
  {"establecimiento":"Bodega 50","sector":"Sala","codigo":"B50-1","tipo":"barrica","capacidad_l":"225","grupo":"Francesas 2025"},
  {"establecimiento":"Bodega 50","sector":"Sala","codigo":"B50-2","tipo":"barrica","capacidad_l":"225","grupo":"Francesas 2025"},
  {"establecimiento":"Bodega 50","sector":"Sala","codigo":"B50-3","tipo":"barrica","capacidad_l":"225","grupo":"Francesas 2025"},
  {"establecimiento":"Bodega 50","sector":"Sala","codigo":"B50-4","tipo":"barrica","capacidad_l":"225","grupo":"Americanas"}
]'::jsonb, false) is not null as vasijas_ok;
select id as t from vasijas where codigo = 'T50' \gset
select id as b1 from vasijas where codigo = 'B50-1' \gset
select id as b2 from vasijas where codigo = 'B50-2' \gset
select id as b3 from vasijas where codigo = 'B50-3' \gset
select id as b4 from vasijas where codigo = 'B50-4' \gset
select grupo, count(*) from vasijas where codigo like 'B50-%' group by grupo order by grupo;
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial',
  'nuevo_lote', jsonb_build_object('nombre','Malbec crianza 50','composicion', jsonb_build_array(jsonb_build_object('varietal','Malbec','anada',2025,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'t','litros',500),
                             jsonb_build_object('lote','nuevo','vasija_id',:'b1','litros',225),
                             jsonb_build_object('lote','nuevo','vasija_id',:'b2','litros',225),
                             jsonb_build_object('lote','nuevo','vasija_id',:'b3','litros',225))), true)->>'lote_id' as lm \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial',
  'nuevo_lote', jsonb_build_object('nombre','Cabernet 50','composicion', jsonb_build_array(jsonb_build_object('varietal','Cabernet Sauvignon','anada',2025,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'b4','litros',225))), true)->>'lote_id' as lc \gset

\echo '-- la enóloga rellena el grupo desde el tanque: una merma por evaporación en el tanque'
select rellenar_barricas(jsonb_build_object('origen_vasija_id', :'t', 'id_cliente', 'rel-50-1', 'barricas', jsonb_build_array(
  jsonb_build_object('vasija_id', :'b1', 'litros', 2), jsonb_build_object('vasija_id', :'b2', 'litros', 1.5),
  jsonb_build_object('vasija_id', :'b3', 'litros', 2.5))), true) - 'id' as relleno;
select codigo, litros from v_vasijas where id in (:'t', :'b1') order by codigo;
select tipo, merma_tipo, motivo from movimientos_vino where detalle ? 'relleno_id';
select numero, origen, litros, barricas, grupos, estado from v_rellenos;
select codigo, ultimo_relleno is not null as con_relleno, litros_12m, evaporacion_pct from v_barricas where codigo like 'B50-%' order by codigo;
\echo '-- el mismo envío otra vez (sin conexión) no duplica'
select rellenar_barricas(jsonb_build_object('origen_vasija_id', :'t', 'id_cliente', 'rel-50-1', 'barricas', jsonb_build_array(
  jsonb_build_object('vasija_id', :'b1', 'litros', 2))), true)->>'repetido' as repetido;
select count(*) as rellenos from rellenos;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- relleno de una barrica con otro vino (debe fallar)'
select rellenar_barricas(jsonb_build_object('origen_vasija_id', :'t', 'barricas', jsonb_build_array(jsonb_build_object('vasija_id', :'b4', 'litros', 2))), true);
rollback to savepoint s;
savepoint s;
\echo '-- el origen entre las rellenadas (debe fallar)'
select rellenar_barricas(jsonb_build_object('origen_vasija_id', :'t', 'barricas', jsonb_build_array(jsonb_build_object('vasija_id', :'t', 'litros', 2))), true);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- el operario rellena: queda pendiente'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000502';
select rellenar_barricas(jsonb_build_object('origen_vasija_id', :'t', 'barricas', jsonb_build_array(jsonb_build_object('vasija_id', :'b1', 'litros', 1))), true)->>'estado' as estado_operario;

\echo '-- órdenes de trabajo'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000501';
select count(*) >= 3 as personal from personal_bodega();
select guardar_orden_trabajo(jsonb_build_object('titulo','Rellenar Francesas 2025','tipo','relleno','prioridad','alta',
  'fecha_programada', current_date - 1, 'asignado_a','00000000-0000-0000-0000-000000000502',
  'vasijas', jsonb_build_array(:'b1', :'b2', :'b3'), 'lote_id', :'lm'))->>'id' as o1 \gset
select guardar_orden_trabajo(jsonb_build_object('titulo','Lavar B50-4','tipo','limpieza'))->>'id' as o2 \gset
select numero, titulo, estado, asignado_nombre, vasijas, vencida from v_ordenes_trabajo order by numero;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000502';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el operario no carga órdenes (debe fallar)'
select guardar_orden_trabajo(jsonb_build_object('titulo','x'));
rollback to savepoint s;
savepoint s;
\echo '-- el operario no cancela (debe fallar)'
select avanzar_orden_trabajo(:'o1', 'cancelada', 'no');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select avanzar_orden_trabajo(:'o1', 'en_curso');
select (select numero from movimientos_vino where detalle ? 'relleno_id' order by numero limit 1) as nmov \gset
select avanzar_orden_trabajo(:'o1', 'hecha', 'Rellenadas las tres', :nmov);
select estado, nota_cierre, hecha_por_nombre, movimiento_numero = :nmov as con_mov from v_ordenes_trabajo where id = :'o1';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000503';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- otro operario no toca una orden asignada a otro (debe fallar)'
select avanzar_orden_trabajo(:'o1', 'en_curso');
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- una sin asignar la toma quien la empieza'
select avanzar_orden_trabajo(:'o2', 'en_curso');
select asignado_nombre from v_ordenes_trabajo where id = :'o2';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000501';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- cancelar sin motivo (debe fallar)'
select avanzar_orden_trabajo(:'o2', 'cancelada');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select avanzar_orden_trabajo(:'o2', 'cancelada', 'Se lavó con otra tarea');
select (r->>'ordenes_abiertas')::int as abiertas, (r->>'ordenes_vencidas')::int as vencidas, (r->>'barricas_sin_relleno')::int as sin_relleno
  from resumen_bodega(current_date - 30, current_date) r;

\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from rellenos) + (select count(*) from v_barricas) + (select count(*) from v_ordenes_trabajo)
     + (select count(*) from personal_bodega()) as dist_ve;
rollback;

\echo '== 51. Bodega: cargas sin conexión (el reenvío no duplica)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000511', 'operario51@prueba.com');
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000511';
insert into establecimientos (nombre) values ('Bodega 51');
select id as e51 from establecimientos where nombre = 'Bodega 51' \gset
insert into lotes_vino (nombre, regimen) values ('Lote 51', 'propio');
select id as l51 from lotes_vino where nombre = 'Lote 51' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000511';
insert into controles_fermentacion (lote_id, densidad, temperatura, id_cliente) values (:'l51', 1.05, 24, 'ctl-51-1');
insert into recepciones_uva (fecha, regimen, varietal, bruto_kg, id_cliente) values ('2027-03-05', 'propio', 'Malbec', 3000, 'rec-51-1');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el mismo control reenviado (debe fallar: ya está)'
insert into controles_fermentacion (lote_id, densidad, temperatura, id_cliente) values (:'l51', 1.05, 24, 'ctl-51-1');
rollback to savepoint s;
savepoint s;
\echo '-- la misma pesada reenviada (debe fallar: ya está)'
insert into recepciones_uva (fecha, regimen, varietal, bruto_kg, id_cliente) values ('2027-03-05', 'propio', 'Malbec', 3000, 'rec-51-1');
rollback to savepoint s;
\set ON_ERROR_STOP 1
insert into controles_fermentacion (lote_id, temperatura) values (:'l51', 23);
insert into controles_fermentacion (lote_id, temperatura) values (:'l51', 22);
select count(*) as controles, count(id_cliente) as con_id from controles_fermentacion where lote_id = :'l51';
select count(*) as pesadas from recepciones_uva where id_cliente = 'rec-51-1';
rollback;

\echo '== 52. Bodega: análisis de laboratorio y catas'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000521', 'enologo52@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000522', 'operario52@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000523', 'operario52b@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000521';
update perfiles set rol = 'operario_bodega' where id in ('00000000-0000-0000-0000-000000000522', '00000000-0000-0000-0000-000000000523');
insert into lotes_vino (nombre, regimen, estado) values ('Lote 52', 'propio', 'en_crianza');
select id as l52 from lotes_vino where nombre = 'Lote 52' \gset
select id as p_av from parametros_analisis where codigo = 'acidez_volatil' \gset
select id as p_ph from parametros_analisis where codigo = 'ph' \gset
select id as p_so2 from parametros_analisis where codigo = 'so2_libre' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000522';
\echo '-- el operario carga un análisis (AV alta = alerta)'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l52', 'laboratorio', 'Lab Mendoza', 'id_cliente', 'an-52-1',
  'fecha_muestra', current_date - 3, 'fecha_resultado', current_date,
  'valores', jsonb_build_object(:'p_av', '1,05', :'p_ph', '3.6', :'p_so2', '28'))) as an1 \gset
\echo '-- reenviado con el mismo id_cliente devuelve el mismo análisis'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l52', 'id_cliente', 'an-52-1',
  'valores', jsonb_build_object(:'p_av', '1'))) = :'an1' as mismo;
select count(*) as analisis, (select count(*) from analisis_vino_valores where analisis_id = :'an1') as valores from analisis_vino where lote_id = :'l52';
select alertas, valores->>'acidez_volatil' as av, creado_por_nombre is not null as con_nombre from v_analisis_vino where id = :'an1';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- pH 9 está fuera del rango posible (debe fallar)'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l52', 'valores', jsonb_build_object(:'p_ph', '9')));
rollback to savepoint s;
savepoint s;
\echo '-- sin valores (debe fallar)'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l52', 'valores', jsonb_build_object(:'p_ph', '')));
rollback to savepoint s;
savepoint s;
\echo '-- el operario no cambia los límites de alerta (debe fallar: 0 filas => error)'
do $$ declare n int; begin
  update parametros_analisis set alerta_max = 2 where codigo = 'acidez_volatil';
  get diagnostics n = row_count; if n = 0 then raise exception 'sin permiso'; end if; end $$;
rollback to savepoint s;
savepoint s;
\echo '-- el operario no suma valores a un análisis ajeno (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000523';
insert into analisis_vino_valores (analisis_id, parametro_id, valor) select :'an1', id, 10 from parametros_analisis where codigo = 'alcohol';
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- dos semanas después la AV bajó: el último valor ya no alerta'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l52', 'fecha_muestra', current_date,
  'valores', jsonb_build_object(:'p_av', '0.6'))) is not null as ok;
select codigo, valor, alerta from v_analisis_ultimos where lote_id = :'l52' order by codigo;

\echo '-- catas: el operario carga la suya'
insert into catas (lote_id, nariz_descriptores, defectos, puntaje, dictamen, id_cliente)
  values (:'l52', 'Frutos rojos, especias', '{volatil}', 84, 'seguir', 'cata-52-1');
select catador_nombre is not null as con_catador, defectos, puntaje from v_catas where lote_id = :'l52';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- defecto inventado (debe fallar)'
insert into catas (lote_id, defectos, puntaje) values (:'l52', '{raro}', 80);
rollback to savepoint s;
savepoint s;
\echo '-- cata vacía (debe fallar)'
insert into catas (lote_id, boca_cuerpo) values (:'l52', 3);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- otro operario no edita la cata ajena (0 filas)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000523';
with u as (update catas set puntaje = 99 where lote_id = :'l52' returning 1) select count(*) as editadas from u;
\echo '-- el enólogo ajusta un límite y borra el análisis'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000521';
update parametros_analisis set alerta_max = 1.1 where codigo = 'acidez_volatil';
select alertas from v_analisis_vino where id = :'an1';
delete from analisis_vino where id = :'an1';
select count(*) as valores_que_quedan from analisis_vino_valores where analisis_id = :'an1';
select (r->>'analisis_alertas')::int as alertas, (r->>'lotes_sin_analisis') is not null as con_dato
  from resumen_bodega(current_date - 30, current_date) r;
\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from analisis_vino) + (select count(*) from v_analisis_ultimos) + (select count(*) from catas)
     + (select count(*) from parametros_analisis) as dist_ve;
rollback;

\echo '== 53. Bodega: límites por color (INV) y SO₂ molecular'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000531', 'enologo53@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000531';
insert into lotes_vino (nombre, regimen, estado, color) values ('Tinto 53', 'propio', 'en_crianza', 'tinto'), ('Blanco 53', 'propio', 'en_crianza', 'blanco');
select id as t53 from lotes_vino where nombre = 'Tinto 53' \gset
select id as b53 from lotes_vino where nombre = 'Blanco 53' \gset
select id as p_tot from parametros_analisis where codigo = 'so2_total' \gset
select id as p_lib from parametros_analisis where codigo = 'so2_libre' \gset
select id as p_ph from parametros_analisis where codigo = 'ph' \gset
select id as p_av from parametros_analisis where codigo = 'acidez_volatil' \gset
select id as p_mol from parametros_analisis where codigo = 'so2_molecular' \gset
\echo '-- límites ajustados'
select codigo, alerta_min, alerta_max from parametros_analisis where codigo in ('acidez_volatil','ph','so2_libre','so2_total','cobre') order by codigo;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000531';
\echo '-- 140 de SO₂ total: alerta en el tinto (máx 120), no en el blanco (170)'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'t53', 'valores', jsonb_build_object(:'p_tot', '140', :'p_lib', '30', :'p_ph', '3.6', :'p_av', '0.75'))) as an_t \gset
select guardar_analisis_vino(jsonb_build_object('lote_id', :'b53', 'valores', jsonb_build_object(:'p_tot', '140', :'p_lib', '30', :'p_ph', '3.6'))) as an_b \gset
select lote_codigo is not null as ok, alertas, alertas_detalle, so2_molecular from v_analisis_vino where id in (:'an_t', :'an_b') order by lote_nombre desc;
\echo '-- SO₂ molecular del lote y libre necesario (tinto objetivo 0,5; blanco 0,8)'
select color, so2_molecular, molecular_objetivo, libre_necesario, libre_faltante, sentido from v_so2_lotes where lote_id in (:'t53', :'b53') order by color;
select codigo, sentido from v_analisis_ultimos where lote_id = :'t53' and alerta order by codigo;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el SO₂ molecular no se carga a mano (debe fallar)'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'t53', 'valores', jsonb_build_object(:'p_mol', '0.6')));
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- el enólogo cambia el límite del tinto: deja de alertar'
update parametros_analisis_limites set alerta_max = 150 where parametro_id = :'p_tot' and color = 'tinto';
select alertas_detalle ? 'so2_total' as sigue_alerta from v_analisis_vino where id = :'an_t';
select (r->>'analisis_alertas')::int >= 2 as con_alertas from resumen_bodega(current_date - 30, current_date) r;
\echo '-- un distribuidor no ve límites'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from parametros_analisis_limites) + (select count(*) from v_so2_lotes) + (select count(*) from v_limites_analisis) as dist_ve;
rollback;

\echo '== 54. Bodega: reglas combinadas y recomendaciones'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000541', 'enologo54@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000542', 'operario54@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000541';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000542';
select count(*) as reglas from reglas_bodega;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000541';
select importar_vasijas('[
  {"establecimiento":"Bodega 54","sector":"Nave","codigo":"V54-1","tipo":"pileta","capacidad_l":"5000"},
  {"establecimiento":"Bodega 54","sector":"Nave","codigo":"V54-2","tipo":"pileta","capacidad_l":"5000"}
]'::jsonb, false) is not null as vasijas_ok;
select id as v541 from vasijas where codigo = 'V54-1' \gset
select id as v542 from vasijas where codigo = 'V54-2' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto','2026-06-01',
  'nuevo_lote', jsonb_build_object('nombre','Tinto 54','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v541','litros',1000))), true)->>'lote_id' as t54 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto','2026-06-01',
  'nuevo_lote', jsonb_build_object('nombre','Nuevo 54','color','blanco'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v542','litros',500))), true)->>'lote_id' as n54 \gset
update lotes_vino set estado = 'en_crianza' where id = :'t54';
update lotes_vino set estado = 'vino_nuevo' where id = :'n54';
select id as p_av from parametros_analisis where codigo = 'acidez_volatil' \gset
select id as p_lib from parametros_analisis where codigo = 'so2_libre' \gset
select id as p_ph from parametros_analisis where codigo = 'ph' \gset
select id as p_mal from parametros_analisis where codigo = 'malico' \gset
\echo '-- tinto en crianza: AV alta y molecular bajo; vino nuevo con málico'
select guardar_analisis_vino(jsonb_build_object('lote_id', :'t54', 'valores', jsonb_build_object(:'p_av', '0.75', :'p_lib', '15', :'p_ph', '3.85'))) is not null as ok;
select guardar_analisis_vino(jsonb_build_object('lote_id', :'n54', 'valores', jsonb_build_object(:'p_mal', '1.2', :'p_lib', '10', :'p_ph', '3.4'))) is not null as ok;
insert into catas (lote_id, defectos, dictamen) values (:'t54', '{brett}', 'corregir');
select lote_nombre, codigo, prioridad, jsonb_array_length(evidencia) as ev, vigente from v_recomendaciones where lote_id in (:'t54', :'n54') order by lote_nombre, orden;
\echo '-- el vino nuevo no pide sulfitar (FML en curso)'
select count(*) as pide_so2 from v_recomendaciones where lote_id = :'n54' and codigo = 'so2_mol_bajo';
\echo '-- orden desde la recomendación: queda enlazada'
select id as r_brett from reglas_bodega where codigo = 'brett_cata' \gset
select guardar_orden_trabajo(jsonb_build_object('titulo', 'Análisis de Brett', 'tipo', 'analisis', 'lote_id', :'t54', 'regla_id', :'r_brett'))->>'numero' is not null as orden;
select orden_numero is not null as con_orden from v_recomendaciones where lote_id = :'t54' and codigo = 'brett_cata';
\echo '-- posponer saca la recomendación de las vigentes'
insert into recomendaciones_pospuestas (lote_id, regla_id, hasta) select :'t54', id, current_date + 30 from reglas_bodega where codigo = 'cata_corregir';
select vigente from v_recomendaciones where lote_id = :'t54' and codigo = 'cata_corregir';
select (r->>'recomendaciones')::int > 0 as en_tablero from resumen_bodega(current_date - 30, current_date) r;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- regla con parámetro inventado (debe fallar)'
insert into reglas_bodega (codigo, nombre, recomendacion, condiciones) values ('x', 'X', 'x', '[{"codigo":"no_existe","sentido":"alto"}]');
rollback to savepoint s;
\echo '-- regla sin condiciones (debe fallar)'
insert into reglas_bodega (codigo, nombre, recomendacion, condiciones) values ('x', 'X', 'x', '[]');
rollback to savepoint s;
\echo '-- un operario no edita reglas (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000542';
do $$ declare n int; begin
  update reglas_bodega set prioridad = 'baja';
  get diagnostics n = row_count; if n = 0 then raise exception 'sin permiso'; end if; end $$;
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from reglas_bodega) + (select count(*) from v_recomendaciones) + (select count(*) from recomendaciones_pospuestas) as dist_ve;
rollback;

\echo '== 55. Bodega: muestras de vino a granel'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000551', 'enologo55@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000552', 'operario55@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000551';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000552';
insert into proveedores (razon_social) values ('Granelera 55 SA');
select id as prov55 from proveedores where razon_social = 'Granelera 55 SA' \gset
set local role authenticated;
\echo '-- el operario recibe dos muestras (una de proveedor dado de alta y otra solo con nombre)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000552';
insert into muestras_vino (proveedor_id, color, varietal, anada, litros_ofrecidos, fecha_recepcion, oferta_vence)
  values (:'prov55', 'tinto', 'Malbec', 2025, 20000, '2026-12-01', current_date + 5);
insert into muestras_vino (proveedor_nombre, color, varietal, litros_ofrecidos, fecha_recepcion) values ('Don Pedro', 'blanco', 'Torrontés', 8000, '2026-12-02');
select codigo, estado from muestras_vino order by numero;
select id as m1 from muestras_vino where varietal = 'Malbec' \gset
select id as m2 from muestras_vino where varietal = 'Torrontés' \gset
select id as p_av from parametros_analisis where codigo = 'acidez_volatil' \gset
select id as p_alc from parametros_analisis where codigo = 'alcohol' \gset
select id as p_ph from parametros_analisis where codigo = 'ph' \gset
select guardar_analisis_vino(jsonb_build_object('muestra_id', :'m1', 'motivo', 'otro',
  'valores', jsonb_build_object(:'p_av', '0.95', :'p_alc', '13.5', :'p_ph', '3.7'))) is not null as analisis_ok;
insert into catas (muestra_id, motivo, puntaje, dictamen, defectos) values (:'m1', 'otro', 86, 'apto', '{}');
\echo '-- el análisis de la muestra no aparece en las vistas de lotes'
select (select count(*) from v_analisis_vino) + (select count(*) from v_catas) + (select count(*) from v_analisis_ultimos) as en_lotes;
select proveedor, etapa, analisis, catas, puntaje, valores->>'alcohol' as alcohol, alertas->>'acidez_volatil' as av from v_muestras_vino where id = :'m1';
select proveedor, etapa from v_muestras_vino where id = :'m2';
\echo '-- el operario ve muestras pero no precios'
select count(*) as precios_operario from muestras_vino_precios;
\echo '-- admin carga el precio'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into muestras_vino_precios (muestra_id, precio_litro, moneda) values (:'m1', 850, 'ARS');
\echo '-- el enólogo aprueba con calificación'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000551';
select count(*) as precios_enologo from muestras_vino_precios;
update muestras_vino set estado = 'aprobada', calificacion = 'B', motivo_evaluacion = 'AV algo alta, apto corte' where id = :'m1';
update muestras_vino set estado = 'rechazada', motivo_evaluacion = 'Oxidado' where id = :'m2';
select codigo, estado, calificacion, evaluada_por is not null as firmada from muestras_vino order by numero;
\echo '-- admin compra 15000 L y el enólogo vincula el vino recibido'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update muestras_vino set estado = 'comprada', litros_comprados = 15000, motivo_compra = 'Precio bueno' where id = :'m1';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000551';
select importar_vasijas('[{"establecimiento":"Bodega 55","sector":"Nave","codigo":"V55-1","tipo":"pileta","capacidad_l":"20000"}]'::jsonb, false) is not null as vasija_ok;
select id as v551 from vasijas where codigo = 'V55-1' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto','2026-12-10',
  'nuevo_lote', jsonb_build_object('nombre','Malbec granel 55','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v551','litros',15000))), true)->>'lote_id' as l55 \gset
update muestras_vino set lote_id = :'l55' where id = :'m1';
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l55', 'valores', jsonb_build_object(:'p_av', '0.98', :'p_alc', '12.9', :'p_ph', '3.72'))) is not null as analisis_lote;
select codigo, valor_muestra, valor_lote, diferencia, fuera_tolerancia from v_muestras_contraste where muestra_id = :'m1' order by codigo;
select (r->>'muestras_fuera_tolerancia')::int as fuera, (r->>'muestras_sin_evaluar')::int as sin_evaluar from resumen_bodega(current_date - 30, current_date) r;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- muestra sin proveedor (debe fallar)'
insert into muestras_vino (color, litros_ofrecidos) values ('tinto', 100);
rollback to savepoint s;
\echo '-- análisis sin lote ni muestra (debe fallar)'
select guardar_analisis_vino(jsonb_build_object('valores', jsonb_build_object(:'p_av', '0.5')));
rollback to savepoint s;
\echo '-- rechazar sin motivo (debe fallar)'
insert into muestras_vino (proveedor_nombre, litros_ofrecidos) values ('X', 100) returning id as m3 \gset
update muestras_vino set estado = 'rechazada' where id = :'m3';
rollback to savepoint s;
\echo '-- comprar una muestra rechazada (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update muestras_vino set estado = 'comprada', litros_comprados = 100 where id = :'m2';
rollback to savepoint s;
\echo '-- comprar más litros que los ofrecidos (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update muestras_vino set estado = 'aprobada', calificacion = 'A' where id = :'m2';
update muestras_vino set estado = 'comprada', litros_comprados = 9000 where id = :'m2';
rollback to savepoint s;
\echo '-- el enólogo no decide la compra (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000551';
update muestras_vino set estado = 'descartada', motivo_compra = 'no' where id = :'m2';
rollback to savepoint s;
\echo '-- el operario no aprueba (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000552';
do $$ declare n int; begin
  update muestras_vino set estado = 'aprobada', calificacion = 'A' where varietal = 'Torrontés';
  get diagnostics n = row_count; if n = 0 then raise exception 'sin permiso'; end if; end $$;
rollback to savepoint s;
\echo '-- el enólogo no carga precios (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000551';
insert into muestras_vino_precios (muestra_id, precio_litro) values (:'m2', 1);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from muestras_vino) + (select count(*) from v_muestras_vino) + (select count(*) from muestras_vino_precios) as dist_ve;
rollback;

\echo '== 56. Bodega: asistente con IA (consultas y tope diario)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000561', 'enologo56@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000562', 'operario56@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000563', 'enologo56b@prueba.com');
update perfiles set rol = 'enologo' where id in ('00000000-0000-0000-0000-000000000561', '00000000-0000-0000-0000-000000000563');
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000562';
insert into lotes_vino (nombre, regimen, estado) values ('Lote 56', 'propio', 'en_crianza');
select id as l56 from lotes_vino where nombre = 'Lote 56' \gset
update config_ia_bodega set consultas_por_dia = 2;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000561';
insert into consultas_ia_bodega (lote_id, pregunta, contexto) values (:'l56', ' ¿Qué hago con la volátil? ', '{"lote":"L"}') returning id as c1 \gset
update consultas_ia_bodega set estado = 'lista', respuesta = '{"resumen":"ok"}', modelo = 'm', tokens_entrada = 10, tokens_salida = 5 where id = :'c1';
select pregunta, estado, terminada_en is not null as terminada, decision from consultas_ia_bodega where id = :'c1';
\echo '-- otro enólogo no pisa la respuesta, pero puede marcarla útil'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000563';
update consultas_ia_bodega set respuesta = '{"resumen":"trucho"}', decision = 'util', nota_decision = 'Sirvió' where id = :'c1';
select respuesta->>'resumen' as resumen, decision, decidida_por is not null as firmada from consultas_ia_bodega where id = :'c1';
select lote_codigo is not null as con_lote, pedido_por_nombre is not null as con_nombre from v_consultas_ia_bodega where id = :'c1';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- el operario no consulta (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000562';
insert into consultas_ia_bodega (lote_id, contexto) values (:'l56', '{}');
rollback to savepoint s;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000563';
\set ON_ERROR_STOP 1
insert into consultas_ia_bodega (lote_id, contexto) values (:'l56', '{}');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- tercera consulta en 24 h con tope 2 (debe fallar)'
insert into consultas_ia_bodega (lote_id, contexto) values (:'l56', '{}');
rollback to savepoint s;
\echo '-- el enólogo no cambia el tope (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000561';
do $$ declare n int; begin
  update config_ia_bodega set consultas_por_dia = 100;
  get diagnostics n = row_count; if n = 0 then raise exception 'sin permiso'; end if; end $$;
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from consultas_ia_bodega) + (select count(*) from v_consultas_ia_bodega) + (select count(*) from config_ia_bodega) as dist_ve;
rollback;

\echo '== 57. Bodega: embotellado (lote de vino → botellas en el depósito)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000571', 'enologo57@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000572', 'operario57@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000571';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000572';
insert into depositos (nombre, tipo) values ('Depósito 57', 'propio');
select id as dep57 from depositos where nombre = 'Depósito 57' \gset
select id as prod57 from productos where sku = 'TN-CF' \gset
insert into insumos (codigo, nombre, categoria, unidad) values ('BT57', 'Botella 57', 'botella', 'u'), ('TP57', 'Tapón 57', 'tapon', 'u'),
  ('VN57', 'Vino granel 57', 'vino', 'L');
insert into recetas (producto_id, insumo_id, cantidad) select :'prod57', id, case codigo when 'VN57' then 0.75 else 1 end
  from insumos where codigo in ('BT57', 'TP57', 'VN57');
insert into proveedores (razon_social) values ('Productor 57');
select id as prov57 from proveedores where razon_social = 'Productor 57' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select mover_deposito(:'dep57', 'ingreso', current_date, jsonb_build_array(
  jsonb_build_object('insumo_id', (select id from insumos where codigo = 'BT57'), 'cantidad', 2000),
  jsonb_build_object('insumo_id', (select id from insumos where codigo = 'TP57'), 'cantidad', 2000)));
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
select importar_vasijas('[{"establecimiento":"Bodega 57","sector":"Nave","codigo":"V57-1","tipo":"tanque","capacidad_l":"2000"},
                          {"establecimiento":"Bodega 57","sector":"Nave","codigo":"V57-2","tipo":"tanque","capacidad_l":"2000"},
                          {"establecimiento":"Bodega 57","sector":"Nave","codigo":"V57-3","tipo":"tanque","capacidad_l":"2000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v571 from vasijas where codigo = 'V57-1' \gset
select id as v572 from vasijas where codigo = 'V57-2' \gset
select id as v573 from vasijas where codigo = 'V57-3' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 60,
  'nuevo_lote', jsonb_build_object('nombre','CF 57','color','tinto','estado','listo',
     'composicion', jsonb_build_array(jsonb_build_object('varietal','Cabernet Franc','anada',2024,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v571','litros',1000),
                             jsonb_build_object('lote','nuevo','vasija_id',:'v572','litros',500))), true)->>'lote_id' as l57 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 60,
  'nuevo_lote', jsonb_build_object('nombre','Terceros 57','color','tinto','regimen','terceros','propietario_id', :'prov57'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v573','litros',800))), true)->>'lote_id' as l57t \gset
\echo '-- admin planifica 1800 botellas desde las dos vasijas'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select planificar_embotellado(jsonb_build_object('lote_id', :'l57', 'producto_id', :'prod57', 'deposito_id', :'dep57',
  'botellas_plan', 1800, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v571', 'litros', 1000),
                                                      jsonb_build_object('vasija_id', :'v572', 'litros', 400)))) as e57 \gset
select codigo like 'E__-____' as codigo_ok, estado, producto_nombre, formato_ml, litros_vasijas, litros_envasados from v_embotellados where id = :'e57';
\echo '-- controles: sin análisis pre-embotellado, sin cata'
select nivel, control from controles_embotellado(:'e57') order by control;
select insumo, total, stock from insumos_embotellado(:'e57') order by insumo;
\echo '-- el enólogo carga el análisis y la cata y vuelven los controles'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
select guardar_analisis_vino(jsonb_build_object('lote_id', :'l57', 'motivo', 'pre_embotellado', 'fecha_muestra', current_date - 2,
  'valores', jsonb_build_object((select id from parametros_analisis where codigo = 'alcohol'), '13.8'))) is not null as analisis_ok;
insert into catas (lote_id, motivo, puntaje, dictamen, defectos) values (:'l57', 'pre_embotellado', 90, 'apto', '{}');
select nivel, control from controles_embotellado(:'e57', 1400) order by control;
\echo '-- registra 1400 botellas con 1060 L (merma 10 L)'
select registrar_embotellado(:'e57', jsonb_build_object('fecha', current_date, 'botellas', 1400,
  'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v571', 'litros', 1000),
                               jsonb_build_object('vasija_id', :'v572', 'litros', 60))))->>'merma_l' as merma;
select estado, botellas, litros_usados, merma_l, movimiento_numero is not null as con_mov, produccion_id is not null as con_prod from v_embotellados where id = :'e57';
select vasija_id = :'v571' as v1, saldo from v_existencias where lote_id = :'l57' order by saldo;
select estado from lotes_vino where id = :'l57';
select (select origen || '>' || destino || ':' || litros from flujo_vino(current_date - 1, current_date) where destino = 'embotellado') as flujo;
\echo '-- en el depósito: entran 1400 botellas, salen botellas y tapones, el vino de la receta no se toca'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select (select sum(cantidad) from movimientos_deposito where deposito_id = :'dep57' and producto_id = :'prod57') as botellas_producto,
       (select sum(cantidad) from movimientos_deposito where deposito_id = :'dep57' and insumo_id = (select id from insumos where codigo = 'BT57')) as botellas_vacias,
       (select coalesce(sum(cantidad), 0) from movimientos_deposito where deposito_id = :'dep57' and insumo_id = (select id from insumos where codigo = 'VN57')) as vino_insumo;
select cantidad, notas like 'Embotellado E%' as nota from producciones where id = (select produccion_id from embotellados where id = :'e57');
\echo '-- trazabilidad del lote embotellado'
select count(*) as lotes_en_arbol from trazabilidad_lote(:'l57');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- registrar de nuevo (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
select registrar_embotellado(:'e57', jsonb_build_object('botellas', 1, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 1))));
rollback to savepoint s;
\echo '-- planificar vino de terceros (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select planificar_embotellado(jsonb_build_object('lote_id', :'l57t', 'producto_id', :'prod57', 'deposito_id', :'dep57',
  'botellas_plan', 10, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v573', 'litros', 10))));
rollback to savepoint s;
\echo '-- el enólogo no planifica (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
select planificar_embotellado(jsonb_build_object('lote_id', :'l57', 'producto_id', :'prod57', 'deposito_id', :'dep57',
  'botellas_plan', 10, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 10))));
rollback to savepoint s;
\echo '-- más botellas que vino (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select planificar_embotellado(jsonb_build_object('lote_id', :'l57', 'producto_id', :'prod57', 'deposito_id', :'dep57',
  'botellas_plan', 100, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 70)))) as e57b \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
select registrar_embotellado(:'e57b', jsonb_build_object('botellas', 100, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 70))));
rollback to savepoint s;
\echo '-- con alertas sin aceptar (debe fallar): sin análisis pre-embotellado reciente'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select planificar_embotellado(jsonb_build_object('lote_id', :'l57', 'producto_id', :'prod57', 'deposito_id', :'dep57',
  'botellas_plan', 50, 'fecha_plan', current_date, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 40)))) as e57c \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
update analisis_vino set fecha_muestra = current_date - 60 where lote_id = :'l57';
select registrar_embotellado(:'e57c', jsonb_build_object('botellas', 50, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 38))));
rollback to savepoint s;
\echo '-- el operario no registra (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select planificar_embotellado(jsonb_build_object('lote_id', :'l57', 'producto_id', :'prod57', 'deposito_id', :'dep57',
  'botellas_plan', 50, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 40)))) as e57d \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000572';
select registrar_embotellado(:'e57d', jsonb_build_object('botellas', 50, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v572', 'litros', 38))));
rollback to savepoint s;
\echo '-- su producción no se anula desde Producción (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select anular_produccion((select produccion_id from embotellados where id = :'e57'));
rollback to savepoint s;
\echo '-- el enólogo no anula uno registrado (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000571';
select anular_embotellado(:'e57', 'error');
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- el admin lo anula: vuelve el vino, salen las botellas, vuelven los insumos'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select anular_embotellado(:'e57', 'Se cargó mal');
select estado, motivo_anulacion from embotellados where id = :'e57';
select sum(saldo) as litros_lote from v_existencias where lote_id = :'l57';
select (select sum(cantidad) from movimientos_deposito where deposito_id = :'dep57' and producto_id = :'prod57') as botellas_producto,
       (select sum(cantidad) from movimientos_deposito where deposito_id = :'dep57' and insumo_id = (select id from insumos where codigo = 'BT57')) as botellas_vacias;
\echo '-- un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from embotellados) + (select count(*) from v_embotellados) + (select count(*) from embotellado_vasijas) as dist_ve;
rollback;

\echo '== 58. Stock de la bodega visible para la red y pedidos con / sin stock'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000581', 'cliente58@prueba.com');
select id as cli58 from clientes where razon_social = 'Vinoteca Palermo' \gset
update perfiles set rol = 'cliente', cliente_id = :'cli58' where id = '00000000-0000-0000-0000-000000000581';
insert into depositos (nombre, tipo, direccion) values ('Depósito 58', 'propio', 'Ruta 40 km 3'), ('Oculto 58', 'propio', null);
select id as dep58 from depositos where nombre = 'Depósito 58' \gset
select id as oculto58 from depositos where nombre = 'Oculto 58' \gset
select id as p58 from productos where sku = 'TN-MAL' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update depositos set visible_red = true where id = :'dep58';
select mover_deposito(:'dep58', 'ingreso', current_date, jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 30)));
select mover_deposito(:'oculto58', 'ingreso', current_date, jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 99)));
\echo '-- el distribuidor ve solo el depósito visible y solo el disponible (stock y reservado en null)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select deposito, sku, stock, reservado, disponible from stock_red() where sku = 'TN-MAL';
select nombre, direccion from depositos_red() where nombre like '%58';
\echo '-- el cliente del portal ya no lo ve (0061): stock_red() le da Sin permiso (ver prueba 75)'
\echo '-- pide 50 retirando: 30 con stock (retiro) y 20 sin stock, vinculados'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select enviar_pedido(jsonb_build_object('deposito_id', :'dep58', 'entrega', 'retira', 'fecha_retiro', current_date + 2,
  'fecha_necesidad', current_date + 20, 'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 50)))) as r58 \gset
select (:'r58'::jsonb->>'con_stock')::uuid as con58, (:'r58'::jsonb->>'sin_stock')::uuid as sin58 \gset
select numero is not null as con_ok, estado, entrega, fecha_retiro = current_date + 2 as retiro_ok, sin_stock, unidades,
       sin_stock_id = :'sin58' as vinculado from v_pedidos where id = :'con58';
select estado, sin_stock, estado_stock, unidades, pedido_origen_id = :'con58' as origen_ok from v_pedidos where id = :'sin58';
\echo '-- lo pedido con stock queda reservado: disponible 0; lo sin stock pendiente no reserva'
select disponible from stock_red() where sku = 'TN-MAL';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select stock, reservado, disponible from stock_red() where sku = 'TN-MAL' and deposito = 'Depósito 58';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- otro pedido sin fecha de necesidad (debe fallar: ya no hay stock)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select enviar_pedido(jsonb_build_object('deposito_id', :'dep58', 'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 1))));
rollback to savepoint s;
\echo '-- retira sin fecha de retiro (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select enviar_pedido(jsonb_build_object('distribuidor_id', (select id from distribuidores where cuit = '30-72222222-2'),
  'deposito_id', :'oculto58', 'entrega', 'retira', 'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 1))));
rollback to savepoint s;
\echo '-- el distribuidor no pide de un depósito oculto (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select enviar_pedido(jsonb_build_object('deposito_id', :'oculto58', 'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 1))));
rollback to savepoint s;
\echo '-- el cliente del portal no pide a la bodega (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000581';
select enviar_pedido(jsonb_build_object('deposito_id', :'dep58', 'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 1))));
rollback to savepoint s;
\echo '-- un usuario pendiente no ve el stock (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000ff';
select * from stock_red();
rollback to savepoint s;
\echo '-- confirmar el sin stock sin responder (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update pedidos set estado = 'confirmado' where id = :'sin58';
rollback to savepoint s;
\echo '-- cambiar estado_stock a mano (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update pedidos set estado_stock = 'aceptado', fecha_comprometida = current_date where id = :'sin58';
rollback to savepoint s;
\echo '-- el distribuidor no responde como bodega (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select responder_pedido_sin_stock(:'sin58', 'acepta', null, null);
rollback to savepoint s;
\echo '-- otro distribuidor no responde la propuesta ajena (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select responder_propuesta_stock(:'sin58', false, null);
rollback to savepoint s;
\echo '-- rechazar sin motivo (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select responder_pedido_sin_stock(:'sin58', 'rechaza', null, '  ');
rollback to savepoint s;
\echo '-- aceptar la propuesta cuando no hay propuesta (debe fallar)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select responder_propuesta_stock(:'sin58', true, null);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- la bodega propone otra fecha y el distribuidor la acepta: queda confirmado y reserva'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select responder_pedido_sin_stock(:'sin58', 'propone', current_date + 30, 'Entra en la próxima producción');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select estado_stock, fecha_propuesta = current_date + 30 as propuesta_ok, respuesta_nota from v_pedidos where id = :'sin58';
select responder_propuesta_stock(:'sin58', true, 'Dale');
select estado, estado_stock, fecha_comprometida = current_date + 30 as comprometida_ok from v_pedidos where id = :'sin58';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select stock, reservado, disponible from stock_red() where sku = 'TN-MAL' and deposito = 'Depósito 58';
\echo '-- entra stock y se entregan los dos desde el depósito'
select mover_deposito(:'dep58', 'ingreso', current_date, jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 25)));
select stock, reservado, disponible from stock_red() where sku = 'TN-MAL' and deposito = 'Depósito 58';
select entregar_pedido_desde(:'con58', current_date, null, :'dep58');
select entregar_pedido_desde(:'sin58', current_date, null, :'dep58');
select stock, reservado, disponible from stock_red() where sku = 'TN-MAL' and deposito = 'Depósito 58';
\echo '-- interno: pide con stock directo (queda confirmado) y la bodega rechaza un sin stock'
select enviar_pedido(jsonb_build_object('distribuidor_id', (select id from distribuidores where cuit = '30-72222222-2'),
  'deposito_id', :'dep58', 'fecha_necesidad', current_date + 5,
  'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 8)))) as r58b \gset
select estado from pedidos where id = (:'r58b'::jsonb->>'con_stock')::uuid;
select responder_pedido_sin_stock((:'r58b'::jsonb->>'sin_stock')::uuid, 'rechaza', null, 'No vamos a producir más este año');
select estado, estado_stock from pedidos where id = (:'r58b'::jsonb->>'sin_stock')::uuid;
\echo '-- un distribuidor desiste de su pedido sin stock pendiente'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select enviar_pedido(jsonb_build_object('deposito_id', :'dep58', 'fecha_necesidad', current_date + 5,
  'items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 100)))) ->> 'sin_stock' as sin58c \gset
select responder_propuesta_stock(:'sin58c', false, 'Ya conseguí');
select estado, estado_stock from v_pedidos where id = :'sin58c';
\echo '-- sin depósito: como antes (un solo pedido, sin control de stock)'
select (enviar_pedido(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('producto_id', :'p58', 'cantidad', 500)))) ->> 'sin_stock') is null as sin_partir;
rollback;

\echo '== 59. Bodega: cortes planificados (borrador, estimado, etiqueta INV, optimizador, aprobación del jefe, ejecución)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000591', 'enologo59@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000592', 'jefe59@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000593', 'operario59@prueba.com');
update perfiles set rol = 'enologo' where id in ('00000000-0000-0000-0000-000000000591', '00000000-0000-0000-0000-000000000592');
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000593';
insert into proveedores (razon_social) values ('Productor 59');
select id as prov59 from proveedores where razon_social = 'Productor 59' \gset
set local role authenticated;
\echo '-- el admin marca al jefe de enología'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update perfiles set jefe_enologia = true where id = '00000000-0000-0000-0000-000000000592';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000591';
select es_jefe_enologia() as enologo_es_jefe;
select importar_vasijas('[{"establecimiento":"Bodega 59","sector":"Nave","codigo":"V59-1","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 59","sector":"Nave","codigo":"V59-2","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 59","sector":"Nave","codigo":"V59-3","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 59","sector":"Nave","codigo":"V59-4","tipo":"tanque","capacidad_l":"1000"},
                          {"establecimiento":"Bodega 59","sector":"Nave","codigo":"V59-5","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 59","sector":"Nave","codigo":"V59-6","tipo":"tanque","capacidad_l":"3000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v591 from vasijas where codigo = 'V59-1' \gset
select id as v592 from vasijas where codigo = 'V59-2' \gset
select id as v593 from vasijas where codigo = 'V59-3' \gset
select id as v594 from vasijas where codigo = 'V59-4' \gset
select id as v595 from vasijas where codigo = 'V59-5' \gset
select id as v596 from vasijas where codigo = 'V59-6' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial',
  'nuevo_lote', jsonb_build_object('nombre','Malbec 59','color','tinto','estado','en_crianza',
     'composicion', jsonb_build_array(jsonb_build_object('varietal','Malbec','anada',2024,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v591','litros',2000))), true)->>'lote_id' as lm \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial',
  'nuevo_lote', jsonb_build_object('nombre','CF 59','color','tinto','estado','listo',
     'composicion', jsonb_build_array(jsonb_build_object('varietal','Cabernet Franc','anada',2023,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v592','litros',1000))), true)->>'lote_id' as lc \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial',
  'nuevo_lote', jsonb_build_object('nombre','Petit 59','color','tinto','estado','listo',
     'composicion', jsonb_build_array(jsonb_build_object('varietal','Petit Verdot','anada',2024,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v593','litros',1000))), true)->>'lote_id' as lp \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial',
  'nuevo_lote', jsonb_build_object('nombre','Terceros 59','color','tinto','regimen','terceros','propietario_id', :'prov59'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v596','litros',500))), true)->>'lote_id' as lt \gset
-- análisis: alcohol 14,5 / 13,0 / 13,5; pH 3,7 / 3,5
select guardar_analisis_vino(jsonb_build_object('lote_id', :'lm', 'valores', jsonb_build_object(
  (select id from parametros_analisis where codigo = 'alcohol'), 14.5, (select id from parametros_analisis where codigo = 'ph'), 3.7,
  (select id from parametros_analisis where codigo = 'so2_total'), 80))) is not null as an1;
select guardar_analisis_vino(jsonb_build_object('lote_id', :'lc', 'valores', jsonb_build_object(
  (select id from parametros_analisis where codigo = 'alcohol'), 13.0, (select id from parametros_analisis where codigo = 'ph'), 3.5,
  (select id from parametros_analisis where codigo = 'so2_total'), 140))) is not null as an2;
select guardar_analisis_vino(jsonb_build_object('lote_id', :'lp', 'valores', jsonb_build_object(
  (select id from parametros_analisis where codigo = 'alcohol'), 13.5))) is not null as an3;

\echo '-- borrador: 1700 Malbec + 300 CF a V59-5 (no reserva nada)'
select guardar_corte(jsonb_build_object('nombre', 'Gran corte 59', 'nombre_lote', 'Blend 59',
  'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lm', 'litros', 1700), jsonb_build_object('lote_id', :'lc', 'litros', 300)),
  'destinos', jsonb_build_array(jsonb_build_object('vasija_id', :'v595', 'litros', 2000)))) as c59 \gset
select codigo like 'C__-____' as codigo_ok, estado, color, litros, lotes from v_cortes where id = :'c59';
select sum(reservado) as reservado_borrador from v_existencias where lote_id in (:'lm', :'lc');
select varietal, anada, pct from composicion_corte(:'c59');
select codigo, metodo, valor, minimo, maximo, cubre_pct, fuera from estimar_corte(:'c59') where codigo in ('alcohol','ph','so2_total') order by codigo;
select etiqueta_corte(:'c59')->>'nombre' as etiqueta, etiqueta_corte(:'c59')->>'tipo' as tipo, etiqueta_corte(:'c59')->'avisos' as avisos;
select nivel, control from controles_corte(:'c59') where nivel = 'bloqueo';
\echo '-- 80/20: sigue Malbec (no llega al 85 %) → bivarietal, con la añada sin llegar'
select guardar_corte(jsonb_build_object('id', :'c59', 'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lm', 'litros', 1600),
  jsonb_build_object('lote_id', :'lc', 'litros', 400))));
select etiqueta_corte(:'c59')->>'nombre' as etiqueta, etiqueta_corte(:'c59')->>'tipo' as tipo, jsonb_array_length(etiqueta_corte(:'c59')->'avisos') as avisos;
select nivel, control from controles_corte(:'c59') order by nivel, control;
\echo '-- tres lotes: Malbec + CF llegan al 85 %, el Petit Verdot no se nombra'
select guardar_corte(jsonb_build_object('id', :'c59', 'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lm', 'litros', 1000),
  jsonb_build_object('lote_id', :'lc', 'litros', 850), jsonb_build_object('lote_id', :'lp', 'litros', 150))));
select etiqueta_corte(:'c59')->>'nombre' as etiqueta, etiqueta_corte(:'c59')->'avisos'->>0 as aviso;

\echo '-- optimizador: 2000 L, alcohol 14, Malbec ≥ 60 %, Petit máx 10 %'
select guardar_corte(jsonb_build_object('id', :'c59', 'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lm', 'litros', 1000),
  jsonb_build_object('lote_id', :'lc', 'litros', 850), jsonb_build_object('lote_id', :'lp', 'litros', 150, 'max_pct', 10)))) is not null as limites;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) el operario no escribe el corte a mano'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000593';
update corte_vino_lotes set max_pct = 50 where corte_id = :'c59';
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) el operario no usa el optimizador'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000593';
select * from sugerir_corte(:'c59', '{"total_litros": 2000}');
rollback to savepoint s;
\set ON_ERROR_STOP 1
select rango, puntaje, (select sum((e->>'pct')::numeric) from jsonb_array_elements(mezcla) e) as suma_pct,
       (select (e->>'estimado')::numeric from jsonb_array_elements(estimado) e where e->>'codigo' = 'alcohol') as alcohol,
       (select (e->>'pct')::numeric from jsonb_array_elements(composicion) e where e->>'varietal' = 'Malbec') >= 60 as malbec_ok,
       coalesce((select (e->>'pct')::numeric from jsonb_array_elements(mezcla) e where (e->>'lote_id')::uuid = :'lp'), 0) <= 10 as petit_ok
from sugerir_corte(:'c59', jsonb_build_object('total_litros', 2000,
  'parametros', jsonb_build_array(jsonb_build_object('codigo', 'alcohol', 'valor', 14)),
  'varietales', jsonb_build_array(jsonb_build_object('varietal', 'Malbec', 'min_pct', 60))))
where rango = 1;
select aplicar_mezcla_corte(:'c59', (select mezcla from sugerir_corte(:'c59', jsonb_build_object('total_litros', 2000,
  'parametros', jsonb_build_array(jsonb_build_object('codigo', 'alcohol', 'valor', 14)),
  'varietales', jsonb_build_array(jsonb_build_object('varietal', 'Malbec', 'min_pct', 60)))) where rango = 1));
select sum(litros) as litros_aplicados from corte_vino_lotes where corte_id = :'c59';
select litros as destino from corte_vino_destinos where corte_id = :'c59';
select round(valor, 1) as alcohol_estimado from estimar_corte(:'c59') where codigo = 'alcohol';

\echo '-- corte de prueba: valores medidos junto al estimado'
select guardar_prueba_corte(:'c59', jsonb_build_object('puntaje', 91, 'notas', 'Buen equilibrio',
  'valores', jsonb_build_object('alcohol', 14.1, 'ph', 3.62)));
select codigo, round(valor, 1) as estimado, prueba from estimar_corte(:'c59') where codigo in ('alcohol','ph') order by codigo;

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) un enólogo que no es jefe no aprueba'
select aprobar_corte(:'c59');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) el operario no planifica'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000593';
select guardar_corte('{"nombre": "x"}');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) lote de un tercero en el corte'
select guardar_corte(jsonb_build_object('id', :'c59', 'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lt', 'litros', 100))));
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) el enólogo no se marca jefe a sí mismo'
update perfiles set jefe_enologia = true where id = '00000000-0000-0000-0000-000000000591' returning id;
select es_jefe_enologia();
select 1/0;
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) un operario no puede ser jefe de enología'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update perfiles set jefe_enologia = true where id = '00000000-0000-0000-0000-000000000593';
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) aprobar con más litros que los disponibles'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000592';
select guardar_corte(jsonb_build_object('id', :'c59', 'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lm', 'litros', 2500),
  jsonb_build_object('lote_id', :'lc', 'litros', 300)), 'destinos', jsonb_build_array(jsonb_build_object('vasija_id', :'v595', 'litros', 2800))));
select aprobar_corte(:'c59');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) destino con otro vino adentro'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000592';
select guardar_corte(jsonb_build_object('id', :'c59', 'destinos', jsonb_build_array(jsonb_build_object('vasija_id', :'v596', 'litros', 2000))));
select aprobar_corte(:'c59');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) ejecutar sin aprobar'
select ejecutar_corte(:'c59');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- el jefe aprueba: movimiento pendiente que reserva'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000592';
select (aprobar_corte(:'c59')->>'estado') as mov_estado;
select estado, movimiento_estado, lote_codigo is not null as lote_ok from v_cortes where id = :'c59';
select sum(reservado) = 2000 as reserva_2000 from v_existencias where lote_id in (:'lm', :'lc', :'lp');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) un corte aprobado no se edita'
select guardar_corte(jsonb_build_object('id', :'c59', 'nombre', 'otro'));
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) un enólogo no jefe no descarta un aprobado'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000591';
select descartar_corte(:'c59', 'no va');
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '-- ejecuta el enólogo: nace el lote con la composición'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000591';
select ejecutar_corte(:'c59');
select c.estado, l.tipo, l.nombre, l.estado as estado_lote, (select sum(saldo) from v_existencias e where e.lote_id = c.lote_id) as saldo
from cortes_vino c join lotes_vino l on l.id = c.lote_id where c.id = :'c59';
select varietal, anada, pct from lote_composicion where lote_id = (select lote_id from cortes_vino where id = :'c59') order by pct desc;
select (detalle->>'corte_id') = :'c59' as detalle_ok, tipo, estado from movimientos_vino where id = (select movimiento_id from cortes_vino where id = :'c59');

\echo '-- otro corte aprobado y descartado por el jefe: libera la reserva'
select guardar_corte(jsonb_build_object('nombre', 'Descartable',
  'lotes', jsonb_build_array(jsonb_build_object('lote_id', :'lc', 'litros', 100), jsonb_build_object('lote_id', :'lp', 'litros', 100)),
  'destinos', jsonb_build_array(jsonb_build_object('vasija_id', :'v594', 'litros', 200)))) as c59b \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000592';
select (aprobar_corte(:'c59b')->>'estado') as mov_estado;
select descartar_corte(:'c59b', 'Cambió el plan');
select estado, movimiento_estado, motivo_descarte from v_cortes where id = :'c59b';
select coalesce(sum(reservado), 0) as reservado_despues from v_existencias where lote_id in (:'lc', :'lp');
\echo '-- un distribuidor no ve cortes'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as cortes_distribuidor from cortes_vino;
rollback;

\echo '== 60. Bodega: costo por lote (origen, insumos, elaboración, guarda, financiero) y costo del vino embotellado'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000601', 'enologo60@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000602', 'operario60@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000601';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000602';
insert into depositos (nombre, tipo) values ('Insumos bodega 60', 'propio'), ('Depósito 60', 'propio');
select id as dep60i from depositos where nombre = 'Insumos bodega 60' \gset
select id as dep60 from depositos where nombre = 'Depósito 60' \gset
select id as prod60 from productos where sku = 'TN-CF' \gset
insert into insumos (codigo, nombre, categoria, unidad, categoria_id)
  values ('MB60', 'Metabisulfito 60', 'otro', 'kg', (select id from categorias_insumo where nombre = 'Sulfitos (SO₂)')),
         ('BT60', 'Botella 60', 'botella', 'u', (select id from categorias_insumo where clave = 'botella'));
insert into historial_costos_insumos (insumo_id, vigente_desde, costo) select id, current_date - 100, 2000 from insumos where codigo = 'MB60';
insert into recetas (producto_id, insumo_id, cantidad) select :'prod60', id, 1 from insumos where codigo = 'BT60';
insert into proveedores (razon_social) values ('Productor 60');
select id as prov60 from proveedores where razon_social = 'Productor 60' \gset
set local role authenticated;
\echo '-- las categorías enológicas son de bodega; la botella sigue en la Red'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select ambito, count(*) from categorias_insumo group by ambito order by ambito;
\echo '-- admin: depósito de insumos de bodega, tarifas y precio de la uva propia'
update config_costos_bodega set deposito_insumos_id = :'dep60i';
select mover_deposito(:'dep60i', 'ingreso', current_date - 90, jsonb_build_array(
  jsonb_build_object('insumo_id', (select id from insumos where codigo = 'MB60'), 'cantidad', 10)));
select mover_deposito(:'dep60', 'ingreso', current_date - 90, jsonb_build_array(
  jsonb_build_object('insumo_id', (select id from insumos where codigo = 'BT60'), 'cantidad', 1000)));
insert into tarifas_costo_bodega (vigente_desde, elaboracion_kg, guarda_litro_mes, guarda_barrica_litro_mes, tasa_anual)
  values (current_date - 100, 50, 3, 9, 36.5);
insert into costos_uva_propia (campania, varietal, precio_kg) values (extract(year from current_date - 50)::int, '', 300),
                                                                    (extract(year from current_date - 50)::int, 'Malbec', 320);
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000601';
select importar_vasijas('[{"establecimiento":"Bodega 60","sector":"Nave","codigo":"V60-1","tipo":"tanque","capacidad_l":"2000"},
                          {"establecimiento":"Bodega 60","sector":"Nave","codigo":"V60-2","tipo":"tanque","capacidad_l":"2000"},
                          {"establecimiento":"Bodega 60","sector":"Nave","codigo":"V60-3","tipo":"tanque","capacidad_l":"2000"},
                          {"establecimiento":"Bodega 60","sector":"Nave","codigo":"V60-4","tipo":"tanque","capacidad_l":"2000"},
                          {"establecimiento":"Bodega 60","sector":"Nave","codigo":"V60-5","tipo":"tanque","capacidad_l":"2000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v601 from vasijas where codigo = 'V60-1' \gset
select id as v602 from vasijas where codigo = 'V60-2' \gset
select id as v603 from vasijas where codigo = 'V60-3' \gset
select id as v604 from vasijas where codigo = 'V60-4' \gset
select id as v605 from vasijas where codigo = 'V60-5' \gset
\echo '-- lote A: saldo inicial 1000 L hace 60 días (el admin le pone 1000 $/L)'
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 60,
  'nuevo_lote', jsonb_build_object('nombre','CF 60','color','tinto','estado','listo',
     'composicion', jsonb_build_array(jsonb_build_object('varietal','Cabernet Franc','anada',2024,'pct',100))),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v601','litros',1000))), true)->>'lote_id' as la \gset
\echo '-- lote D: saldo inicial sin precio (queda incompleto) y lote de terceros (no se costea)'
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 10,
  'nuevo_lote', jsonb_build_object('nombre','Sin precio 60','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v604','litros',200))), true)->>'lote_id' as ld \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 10,
  'nuevo_lote', jsonb_build_object('nombre','Terceros 60','color','tinto','regimen','terceros','propietario_id', :'prov60'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v605','litros',300))), true)->>'lote_id' as lt \gset
\echo '-- lote B: 1000 kg de Malbec propio encubados hace 50 días en 700 L'
insert into recepciones_uva (fecha, regimen, varietal, bruto_kg) values (current_date - 50, 'propio', 'Malbec', 1000);
select id as r60 from recepciones_uva where varietal = 'Malbec' and fecha = current_date - 50 and bruto_kg = 1000 \gset
select encubar_uva(jsonb_build_object('recepciones', jsonb_build_array(:'r60'), 'fecha', current_date - 50,
  'nombre', 'Malbec 60', 'color', 'tinto',
  'items', jsonb_build_array(jsonb_build_object('vasija_id', :'v602', 'litros', 700))), true)->>'lote_id' as lb \gset
\echo '-- el operario usa 0,5 kg de metabisulfito en el lote A ayer (descuenta stock)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000602';
select registrar_uso_insumo(jsonb_build_object('lote_id', :'la', 'insumo_id', (select id from insumos_bodega() where codigo = 'MB60'),
  'cantidad', 0.5, 'fecha', current_date - 1))->>'usos' as usos;
select codigo, unidad, stock from insumos_bodega() where codigo = 'MB60';
\echo '-- un tratamiento con insumo que después se anula: el uso se anula y vuelve el stock'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000601';
select registrar_movimiento_vino(jsonb_build_object('tipo','tratamiento','detalle', jsonb_build_object('producto','Metabisulfito'),
  'items', jsonb_build_array(jsonb_build_object('lote_id', :'lb', 'vasija_id', :'v602', 'litros', 0))), true)->>'id' as mt \gset
select registrar_uso_insumo(jsonb_build_object('movimiento_id', :'mt', 'insumo_id', (select id from insumos_bodega() where codigo = 'MB60'), 'cantidad', 2))->>'usos' as usos_mov;
select stock as stock_con_tratamiento from insumos_bodega() where codigo = 'MB60';
select anular_movimiento_vino(:'mt', 'Me equivoqué');
select anulado, motivo_anulacion like 'Se anuló el movimiento%' as motivo from usos_insumo_bodega where movimiento_id = :'mt';
select stock as stock_despues from insumos_bodega() where codigo = 'MB60';
\echo '-- hoy: merma de 100 L en A y división de 350 L de B'
select registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','evaporacion',
  'items', jsonb_build_array(jsonb_build_object('lote_id', :'la', 'vasija_id', :'v601', 'litros', -100))), true)->>'estado' as merma;
select registrar_movimiento_vino(jsonb_build_object('tipo','division','nuevo_lote', jsonb_build_object('nombre','Malbec 60 parte'),
  'items', jsonb_build_array(jsonb_build_object('lote_id', :'lb', 'vasija_id', :'v602', 'litros', -350),
                             jsonb_build_object('lote','nuevo', 'vasija_id', :'v603', 'litros', 350))), true)->>'lote_id' as lb2 \gset
\echo '-- el admin carga el precio de origen del lote A y ve los costos'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into costos_origen_lote (lote_id, precio_litro) values (:'la', 1000);
-- A: origen 1.000.000; guarda 60 d × 1000 L × 3 $/mes = 6.000; financiero 10.000 + 1.001.000 × 5 % = 60.050; insumos 1.000
-- B: uva 1000 kg × 320 (Malbec) = 320.000; elaboración 1000 × 50 = 50.000; guarda 3.500; financiero 370.000 × 5 % = 18.500 → 392.000, la mitad pasa al sublote
select nombre, litros, origen, insumos, elaboracion, guarda, financiero, total, costo_litro, incompleto
  from costos_lotes() order by nombre;
\echo '-- los litros del cálculo coinciden con las existencias'
select count(*) as lotes_distintos from costos_lotes() c
 where c.litros <> (select coalesce(sum(saldo), 0) from v_existencias e where e.lote_id = c.lote_id);
select count(*) as terceros_en_costos from costos_lotes() where lote_id = :'lt';
\echo '-- embotellado de 600 botellas (450 L) del lote A: se lleva la mitad del costo'
select planificar_embotellado(jsonb_build_object('lote_id', :'la', 'producto_id', :'prod60', 'deposito_id', :'dep60',
  'botellas_plan', 600, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v601', 'litros', 450)))) as e60 \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000601';
select registrar_embotellado(:'e60', jsonb_build_object('fecha', current_date, 'botellas', 600, 'aceptar_alertas', true,
  'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v601', 'litros', 450))))->>'merma_l' as merma_embotellado;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select litros, costo_vino, costo_litro, costo_botella, incompleto from costos_embotellados();
select costo_vino_sugerido(:'prod60')->>'costo_botella' as sugerido_botella;
select litros, total from costos_lotes(current_date, :'la');
\echo '-- cargo a mano sobre el lote D y su costo en una fecha anterior'
insert into costos_lote_cargos (lote_id, fecha, concepto, importe, descripcion) values (:'ld', current_date, 'otros', 5000, 'Flete');
select otros, incompleto from costos_lotes(current_date, :'ld');
select litros as litros_a_hace_30 from costos_lotes(current_date - 30, :'la');
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) el enólogo no ve costos'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000601';
select count(*) from costos_lotes();
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) el enólogo no carga precios de origen'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000601';
insert into costos_origen_lote (lote_id, precio_litro) values (:'ld', 10);
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) un insumo de la Red no se usa en bodega'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000602';
select registrar_uso_insumo(jsonb_build_object('lote_id', :'la', 'insumo_id', (select id from insumos where codigo = 'BT60'), 'cantidad', 1));
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) más de lo que hay en el depósito de bodega'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000602';
select registrar_uso_insumo(jsonb_build_object('lote_id', :'la', 'insumo_id', (select id from insumos_bodega() where codigo = 'MB60'), 'cantidad', 100));
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) el operario no anula un uso'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000602';
select anular_uso_insumo((select id from usos_insumo_bodega where lote_id = :'la' limit 1), 'no');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) nadie ejecuta el cálculo interno'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select _calcular_costos_bodega(current_date);
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- el enólogo anula el uso del lote A; un distribuidor no ve usos ni tarifas'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000601';
select anular_uso_insumo((select id from usos_insumo_bodega where lote_id = :'la' and not anulado), 'Cargado de más');
select stock as stock_final from insumos_bodega() where codigo = 'MB60';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from usos_insumo_bodega) as usos_dist, (select count(*) from tarifas_costo_bodega) as tarifas_dist,
       (select count(*) from costos_uva_propia) as uva_dist;
rollback;

\echo '== 61. Lote de botella hasta el distribuidor (FIFO, traslados, anulación, recall)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000611', 'enologo61@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000611';
insert into depositos (nombre, tipo) values ('Depósito 61', 'propio'), ('Depósito 61 B', 'propio');
select id as dep61 from depositos where nombre = 'Depósito 61' \gset
select id as dep61b from depositos where nombre = 'Depósito 61 B' \gset
select id as prod61 from productos where sku = 'TN-SB' \gset
select id as dist61 from distribuidores where cuit = '30-72222222-2' \gset
insert into insumos (codigo, nombre, categoria, unidad) values ('BT61', 'Botella 61', 'botella', 'u');
insert into recetas (producto_id, insumo_id, cantidad) select :'prod61', id, 1 from insumos where codigo = 'BT61';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo '-- 50 botellas compradas hechas (quedan sin lote) y botellas vacías'
select mover_deposito(:'dep61', 'ingreso', current_date - 30, jsonb_build_array(
  jsonb_build_object('producto_id', :'prod61', 'cantidad', 50), jsonb_build_object('insumo_id', (select id from insumos where codigo = 'BT61'), 'cantidad', 2000)));
select mover_deposito(:'dep61b', 'ingreso', current_date - 30, jsonb_build_array(jsonb_build_object('insumo_id', (select id from insumos where codigo = 'BT61'), 'cantidad', 500)));
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000611';
select importar_vasijas('[{"establecimiento":"Bodega 61","sector":"Nave","codigo":"V61-1","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 61","sector":"Nave","codigo":"V61-2","tipo":"tanque","capacidad_l":"3000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v611 from vasijas where codigo = 'V61-1' \gset
select id as v612 from vasijas where codigo = 'V61-2' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 40,
  'nuevo_lote', jsonb_build_object('nombre','SB 61','color','blanco','estado','listo'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v611','litros',2000))), true)->>'lote_id' as l61 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','division','fecha_efecto', current_date - 35, 'nuevo_lote', jsonb_build_object('nombre','SB 61 parte'),
  'items', jsonb_build_array(jsonb_build_object('lote_id', :'l61', 'vasija_id', :'v611', 'litros', -500),
                             jsonb_build_object('lote','nuevo', 'vasija_id', :'v612', 'litros', 500))), true)->>'lote_id' as l61b \gset
\echo '-- dos embotellados del lote (100 botellas hace 20 días, 100 hace 10) y uno del sublote'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select planificar_embotellado(jsonb_build_object('lote_id', :'l61', 'producto_id', :'prod61', 'deposito_id', :'dep61',
  'botellas_plan', 100, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v611', 'litros', 75)))) as e1 \gset
select planificar_embotellado(jsonb_build_object('lote_id', :'l61', 'producto_id', :'prod61', 'deposito_id', :'dep61',
  'botellas_plan', 100, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v611', 'litros', 75)))) as e2 \gset
select planificar_embotellado(jsonb_build_object('lote_id', :'l61b', 'producto_id', :'prod61', 'deposito_id', :'dep61b',
  'botellas_plan', 100, 'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v612', 'litros', 75)))) as e3 \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000611';
select registrar_embotellado(:'e1', jsonb_build_object('fecha', current_date - 20, 'botellas', 100, 'aceptar_alertas', true,
  'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v611', 'litros', 75)))) is not null as e1_ok;
select registrar_embotellado(:'e2', jsonb_build_object('fecha', current_date - 10, 'botellas', 100, 'aceptar_alertas', true,
  'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v611', 'litros', 75)))) is not null as e2_ok;
select registrar_embotellado(:'e3', jsonb_build_object('fecha', current_date - 5, 'botellas', 100, 'aceptar_alertas', true,
  'vasijas', jsonb_build_array(jsonb_build_object('vasija_id', :'v612', 'litros', 75)))) is not null as e3_ok;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select coalesce(lote_botella, 'sin lote') as lote, cantidad from v_stock_lotes_botella where producto_id = :'prod61' and deposito_id = :'dep61' order by fecha_embotellado nulls first;
\echo '-- pedido de 120: salen primero las 50 sin lote y 70 del lote más viejo'
insert into pedidos (distribuidor_id, modalidad, estado) values (:'dist61', 'firme', 'confirmado') returning id as ped61 \gset
insert into pedido_items (pedido_id, producto_id, cantidad) values (:'ped61', :'prod61', 120);
select entregar_pedido_desde(:'ped61', current_date, null, :'dep61');
select coalesce(lote_botella, 'sin lote') as lote, botellas from lotes_botella_pedido(:'ped61');
\echo '-- traslado de 40 al depósito B: 30 del primero y 10 del segundo; un pedido de 35 desde B'
select trasladar(:'dep61', :'dep61b', current_date, jsonb_build_array(jsonb_build_object('producto_id', :'prod61', 'cantidad', 40))) is not null as traslado;
select deposito, coalesce(lote_botella, 'sin lote') as lote, cantidad from v_stock_lotes_botella where producto_id = :'prod61' order by deposito, fecha_embotellado;
insert into pedidos (distribuidor_id, modalidad, estado) values (:'dist61', 'firme', 'confirmado') returning id as ped61b \gset
insert into pedido_items (pedido_id, producto_id, cantidad) values (:'ped61b', :'prod61', 35);
select entregar_pedido_desde(:'ped61b', current_date, null, :'dep61b');
select coalesce(lote_botella, 'sin lote') as lote, botellas from lotes_botella_pedido(:'ped61b');
\echo '-- destinos de los embotellados y recall desde el lote de vino (incluye el sublote)'
select lote_botella, pedido_numero is not null as con_pedido, distribuidor is not null as con_dist, botellas
  from destinos_lote_botella(array[:'e1', :'e2']::uuid[]) order by lote_botella, botellas;
select nivel, lote_botella, botellas, en_depositos, distribuidores, botellas_entregadas from recall_lote_vino(:'l61') where lote_botella is not null order by nivel, lote_botella;
\echo '-- se anula el tercer embotellado: salen sus propias botellas'
select anular_embotellado(:'e3', 'Etiqueta mal impresa');
select coalesce(lote_botella, 'sin lote') as lote, cantidad from v_stock_lotes_botella where producto_id = :'prod61' and deposito_id = :'dep61b' order by fecha_embotellado;
\echo '-- la suma por lotes coincide con el stock de cada depósito'
select count(*) as depositos_distintos from (
  select deposito_id, sum(cantidad) c from movimientos_deposito where producto_id = :'prod61' and deposito_id in (:'dep61', :'dep61b') group by deposito_id) a
  join (select deposito_id, sum(cantidad) c from lotes_botella_movimientos where producto_id = :'prod61' group by deposito_id) b using (deposito_id)
 where a.c <> b.c;
\echo '-- el distribuidor ve los lotes de su pedido pero no la tabla ni el recall'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select (select count(*) from lotes_botella_movimientos) as filas_dist;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) recall como enólogo'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000611';
select * from recall_lote_vino(:'l61');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) el procesamiento interno no se ejecuta'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select _lote_botella_procesar(gen_random_uuid());
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 62. Río del vino (afluentes, cauces que se juntan, efluentes y balance por período)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000621', 'enologo62@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000621';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000621';
select importar_vasijas('[{"establecimiento":"Bodega 62","sector":"Nave","codigo":"V62-1","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 62","sector":"Nave","codigo":"V62-2","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 62","sector":"Nave","codigo":"V62-3","tipo":"tanque","capacidad_l":"3000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v621 from vasijas where codigo = 'V62-1' \gset
select id as v622 from vasijas where codigo = 'V62-2' \gset
select id as v623 from vasijas where codigo = 'V62-3' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 70,
  'nuevo_lote', jsonb_build_object('nombre','Río A','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v621','litros',1000))), true)->>'lote_id' as a62 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 40,
  'nuevo_lote', jsonb_build_object('nombre','Río B','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v622','litros',500))), true)->>'lote_id' as b62 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','corte','fecha_efecto', current_date - 20, 'nuevo_lote', jsonb_build_object('nombre','Río C'),
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'a62','vasija_id',:'v621','litros',-300),
                             jsonb_build_object('lote_id',:'b62','vasija_id',:'v622','litros',-200),
                             jsonb_build_object('lote','nuevo','vasija_id',:'v623','litros',500))), true)->>'lote_id' as c62 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','evaporacion','fecha_efecto', current_date - 10,
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'a62','vasija_id',:'v621','litros',-10))), true) is not null as merma_ok;
select registrar_movimiento_vino(jsonb_build_object('tipo','salida','fecha_efecto', current_date - 5, 'motivo', 'Venta a granel',
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'c62','vasija_id',:'v623','litros',-100))), true) is not null as salida_ok;
select rio_vino(current_date - 60, current_date, 'mes') as rio \gset
\echo '-- flujos del río (solo estos lotes)'
select case f->>'de' when :'a62' then 'A' when :'b62' then 'B' when :'c62' then 'C' else f->>'de' end as de,
       case f->>'a' when :'a62' then 'A' when :'b62' then 'B' when :'c62' then 'C' else f->>'a' end as a, (f->>'litros')::numeric as litros
  from jsonb_array_elements(:'rio'::jsonb->'flujos') f
 where f->>'de' in (:'a62', :'b62', :'c62') or f->>'a' in (:'a62', :'b62', :'c62')
 order by 1, 2;
\echo '-- saldo al inicio + entradas − salidas = saldo al final, por lote y período (0 diferencias)'
with r as (select :'rio'::jsonb as j),
s as (select x->>'lote' as lote, (x->>'b')::int as b, (x->>'litros')::numeric as l from r, jsonb_array_elements(j->'saldos') x),
f as (select (x->>'p')::int as p, x->>'de' as de, x->>'a' as a, (x->>'litros')::numeric as l from r, jsonb_array_elements(j->'flujos') x),
p as (select (x->>'i')::int as i from r, jsonb_array_elements(j->'periodos') x),
lt as (select unnest(array[:'a62', :'b62', :'c62']) as lote)
select count(*) as diferencias from lt cross join p
where abs(coalesce((select l from s where s.lote = lt.lote and s.b = p.i), 0)
        + coalesce((select sum(l) from f where f.a = lt.lote and f.p = p.i), 0)
        - coalesce((select sum(l) from f where f.de = lt.lote and f.p = p.i), 0)
        - coalesce((select l from s where s.lote = lt.lote and s.b = p.i + 1), 0)) > 0.01;
\echo '-- río de la familia de C: A y B son antecesores; la existencia de afuera no aparece'
select (select count(*) from jsonb_array_elements(rio_vino(current_date - 60, current_date, 'mes', :'c62')->'lotes')) as lotes_familia;
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) demasiados períodos'
select rio_vino(current_date - 800, current_date, 'semana');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar: sin permiso) un distribuidor no ve el río'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select jsonb_array_length(rio_vino(current_date - 60, current_date)->'lotes') as lotes_dist;
select 1/0 where (select jsonb_array_length(rio_vino(current_date - 60, current_date)->'lotes')) = 0;
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 63. Tablas de aforo (carga, cilindro, vacío, interpolación y permisos)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000631', 'enologo63@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000632', 'operario63@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000631';
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000632';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000631';
select importar_vasijas('[{"establecimiento":"Bodega 63","sector":"Nave","codigo":"V63-1","tipo":"tanque","capacidad_l":"10000"},
                          {"establecimiento":"Bodega 63","sector":"Nave","codigo":"V63-2","tipo":"tanque","capacidad_l":"20000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v631 from vasijas where codigo = 'V63-1' \gset
select id as v632 from vasijas where codigo = 'V63-2' \gset
\echo '-- tabla cargada a mano (altura del líquido)'
select guardar_aforo(:'v631', '{"medida":"altura","origen":"Certificado aforador","puntos":[{"cm":0,"litros":0},{"cm":100,"litros":3000},{"cm":200,"litros":6500},{"cm":300,"litros":9800}]}') as puntos;
select litros_aforo(:'v631', 0) as l0, litros_aforo(:'v631', 150) as l150, litros_aforo(:'v631', 250.5) as l250, litros_aforo(:'v631', 300) as l300;
\echo '-- tanque cilíndrico de 200 cm de diámetro y 600 de alto, medido por vacío'
select guardar_aforo(:'v632', '{"medida":"vacio","altura_total_cm":620,"cilindro":{"diametro_cm":200,"altura_cm":600,"paso_cm":10}}') as puntos;
select litros_aforo(:'v632', 20) as lleno, litros_aforo(:'v632', 320) as a_300_cm, litros_aforo(:'v632', 325) as a_295_cm;
select aforo_medida, aforo_altura_cm, aforo_origen from vasijas where id = :'v632';
\echo '-- el operario lee la tabla y convierte'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000632';
select count(*) as puntos_que_ve, litros_aforo(:'v631', 50) as l50 from vasijas_aforo where vasija_id = :'v631';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) el operario carga una tabla'
select guardar_aforo(:'v631', '{"puntos":[{"cm":0,"litros":0},{"cm":10,"litros":5}]}');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) medida fuera de la tabla'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000631';
select litros_aforo(:'v631', 301);
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) litros que bajan con la altura'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000631';
select guardar_aforo(:'v631', '{"puntos":[{"cm":0,"litros":0},{"cm":10,"litros":500},{"cm":20,"litros":400}]}');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) tabla que supera la capacidad'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000631';
select guardar_aforo(:'v631', '{"puntos":[{"cm":0,"litros":0},{"cm":400,"litros":12000}]}');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) vacío sin altura total'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000631';
select guardar_aforo(:'v631', '{"medida":"vacio","puntos":[{"cm":0,"litros":0},{"cm":100,"litros":3000}]}');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) un distribuidor no ve las tablas'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select 1/0 where (select count(*) from vasijas_aforo) = 0;
rollback to savepoint s;
\set ON_ERROR_STOP 1
\echo '-- borrar la tabla'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000631';
select guardar_aforo(:'v631', '{"puntos":[]}') as puntos;
select count(*) as quedan from vasijas_aforo where vasija_id = :'v631';
rollback;

\echo '== 64. Informe para el INV (existencias y movimientos por establecimiento, color y tenedor)'
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000641', 'enologo64@prueba.com');
update perfiles set rol = 'enologo' where id = '00000000-0000-0000-0000-000000000641';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000641';
select importar_vasijas('[{"establecimiento":"Bodega 64 A","sector":"Nave","codigo":"V64-1","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 64 A","sector":"Nave","codigo":"V64-2","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 64 A","sector":"Nave","codigo":"V64-3","tipo":"tanque","capacidad_l":"3000"},
                          {"establecimiento":"Bodega 64 B","sector":"Nave","codigo":"V64-4","tipo":"tanque","capacidad_l":"3000"}]'::jsonb, false) is not null as vasijas_ok;
select id as v641 from vasijas where codigo = 'V64-1' \gset
select id as v642 from vasijas where codigo = 'V64-2' \gset
select id as v643 from vasijas where codigo = 'V64-3' \gset
select id as v644 from vasijas where codigo = 'V64-4' \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 40,
  'nuevo_lote', jsonb_build_object('nombre','INV tinto','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v641','litros',1000))), true)->>'lote_id' as x64 \gset
select registrar_movimiento_vino(jsonb_build_object('tipo','saldo_inicial','fecha_efecto', current_date - 40,
  'nuevo_lote', jsonb_build_object('nombre','INV blanco','color','blanco'),
  'items', jsonb_build_array(jsonb_build_object('lote','nuevo','vasija_id',:'v642','litros',400))), true)->>'lote_id' as y64 \gset
\echo '-- en el período: traslado a otro establecimiento, corte de tinto con blanco, merma y despacho a granel'
select registrar_movimiento_vino(jsonb_build_object('tipo','trasiego','fecha_efecto', current_date - 20,
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'x64','vasija_id',:'v641','litros',-300),
                             jsonb_build_object('lote_id',:'x64','vasija_id',:'v644','litros',300))), true) is not null as traslado_ok;
select registrar_movimiento_vino(jsonb_build_object('tipo','corte','fecha_efecto', current_date - 15, 'nuevo_lote', jsonb_build_object('nombre','INV corte','color','tinto'),
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'x64','vasija_id',:'v641','litros',-100),
                             jsonb_build_object('lote_id',:'y64','vasija_id',:'v642','litros',-50),
                             jsonb_build_object('lote','nuevo','vasija_id',:'v643','litros',150))), true) is not null as corte_ok;
select registrar_movimiento_vino(jsonb_build_object('tipo','merma','merma_tipo','evaporacion','fecha_efecto', current_date - 10,
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'x64','vasija_id',:'v644','litros',-10))), true) is not null as merma_ok;
select registrar_movimiento_vino(jsonb_build_object('tipo','salida','fecha_efecto', current_date - 5, 'motivo', 'Venta a granel a Bodega Z',
  'items', jsonb_build_array(jsonb_build_object('lote_id',:'x64','vasija_id',:'v644','litros',-100))), true) is not null as despacho_ok;
select informe_inv(current_date - 30, current_date) as inv \gset
\echo '-- grupos (solo los de esta prueba)'
select g->>'establecimiento' as est, g->>'color' as color, g->>'tenedor' as tenedor, (g->>'inicial')::numeric as inicial,
       g->'conceptos' as conceptos, (g->>'final')::numeric as final
  from jsonb_array_elements(:'inv'::jsonb->'grupos') g where g->>'establecimiento' like 'Bodega 64%' order by 1, 2;
\echo '-- inicial + conceptos = final en cada grupo (0 diferencias) y el final coincide con las vasijas'
select count(*) as diferencias from jsonb_array_elements(:'inv'::jsonb->'grupos') g
 where abs((g->>'inicial')::numeric + coalesce((select sum(value::numeric) from jsonb_each_text(g->'conceptos')), 0) - (g->>'final')::numeric) > 0.01;
select (select sum((g->>'final')::numeric) from jsonb_array_elements(:'inv'::jsonb->'grupos') g where g->>'establecimiento' like 'Bodega 64%') as final_informe,
       (select sum(litros) from v_vasijas where codigo like 'V64-%') as en_vasijas;
select d->>'motivo' as motivo, (d->>'litros')::numeric as litros, d->>'establecimiento' as est
  from jsonb_array_elements(:'inv'::jsonb->'despachos') d where d->>'establecimiento' like 'Bodega 64%';
\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) período al revés'
select informe_inv(current_date, current_date - 1);
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) período de más de 13 meses'
select informe_inv(current_date - 500, current_date);
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar: sin permiso) un distribuidor no ve nada'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select 1/0 where jsonb_array_length(informe_inv(current_date - 30, current_date)->'grupos') = 0;
rollback to savepoint s;
\set ON_ERROR_STOP 1
rollback;

\echo '== 65. Compras: solicitud → aprobación → cotización → OC → recepción → factura (tres vías) y necesidades'
begin;
update config_avisos set activo = true;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000651', 'enologo65@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000652', 'operario65@prueba.com'),
                                          ('00000000-0000-0000-0000-000000000653', 'enologo65b@prueba.com');
update perfiles set rol = 'enologo' where id in ('00000000-0000-0000-0000-000000000651', '00000000-0000-0000-0000-000000000653');
update perfiles set rol = 'operario_bodega' where id = '00000000-0000-0000-0000-000000000652';
insert into proveedores (razon_social, email, dias_pago) values ('Enológica 65 SA', 'ventas@enologica65.com', 30), ('Química 65 SRL', 'q@q65.com', 15);
select id as prov65 from proveedores where razon_social = 'Enológica 65 SA' \gset
select id as prov65b from proveedores where razon_social = 'Química 65 SRL' \gset
insert into insumos (codigo, nombre, unidad, stock_minimo, plazo_reposicion_dias) values ('MBS65', 'Metabisulfito 65', 'kg', 20, 10);
select id as ins65 from insumos where codigo = 'MBS65' \gset
select id as dep65 from depositos where tipo = 'propio' order by created_at limit 1 \gset

set local role authenticated;
\echo '-- el operario pide 25 kg de metabisulfito (sin precios)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000652';
select crear_solicitud_compra(jsonb_build_object('ambito','bodega','fecha_necesidad', current_date + 20, 'motivo','Sulfitado post FML',
  'items', jsonb_build_array(jsonb_build_object('insumo_id', :'ins65', 'cantidad', 25)))) as sol65 \gset
select estado, renglones, detalle from v_solicitudes_compra where id = :'sol65';
\echo '-- el operario no ve órdenes de compra ni cotizaciones (0 filas)'
select (select count(*) from ordenes_compra) as oc, (select count(*) from cotizaciones_compra) as cot;
\echo '-- avisos a aprobadores (admins y enólogos)'
reset role;
select count(*) > 0 as avisado from avisos where tipo = 'solicitud_compra' and referencia_id = :'sol65';
set local role authenticated;

\echo '-- aprueba otro enólogo'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000651';
select resolver_solicitud_compra(:'sol65', true, 'OK, urgente');
select estado, resuelto_por_nombre is not null as firmado from v_solicitudes_compra where id = :'sol65';

\echo '-- compras (admin) carga dos cotizaciones y arma la OC desde la mejor'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select id as item65 from solicitud_compra_items where solicitud_id = :'sol65' \gset
select guardar_cotizacion_compra(jsonb_build_object('solicitud_id', :'sol65', 'proveedor_id', :'prov65', 'plazo_entrega_dias', 5, 'forma_pago','Transferencia', 'dias_pago', 30,
  'items', jsonb_build_array(jsonb_build_object('item_id', :'item65', 'precio_unitario', 1000, 'alicuota_iva', 21)))) as cot65 \gset
select guardar_cotizacion_compra(jsonb_build_object('solicitud_id', :'sol65', 'proveedor_id', :'prov65b', 'plazo_entrega_dias', 3, 'forma_pago','eCheq 30 días',
  'items', jsonb_build_array(jsonb_build_object('item_id', :'item65', 'precio_unitario', 1100)))) is not null as cot_b;
select proveedor, neto, total, renglones_cotizados from v_cotizaciones_compra where solicitud_id = :'sol65' order by neto;
select guardar_orden_compra(jsonb_build_object('cotizacion_id', :'cot65', 'deposito_id', :'dep65')) as oc65 \gset
select codigo, estado, neto, iva, total, forma_pago, dias_pago from v_ordenes_compra where id = :'oc65';
select estado from solicitudes_compra where id = :'sol65';
select emitir_orden_compra(:'oc65');
select enviar_orden_compra(:'oc65', 'ventas@enologica65.com');
select estado, email_envio from ordenes_compra where id = :'oc65';
select count(*) as email_oc, bool_and(html like '%OC-%' and html like '%Metabisulfito 65%') as html_ok from avisos where tipo = 'orden_compra' and referencia_id = :'oc65';

\echo '-- el operario recibe 15 kg (parcial) contra la OC, sin precios'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000652';
select count(*) as renglones_a_recibir from ordenes_compra_a_recibir() where orden_id = :'oc65';
select orden_item_id as oi65 from ordenes_compra_a_recibir() where orden_id = :'oc65' \gset
select recibir_orden_compra(:'oc65', jsonb_build_object('remito','R-0001-123', 'items', jsonb_build_array(jsonb_build_object('orden_item_id', :'oi65', 'cantidad', 15)))) is not null as rec1;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select estado, recibido_pct from v_ordenes_compra where id = :'oc65';
select sum(cantidad) as stock_mbs from movimientos_deposito where insumo_id = :'ins65';
\echo '-- necesidades: con 15 en stock y 10 en camino no falta (mínimo 20)'
select stock, en_camino, faltante, estado from v_necesidades_compra where insumo_id = :'ins65';
\echo '-- factura por lo recibido (15 × 1000 = 15.000 neto) → cuenta del proveedor'
select facturar_orden_compra(:'oc65', jsonb_build_object('numero','A-0001-00000065','neto',15000,'iva',3150)) is not null as fac1;
select tipo, importe, vencimiento = current_date + 30 as vence_ok, orden_compra_id = :'oc65' as vinculada from cc_proveedores where proveedor_id = :'prov65';
select facturado, a_facturar_neto from v_ordenes_compra where id = :'oc65';
\echo '-- recibe el resto y se factura; la OC queda cerrada'
select recibir_orden_compra(:'oc65', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('orden_item_id', :'oi65', 'cantidad', 10)))) is not null as rec2;
select facturar_orden_compra(:'oc65', jsonb_build_object('numero','A-0001-00000066','neto',10000,'iva',2100)) is not null as fac2;
select estado from ordenes_compra where id = :'oc65';

\echo '-- embotellado planificado: la receta pide insumos y aparecen en necesidades con fecha para pedir'
insert into insumos (codigo, nombre, unidad, plazo_reposicion_dias) values ('COR65', 'Corcho 65', 'u', 30);
select id as cor65 from insumos where codigo = 'COR65' \gset
select id as prod65 from productos order by created_at limit 1 \gset
insert into recetas (producto_id, insumo_id, cantidad) values (:'prod65', :'cor65', 1) on conflict do nothing;
reset role;
insert into lotes_vino (nombre, color) values ('Lote 65', 'tinto') returning id as lote65 \gset
insert into embotellados (codigo, fecha_plan, lote_id, producto_id, producto_nombre, formato_ml, deposito_id, deposito_nombre, botellas_plan)
select 'E65-TEST', current_date + 40, :'lote65', :'prod65', 'x', 750, :'dep65', 'x', 600;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select necesidad_plan, faltante, sugerido, fecha_pedir = current_date + 40 - 30 - 7 as fecha_ok, estado from v_necesidades_compra where insumo_id = :'cor65';

\set ON_ERROR_STOP 0
savepoint s;
\echo '-- (debe fallar) el enólogo no aprueba su propia solicitud'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000651';
select resolver_solicitud_compra(crear_solicitud_compra(jsonb_build_object('fecha_necesidad', current_date + 5,
  'items', jsonb_build_array(jsonb_build_object('nombre','Bentonita','cantidad',5)))), true, null);
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) rechazar sin motivo'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000652';
select crear_solicitud_compra(jsonb_build_object('fecha_necesidad', current_date + 5, 'items', jsonb_build_array(jsonb_build_object('nombre','Bentonita','cantidad',5)))) as s2 \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000651';
select resolver_solicitud_compra(:'s2', false, ' ');
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) un distribuidor no pide compras'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select crear_solicitud_compra(jsonb_build_object('fecha_necesidad', current_date + 5, 'items', jsonb_build_array(jsonb_build_object('nombre','x','cantidad',1))));
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) recibir más de lo pedido (+10 % de tolerancia)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select guardar_orden_compra(jsonb_build_object('proveedor_id', :'prov65', 'deposito_id', :'dep65', 'forma_pago', 'Contado', 'fecha_entrega', current_date + 3,
  'items', jsonb_build_array(jsonb_build_object('insumo_id', :'ins65', 'cantidad', 10, 'precio_unitario', 1000)))) as oc2 \gset
select emitir_orden_compra(:'oc2');
select recibir_orden_compra(:'oc2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('orden_item_id', (select id from orden_compra_items where orden_id = :'oc2'), 'cantidad', 12))));
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar, P0B49) factura con diferencia de precio sin motivo; con motivo pasa'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select guardar_orden_compra(jsonb_build_object('proveedor_id', :'prov65', 'deposito_id', :'dep65', 'forma_pago', 'Contado', 'fecha_entrega', current_date + 3,
  'items', jsonb_build_array(jsonb_build_object('insumo_id', :'ins65', 'cantidad', 10, 'precio_unitario', 1000)))) as oc3 \gset
select emitir_orden_compra(:'oc3');
select recibir_orden_compra(:'oc3', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('orden_item_id', (select id from orden_compra_items where orden_id = :'oc3'), 'cantidad', 10)))) is not null;
savepoint s2;
select facturar_orden_compra(:'oc3', jsonb_build_object('numero','B-1','neto',11000,'iva',0));
rollback to savepoint s2;
select facturar_orden_compra(:'oc3', jsonb_build_object('numero','B-1','neto',11000,'iva',0,'aceptar_diferencia','Aumento de lista aceptado')) is not null as con_motivo_ok;
select diferencia_pct, diferencia_aceptada from facturas_compra where orden_id = :'oc3';
select 1/0;
rollback to savepoint s;
savepoint s;
\echo '-- (debe fallar) un vendedor emite una OC por encima del monto sin admin'
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000654', 'vendedor65@prueba.com');
update perfiles set rol = 'vendedor' where id = '00000000-0000-0000-0000-000000000654';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000654';
select emitir_orden_compra(guardar_orden_compra(jsonb_build_object('proveedor_id', :'prov65', 'deposito_id', :'dep65', 'forma_pago', 'Contado', 'fecha_entrega', current_date + 3,
  'items', jsonb_build_array(jsonb_build_object('descripcion', 'Filtros', 'cantidad', 1, 'precio_unitario', 500)))));
rollback to savepoint s;
\set ON_ERROR_STOP 1

\echo '== 66. Tienda: color, foto y texto del producto (0050) =='
update productos set color = 'tinto', imagen = 'x/foto.jpg', descripcion_tienda = 'Malbec de altura' where id = (select id from productos order by sku limit 1);
select color = 'tinto' and imagen = 'x/foto.jpg' as color_y_foto from productos where id = (select id from productos order by sku limit 1);
select count(*) = 15 as precios_cliente_15_columnas from information_schema.routines r join information_schema.parameters pa on pa.specific_name = r.specific_name where r.routine_name = 'precios_cliente' and pa.parameter_mode = 'OUT';
savepoint s66;
\set ON_ERROR_STOP 0
\echo 'debe fallar: color inexistente'
update productos set color = 'verde' where id = (select id from productos order by sku limit 1);
rollback to savepoint s66;
\set ON_ERROR_STOP 1

\echo '== 67. Portal: el cliente pide por caja cerrada (0051) =='
reset role;
update clientes set activo = true where id = :'cli';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000067', 'caja@vinotecapalermo.com.ar');
update perfiles set rol = 'cliente', cliente_id = :'cli', activo = true where id = '00000000-0000-0000-0000-000000000067';
update productos set unidades_por_caja = 6 where id = :'p1';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000067';
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 12))) as pc67 \gset
select sum(cantidad) = 12 as doce_botellas_ok from pedido_cliente_items where pedido_id = :'pc67';
savepoint s67;
\set ON_ERROR_STOP 0
\echo 'debe fallar: 7 botellas con caja x 6'
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 7)));
rollback to savepoint s67;
\set ON_ERROR_STOP 1
reset role;
rollback;

\echo '== 68. Derivar un pedido de cliente a otro distribuidor (0052) =='
begin;
update clientes set activo = true where id = :'cli';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000068', 'otro@vinotecapalermo.com.ar');
update perfiles set rol = 'cliente', cliente_id = :'cli', activo = true where id = '00000000-0000-0000-0000-000000000068';
select distribuidor_id as otro_dist from perfiles where id = :'otro_user' \gset
update distribuidores set activo = true, tipo = 'distribuidor' where id = :'otro_dist';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select ajustar_stock(:'otro_dist', :'p1', 'firme', 5, 'Prueba 68');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000068';
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 2))) as pc68 \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
savepoint s68;
\set ON_ERROR_STOP 0
\echo 'debe fallar: derivar a un distribuidor inexistente'
select derivar_pedido_cliente(:'pc68', null, gen_random_uuid());
rollback to savepoint s68;
\set ON_ERROR_STOP 1
select derivar_pedido_cliente(:'pc68', 'Lo lleva otro', :'otro_dist');
select distribuidor_id = :'otro_dist' as va_al_otro, distribuidor_original_id = :'cli_dist' as guarda_el_original, estado = 'derivado' as derivado
from pedidos_cliente where id = :'pc68';
select (select distribuidor_id from clientes where id = :'cli') = :'cli_dist' as el_cliente_no_cambia;
-- el distribuidor del cliente ya no lo ve; el elegido sí, con el contacto del cliente
set local request.jwt.claim.sub = :'dist_user';
select count(*) = 0 as original_no_lo_ve from pedidos_cliente where id = :'pc68';
select count(*) = 0 as original_sin_contacto from clientes_de_pedidos(array[:'pc68'::uuid]);
set local request.jwt.claim.sub = :'otro_user';
select count(*) = 1 as elegido_lo_ve from pedidos_cliente where id = :'pc68';
select razon_social = 'Vinoteca Palermo' as elegido_ve_el_cliente from clientes_de_pedidos(array[:'pc68'::uuid]);
select confirmar_pedido_cliente(:'pc68');
select entregar_pedido_cliente(:'pc68', current_date, 'R-68') as venta68 \gset
select distribuidor_id = :'otro_dist' as venta_del_elegido from ventas where id = :'venta68';
reset role;
select cliente_id = :'cli' as venta_con_el_cliente from ventas where id = :'venta68';
rollback;

\echo '== 69. Pedido de cliente: aceptar una parte y venta directa (0053) =='
begin;
update clientes set activo = true where id = :'cli';
update productos set unidades_por_caja = 6 where id = :'p1';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000069', 'parcial@vinotecapalermo.com.ar');
update perfiles set rol = 'cliente', cliente_id = :'cli', activo = true where id = '00000000-0000-0000-0000-000000000069';
insert into depositos (nombre) values ('Depósito prueba 69') returning id as dep69 \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select mover_deposito(:'dep69', 'ingreso', current_date, jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 12)), 'Prueba 69');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000069';
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id', :'p1', 'cantidad', 18))) as pc69 \gset
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select derivar_pedido_cliente(:'pc69');
select id as it69 from pedido_cliente_items where pedido_id = :'pc69' \gset
set local request.jwt.claim.sub = :'dist_user';
savepoint s69;
\set ON_ERROR_STOP 0
\echo 'debe fallar: aceptar botellas sueltas'
select confirmar_pedido_cliente(:'pc69', jsonb_build_array(jsonb_build_object('item_id', :'it69', 'cantidad', 7)));
rollback to savepoint s69;
\echo 'debe fallar: aceptar más de lo pedido'
select confirmar_pedido_cliente(:'pc69', jsonb_build_array(jsonb_build_object('item_id', :'it69', 'cantidad', 24)));
rollback to savepoint s69;
\echo 'debe fallar: aceptar nada'
select confirmar_pedido_cliente(:'pc69', jsonb_build_array(jsonb_build_object('item_id', :'it69', 'cantidad', 0)));
rollback to savepoint s69;
\set ON_ERROR_STOP 1
select confirmar_pedido_cliente(:'pc69', jsonb_build_array(jsonb_build_object('item_id', :'it69', 'cantidad', 6)));
select cantidad = 6 and cantidad_pedida = 18 as acepto_una_caja from pedido_cliente_items where id = :'it69';
reset role;
select id as resto69 from pedidos_cliente where pedido_origen_id = :'pc69' \gset
select estado = 'enviado' as resto_vuelve_a_la_bodega, (select sum(cantidad) from pedido_cliente_items where pedido_id = :'resto69') = 12 as resto_12
from pedidos_cliente where id = :'resto69';
set local role authenticated;
-- el resto va directo de la bodega: el distribuidor no lo ve
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select derivar_pedido_cliente(:'resto69', 'Lo mandamos de la bodega', null, true);
set local request.jwt.claim.sub = :'dist_user';
select count(*) = 0 as distribuidor_no_ve_directo from pedidos_cliente where id = :'resto69';
savepoint s69b;
\set ON_ERROR_STOP 0
\echo 'debe fallar: el distribuidor confirma una venta directa'
select confirmar_pedido_cliente(:'resto69');
rollback to savepoint s69b;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
savepoint s69c;
\set ON_ERROR_STOP 0
\echo 'debe fallar: confirmar una venta directa sin cuenta ni depósito'
select confirmar_pedido_cliente(:'resto69');
rollback to savepoint s69c;
\echo 'debe fallar: la cuenta directa nueva necesita lista'
select confirmar_venta_directa(:'resto69', jsonb_build_object('deposito_id', :'dep69'));
rollback to savepoint s69c;
\set ON_ERROR_STOP 1
reset role;
\echo '== 70. Venta directa: cuenta, conceptos, participación, envío y portal (0054, 0055) =='
update config_venta_directa set pct_distribuidor = 5, flete_importe = 1000, flete_gratis_desde = 999999999;
select lista_precio_id as lista69 from distribuidores where id = :'cli_dist' \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select confirmar_venta_directa(:'resto69', jsonb_build_object('deposito_id', :'dep69', 'lista_id', :'lista69', 'pct_distribuidor', 10)) ? 'cuenta_id' as venta_directa_confirmada;
reset role;
select id as cuenta69 from distribuidores where cliente_id = :'cli' \gset
select tipo = 'revendedor_directo' as cuenta_directa_creada, dias_pago = 0 as contado, lista_precio_id = :'lista69' as con_lista from distribuidores where id = :'cuenta69';
select id as ped69, numero as ped69_n from pedidos where pedido_cliente_id = :'resto69' \gset
select estado = 'confirmado' as pedido_bodega_confirmado, distribuidor_id = :'cuenta69' as a_la_cuenta from pedidos where id = :'ped69';
select estado = 'confirmado' as cliente_confirmado, pct_distribuidor = 10 as pct_guardado from pedidos_cliente where id = :'resto69';
select bool_and(precio_final is not null) as precio_de_la_lista from pedido_cliente_items where pedido_id = :'resto69';
select count(*) = 1 as flete_automatico from pedido_cargos where pedido_id = :'ped69' and tipo = 'flete' and automatico;
set local role authenticated;
set local request.jwt.claim.sub = :'dist_user';
select count(*) = 0 as distribuidor_no_ve_la_cuenta from distribuidores where id = :'cuenta69';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select agregar_cargo_pedido(:'ped69', 'embalaje', 'Embalaje de regalo', 500) is not null as concepto_agregado;
savepoint s70;
\set ON_ERROR_STOP 0
\echo 'debe fallar: entregar la venta directa desde el pedido del cliente'
select entregar_pedido_cliente(:'resto69');
rollback to savepoint s70;
\set ON_ERROR_STOP 1
select entregar_pedido_desde(:'ped69', current_date, null, :'dep69');
reset role;
select estado = 'entregado' as cliente_sigue_al_pedido from pedidos_cliente where id = :'resto69';
select coalesce(sum(cantidad), 0) = 0 as deposito_descontado from movimientos_deposito where deposito_id = :'dep69' and producto_id = :'p1';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select facturar_pedido(:'ped69', current_date, 'A-0069', null) is not null as facturado;
savepoint s70b;
\set ON_ERROR_STOP 0
\echo 'debe fallar: concepto en un pedido facturado'
select agregar_cargo_pedido(:'ped69', 'urgente', 'Entrega urgente', 100);
rollback to savepoint s70b;
\set ON_ERROR_STOP 1
reset role;
select importe = (select sum(subtotal) from pedido_items where pedido_id = :'ped69') + 1500 as factura_con_conceptos
from cc_movimientos where pedido_id = :'ped69' and tipo = 'factura';
select -importe = round((select sum(subtotal) from pedido_items where pedido_id = :'ped69') * 0.10, 2) as participacion_10
from cc_movimientos where distribuidor_id = :'cli_dist' and comprobante = 'PART-' || :'ped69_n';
-- envío con transportista
select id as tr70 from proveedores where activo order by razon_social limit 1 \gset
update proveedores set transportista = true where id = :'tr70';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select guardar_envio(jsonb_build_object('pedido_id', :'ped69', 'transportista_id', :'tr70', 'costo_estimado', 3000, 'remito', 'R-70')) as env70 \gset
reset role;
select count(*) = 1 as flete_pendiente from pendientes_pago where id = (select pendiente_id from envios where id = :'env70') and not anulado and importe = 3000;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select avanzar_envio(:'env70', 'en_viaje');
select facturar_envios(:'tr70', array[:'env70'::uuid], current_date, 'B-0070', 3200) is not null as factura_transportista;
reset role;
select anulado as pendiente_anulado from pendientes_pago where id = (select pendiente_id from envios where id = :'env70');
select importe = 3200 as deuda_con_transportista from cc_proveedores where id = (select factura_id from envios where id = :'env70');
-- portal del cliente
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000069';
select count(*) = 1 as cliente_ve_su_envio from envios_seguimiento(null, array[:'resto69'::uuid]) where estado = 'en_viaje';
select (mi_cuenta_directa()->>'saldo')::numeric > 0 as cliente_ve_su_deuda;
select informar_pago_cliente(jsonb_build_object('importe', 1000, 'medio', 'transferencia')) is not null as pago_informado;
select (mi_cuenta_directa()->>'por_confirmar')::numeric = 1000 as pago_por_confirmar;
select count(*) = 0 as cliente_no_lee_envios from envios;
set local request.jwt.claim.sub = :'dist_user';
select count(*) = 0 as distribuidor_no_ve_envio_ajeno from envios_seguimiento(array[:'ped69'::uuid]);
rollback;

\echo '71) Carteles de la tienda (0056): campaña o texto arriba, stock de su distribuidor abajo'
begin;
select distribuidor_id as da, id as ca from clientes where distribuidor_id=(select distribuidor_id from clientes group by 1 order by count(*) desc limit 1) limit 1 \gset
select id as db from distribuidores where id<>:'da' and tipo='distribuidor' limit 1 \gset
insert into clientes(distribuidor_id,razon_social) values(:'db','Cliente B') returning id as cb \gset
select lista_precio_id as l from distribuidores where id=:'da' \gset
update distribuidores set lista_precio_id=:'l', muestra_stock=true where id in(:'da',:'db');
insert into auth.users(id,email) values('00000000-0000-0000-0000-0000000000a1','a@x.x'),('00000000-0000-0000-0000-0000000000b1','b@x.x'),('00000000-0000-0000-0000-0000000000d1','d@x.x');
insert into perfiles(id,nombre,rol,activo,distribuidor_id) select id,'x','distribuidor',true,:'db' from auth.users where email in('a@x.x','b@x.x','d@x.x') on conflict do nothing;
update perfiles set activo=true,rol='cliente',cliente_id=:'ca',distribuidor_id=null where id='00000000-0000-0000-0000-0000000000a1';
update perfiles set activo=true,rol='cliente',cliente_id=:'cb',distribuidor_id=null where id='00000000-0000-0000-0000-0000000000b1';
update perfiles set activo=true,rol='distribuidor',distribuidor_id=:'db' where id='00000000-0000-0000-0000-0000000000d1';
update campanas set activa=false;
insert into productos(sku,nombre,marca,unidades_por_caja,stock_minimo,cartel_tienda) select 'T'||g,'T'||g,'T',6,30,case when g=4 then 'Destacado' end from generate_series(1,6) g;
insert into lista_precio_items(lista_id,producto_id,precio_distribuidor,precio_sugerido_mayorista) select :'l',id,1,2 from productos where marca='T';
insert into movimientos_stock(distribuidor_id,producto_id,modalidad,cantidad,tipo,fecha) select :'da',p.id,'firme',v.c,'ajuste_conteo',current_date from (values('T1',5),('T2',12),('T3',30),('T5',36)) v(s,c) join productos p on p.sku=v.s;
insert into movimientos_stock(distribuidor_id,producto_id,modalidad,cantidad,tipo,fecha) select :'db',id,'firme',100,'ajuste_conteo',current_date from productos where sku='T1';
insert into pedidos_cliente(cliente_id,distribuidor_id,estado) values(:'ca',:'da','confirmado') returning id as pc \gset
insert into pedido_cliente_items(pedido_id,producto_id,producto,sku,cantidad) select :'pc',id,nombre,sku,36 from productos where sku='T5';
create function pg_temp.camp(n text,t text,d date,h date,todos boolean,s text) returns void language plpgsql as $f$ declare i uuid; begin
 insert into campanas(nombre,tipo,descuento_pct,compra_unidades,bonifica_unidades,desde,hasta,todos_distribuidores,todos_productos,activa,audiencia)
 values(n,t::tipo_campana,case when t='porcentaje' then 10 end,case when t<>'porcentaje' then 11 end,case when t<>'porcentaje' then 1 end,d,h,true,todos,true,(case when n='dist' then 'distribuidores' else 'clientes_red' end)::audiencia_campana) returning id into i;
 insert into campana_productos(campana_id,producto_id) select i,id from productos where sku=any(string_to_array(s,',')); end $f$;
select pg_temp.camp('a','porcentaje',current_date-2,current_date+5,false,'T1,T2,T4');
select pg_temp.camp('b','bonificacion',current_date-2,current_date+5,false,'T2,T3');
select pg_temp.camp('futura','porcentaje',current_date+3,current_date+9,false,'T6');
select pg_temp.camp('dist','porcentaje',current_date-2,current_date+5,false,'T5');
create temp table noms as select id,sku from productos where marca='T'; grant select on noms to authenticated;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-0000000000a1';
select string_agg(sku || ':' || coalesce(cartel, '-') || ':' || situacion, ' ' order by sku)
  = 'T1:10 % off:sin_stock T2:En promoción:ultimas T3:11 + 1:disponible T4:10 % off:sin_stock T5:-:sin_stock T6:-:sin_stock' as carteles_cliente_a
from carteles_cliente() join noms on id = producto_id;
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id',(select id from noms where sku='T1'),'cantidad',6))) is not null as sin_stock_se_pide_igual;
select (select count(*) from movimientos_stock) + (select count(*) from stock_minimos) = 0 as cliente_no_lee_cantidades;
savepoint s71a;
\set ON_ERROR_STOP 0
\echo 'debe fallar: el cliente no fija mínimos'
select guardar_stock_minimo((select id from noms where sku='T1'), 5);
rollback to savepoint s71a;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub='00000000-0000-0000-0000-0000000000b1';
select situacion = 'disponible' as cliente_b_ve_su_distribuidor from carteles_cliente() join noms on id=producto_id where sku='T1';
set local request.jwt.claim.sub='00000000-0000-0000-0000-0000000000d1';
select guardar_stock_minimo((select id from noms where sku='T1'), 200, :'da');
select bool_and(distribuidor_id = :'db' and minimo = 200) as solo_fija_el_suyo from stock_minimos;
savepoint s71b;
\set ON_ERROR_STOP 0
\echo 'debe fallar: no se escribe la tabla directo'
insert into stock_minimos values (:'db', (select id from noms where sku='T2'), 1);
rollback to savepoint s71b;
\set ON_ERROR_STOP 1
set local request.jwt.claim.sub='00000000-0000-0000-0000-0000000000b1';
select situacion = 'ultimas' as con_minimo_propio from carteles_cliente() join noms on id=producto_id where sku='T1';
reset role;
update distribuidores set muestra_stock = false where id = :'db';
update campanas set activa = false;
set local role authenticated;
select count(situacion) = 0 as apagado_sin_situacion, count(*) filter (where cartel = 'Destacado') = 1 as texto_manual from carteles_cliente();
rollback;

\echo '72) Productos (0057): borrador fuera de la tienda, foto original y texto alternativo'
begin;
select distribuidor_id as da, id as ca from clientes where distribuidor_id=(select distribuidor_id from clientes group by 1 order by count(*) desc limit 1) limit 1 \gset
select lista_precio_id as l from distribuidores where id=:'da' \gset
insert into auth.users(id,email) values('00000000-0000-0000-0000-0000000000a7','a7@x.x');
insert into perfiles(id,nombre,rol,activo,cliente_id) values('00000000-0000-0000-0000-0000000000a7','x','cliente',true,:'ca') on conflict (id) do update set rol='cliente',activo=true,cliente_id=:'ca',distribuidor_id=null;
insert into productos(sku,nombre,marca,unidades_por_caja) select 'B'||g,'B'||g,'B',6 from generate_series(1,2) g;
insert into lista_precio_items(lista_id,producto_id,precio_distribuidor,precio_sugerido_mayorista) select :'l',id,1,2 from productos where marca='B';
update productos set en_tienda=false, imagen_original='x/original.jpg', imagen_alt='Botella B2' where sku='B2';
select bool_and(en_tienda) as arranca_publicado from productos where sku<>'B2';
create temp table nb as select id,sku from productos where marca='B'; grant select on nb to authenticated;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-0000000000a7';
select string_agg(nb.sku, ',' order by nb.sku) = 'B1' as borrador_no_se_ve from precios_cliente() pc join nb on nb.id = pc.producto_id;
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id',(select id from nb where sku='B1'),'cantidad',6))) is not null as publicado_se_pide;
savepoint s72;
\set ON_ERROR_STOP 0
\echo 'debe fallar: el cliente no pide un borrador'
select crear_pedido_cliente(jsonb_build_array(jsonb_build_object('producto_id',(select id from nb where sku='B2'),'cantidad',6)));
rollback to savepoint s72;
\set ON_ERROR_STOP 1
reset role;
savepoint s72b;
\set ON_ERROR_STOP 0
\echo 'debe fallar: texto alternativo de más de 200'
update productos set imagen_alt = repeat('x', 201) where sku='B1';
rollback to savepoint s72b;
\set ON_ERROR_STOP 1
rollback;

\echo '73) Resúmenes en la base (0058): los totales coinciden con sumar las filas'
begin;
insert into pendientes_pago(concepto,importe,vencimiento) values ('P73a',100,current_date-5),('P73b',50,current_date+10),('P73c',25,current_date+60);
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
select (select total from resumen_pendientes_pago(current_date)) = (select coalesce(sum(saldo),0) from v_pendientes_pago where saldo>0) as pendientes_total_ok,
       (select vencido from resumen_pendientes_pago(current_date)) = (select coalesce(sum(saldo),0) from v_pendientes_pago where saldo>0 and vencimiento<current_date) as pendientes_vencido_ok,
       (select proximos_30 from resumen_pendientes_pago(current_date)) = (select coalesce(sum(saldo),0) from v_pendientes_pago where saldo>0 and vencimiento between current_date and current_date+30) as pendientes_30_ok;
select (select coalesce(sum(importe),0) from resumen_cheques(current_date)) = (select coalesce(sum(importe),0) from cheques where estado in ('en_cartera','depositado','emitido')) as cheques_ok;
select r.consignacion_importe = (select coalesce(sum(importe),0) from v_consignacion_a_facturar)
   and r.pedidos_importe = (select coalesce(sum(importe),0) from v_pedidos_a_facturar where estado='entregado') as a_facturar_ok
  from resumen_a_facturar(null) r;
select r.consignacion_importe = (select coalesce(sum(importe),0) from v_consignacion_a_facturar where distribuidor_id=d.id) as a_facturar_uno_ok
  from (select id from distribuidores limit 1) d, resumen_a_facturar(array[d.id]) r;
reset role;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-00000000000b';
select (select consignacion_importe from resumen_a_facturar(null)) = (select coalesce(sum(importe),0) from v_consignacion_a_facturar) as distribuidor_suma_lo_suyo,
       (select total from resumen_pendientes_pago(current_date)) = 0 as distribuidor_no_ve_pendientes;
reset role;
savepoint s73;
\set ON_ERROR_STOP 0
\echo 'debe fallar: sin sesión no se ejecuta'
set local role anon;
select * from resumen_cheques(current_date);
rollback to savepoint s73;
\set ON_ERROR_STOP 1
\echo '74) Hora de Argentina (0059): la base y las conexiones nuevas usan America/Argentina/Buenos_Aires'
do $$
declare conf text[];
begin
  select setconfig into conf from pg_db_role_setting where setrole = 0 and setdatabase = (select oid from pg_database where datname = current_database());
  assert 'TimeZone=America/Argentina/Buenos_Aires' = any(conf) or 'timezone=America/Argentina/Buenos_Aires' = any(conf), 'la base no tiene la zona horaria: ' || coalesce(conf::text, 'sin configuración');
  assert current_setting('TimeZone') = 'America/Argentina/Buenos_Aires', 'la sesión no usa la hora de Argentina';
  assert current_date = (now() at time zone 'America/Argentina/Buenos_Aires')::date, 'current_date no es el día argentino';
  -- 23:30 de Argentina del 31/12 sigue siendo 31/12 (en UTC ya sería 1/1)
  assert ('2026-12-31 23:30:00-03'::timestamptz)::date = date '2026-12-31', 'una hora de la noche cambia de día';
end $$;
rollback;
\echo '75) Pedido de cliente cargado por la bodega y stock de la bodega cerrado al cliente (0061)'
begin;
select c.id as cli75, p.id as p75
  from clientes c join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo and p.en_tienda
  where c.activo and d.activo order by c.razon_social, p.sku limit 1 \gset
\set caja75 6
update productos set unidades_por_caja = :caja75 where id = :'p75';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000751', 'cliente75@prueba.com');
update perfiles set rol = 'cliente', cliente_id = :'cli75' where id = '00000000-0000-0000-0000-000000000751';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75 * 2)),
  'Llamó por teléfono', current_date + 3) as ped75 \gset
select pc.estado, pc.cliente_id = :'cli75' as su_cliente, pc.creado_por = '00000000-0000-0000-0000-00000000000a' as cargado_por_admin,
       pc.observaciones, i.cantidad = :caja75 * 2 as cantidad_ok, i.precio_referencia is not null as precio_de_la_base
  from pedidos_cliente pc join pedido_cliente_items i on i.pedido_id = pc.id where pc.id = :'ped75';
\echo '-- el cliente lo ve en Mis pedidos y lo puede cancelar'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000751';
select count(*) = 1 as cliente_lo_ve from pedidos_cliente where id = :'ped75';
select cancelar_pedido_cliente(:'ped75');
select estado from pedidos_cliente where id = :'ped75';
\echo '-- el distribuidor sigue viendo el stock de la bodega'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) >= 0 as distribuidor_ve_stock from stock_red();
savepoint s75;
\set ON_ERROR_STOP 0
\echo 'debe fallar: el cliente ya no ve el stock de la bodega'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000751';
select * from stock_red();
rollback to savepoint s75;
\echo 'debe fallar: ni sus depósitos'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000751';
select * from depositos_red();
rollback to savepoint s75;
\echo 'debe fallar: un distribuidor no carga a nombre de un cliente'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75)));
rollback to savepoint s75;
\echo 'debe fallar: el cliente tampoco (usa su propia función)'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000751';
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75)));
rollback to savepoint s75;
\echo 'debe fallar: botellas sueltas'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75 + 1)));
rollback to savepoint s75;
\echo 'debe fallar: un borrador de la tienda'
reset role;
update productos set en_tienda = false where id = :'p75';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75)));
rollback to savepoint s75;
\echo 'debe fallar: cliente inactivo'
reset role;
update clientes set activo = false where id = :'cli75';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75)));
rollback to savepoint s75;
\echo 'debe fallar: sin sesión'
reset role;
set local role anon;
select crear_pedido_cliente_interno(:'cli75', jsonb_build_array(jsonb_build_object('producto_id', :'p75', 'cantidad', :caja75)));
rollback to savepoint s75;
\set ON_ERROR_STOP 1
rollback;
\echo '76) Carrito guardado en la cuenta (0062): cada uno el suyo, mismos controles que el pedido'
begin;
select c.id as cli76, p.id as p76, c.distribuidor_id as d76
  from clientes c join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo and p.en_tienda
  where c.activo and d.activo order by c.razon_social, p.sku limit 1 \gset
select c.id as otro76 from clientes c join distribuidores d on d.id = c.distribuidor_id
  where c.activo and d.activo and c.id <> :'cli76' order by c.razon_social limit 1 \gset
select gen_random_uuid() as fuera76 \gset
update productos set unidades_por_caja = 6 where id = :'p76';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000761', 'cliente76@prueba.com'),
  ('00000000-0000-0000-0000-000000000762', 'otro76@prueba.com'), ('00000000-0000-0000-0000-000000000763', 'socio76@prueba.com');
update perfiles set rol = 'cliente', cliente_id = :'cli76' where id in ('00000000-0000-0000-0000-000000000761', '00000000-0000-0000-0000-000000000763');
update perfiles set rol = 'cliente', cliente_id = :'otro76' where id = '00000000-0000-0000-0000-000000000762';
set local role authenticated;
\echo '-- el cliente guarda su carrito y lo ve; otro usuario del mismo comercio ve el mismo'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000761';
select guardar_carrito(jsonb_build_array(jsonb_build_object('producto_id', :'p76', 'unidades', 12))) is not null as guardado;
select unidades from mi_carrito();
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000763';
select unidades as socio_ve from mi_carrito();
\echo '-- otro cliente no lo ve ni lo lee directo de la tabla'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000762';
select count(*) as otro_ve from mi_carrito();
select count(*) as tabla_otro from carritos;
select count(*) as vista_otro from v_carritos_sin_confirmar;
\echo '-- el distribuidor guarda el suyo, aparte'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select p.id as pd76, p.unidades_por_caja as cajad76 from productos p join lista_precio_items l on l.producto_id = p.id
  join distribuidores d on d.lista_precio_id = l.lista_id
  where d.id = mi_distribuidor() and p.activo and p.en_tienda order by p.sku limit 1 \gset
select guardar_carrito(jsonb_build_array(jsonb_build_object('producto_id', :'pd76', 'unidades', :cajad76 * 2))) is not null as dist_guardado;
select count(*) as dist_renglones from mi_carrito();
\echo '-- la bodega ve los dos carritos sin confirmar'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select tipo, botellas, total_referencia > 0 as con_total from v_carritos_sin_confirmar order by tipo;
\echo '-- vaciar'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000761';
select vaciar_carrito();
select count(*) as vacio from mi_carrito();
savepoint s76;
\set ON_ERROR_STOP 0
\echo 'debe fallar: botellas sueltas'
select guardar_carrito(jsonb_build_array(jsonb_build_object('producto_id', :'p76', 'unidades', 7)));
rollback to savepoint s76;
\echo 'debe fallar: un producto fuera de su lista'
select guardar_carrito(jsonb_build_array(jsonb_build_object('producto_id', :'fuera76', 'unidades', 6)));
rollback to savepoint s76;
\echo 'debe fallar: un borrador'
reset role;
update productos set en_tienda = false where id = :'p76';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000761';
select guardar_carrito(jsonb_build_array(jsonb_build_object('producto_id', :'p76', 'unidades', 6)));
rollback to savepoint s76;
\echo 'debe fallar: un interno no tiene carrito propio'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select * from mi_carrito();
rollback to savepoint s76;
\echo 'debe fallar: el cliente no escribe la tabla directo'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000761';
insert into carritos (cliente_id) values (:'cli76');
rollback to savepoint s76;
\echo 'debe fallar: sin sesión'
reset role;
set local role anon;
select * from mi_carrito();
rollback to savepoint s76;
\set ON_ERROR_STOP 1
rollback;

\echo '77) Ficha del vino (0063): el cliente la lee de su lista, sin borradores; distribuidor y bodega por la tabla'
begin;
select c.id as cli77, p.id as p77, c.distribuidor_id as d77
  from clientes c join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo and p.en_tienda
  where c.activo and d.activo order by c.razon_social, p.sku limit 1 \gset
insert into productos (sku, nombre, marca) values ('FUERA-77', 'Fuera de lista', 'Prueba') returning id as fuera77 \gset
update productos set cosecha = 2022, graduacion = 14.5, crianza = '12 meses en roble', notas_cata = 'Frutos rojos',
  maridaje = 'Carnes asadas', destacado = true, novedad_hasta = current_date + 10, imagen_miniatura = 'x-480.webp' where id = :'p77';
update productos set notas_cata = 'No la ve' where id = :'fuera77';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000771', 'cliente77@prueba.com');
update perfiles set rol = 'cliente', cliente_id = :'cli77' where id = '00000000-0000-0000-0000-000000000771';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000771';
\echo '-- el cliente ve la ficha de su producto, con Nuevo vigente'
select cosecha, graduacion, crianza, notas_cata, maridaje, destacado, novedad, imagen_miniatura from ficha_productos_cliente() where producto_id = :'p77';
select count(*) as cuenta_igual_que_precios from ficha_productos_cliente() f where f.producto_id in (select producto_id from precios_cliente());
select count(*) = (select count(*) from precios_cliente()) as mismos_productos from ficha_productos_cliente();
select count(*) as ve_otra_lista from ficha_productos_cliente() where producto_id = :'fuera77';
\echo '-- un borrador desaparece; Nuevo vencido se apaga'
reset role;
update productos set en_tienda = false where id = :'p77';
set local role authenticated;
select count(*) as ve_borrador from ficha_productos_cliente() where producto_id = :'p77';
reset role;
update productos set en_tienda = true, novedad_hasta = current_date - 1 where id = :'p77';
set local role authenticated;
select novedad as nuevo_vencido from ficha_productos_cliente() where producto_id = :'p77';
\echo '-- el distribuidor y la bodega leen los campos por la tabla'
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as dist_lee from productos where id = :'p77' and cosecha = 2022;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select count(*) as admin_lee from productos where id = :'p77' and graduacion = 14.5;
savepoint s77;
\set ON_ERROR_STOP 0
\echo 'debe fallar: un interno no usa la ficha del portal'
select * from ficha_productos_cliente();
rollback to savepoint s77;
\echo 'debe fallar: cosecha imposible'
reset role;
update productos set cosecha = 1800 where id = :'p77';
rollback to savepoint s77;
\echo 'debe fallar: graduación imposible'
update productos set graduacion = 45 where id = :'p77';
rollback to savepoint s77;
\echo 'debe fallar: sin sesión'
set local role anon;
select * from ficha_productos_cliente();
rollback to savepoint s77;
\set ON_ERROR_STOP 1
rollback;
