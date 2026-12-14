-- Pruebas de estadísticas, costos y competencia. Correr después de pruebas.sql (usa sus usuarios).
\pset footer off
begin; set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo == ADMIN: facturación por producto (90 días)
select etiqueta, unidades, bonificadas, importe, descuento, costo, importe-costo as margen from est_facturacion(current_date-90, current_date, 'producto');
\echo == ADMIN: por mes
select * from est_facturacion(current_date-365, current_date, 'mes');
\echo == ADMIN: ROI
select distribuidor, unidades, importe, costo, margen, margen_pct, gastos, resultado, roi_pct, consignacion_a_costo, saldo from est_roi_distribuidores(current_date-90, current_date);
\echo == ADMIN: rotación
select distribuidor, producto, total, vendidas_90d, dias_sin_venta, dias_cobertura, rotacion_anual, valor_a_costo, clasificacion from v_rotacion order by clasificacion, distribuidor;
\echo == ADMIN: movimientos
select * from est_movimientos(current_date-365, current_date);
\echo == ADMIN: sellout por canal / cliente
select * from est_sellout(current_date-90, current_date, 'canal');
\echo == ADMIN: precios de mercado
select producto, precio_distribuidor, precio_sugerido_mayorista, venta_promedio, markup_real_pct, desvio_sugerido_pct, competencia_promedio, brecha_publico_pct from v_precios_mercado order by producto;
commit;
begin; set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
\echo == DISTRIBUIDOR CBA: no ve costos
select etiqueta, importe, costo from est_facturacion(current_date-90, current_date, 'producto');
select count(*) roi_filas from est_roi_distribuidores(current_date-90, current_date);
select producto, valor_a_costo, clasificacion from v_rotacion;
select costo_a_fecha((select id from productos limit 1), current_date) costo_rpc;
select count(*) componentes_visibles from costo_componentes;
select producto, precio_distribuidor, venta_promedio, markup_real_pct from v_precios_mercado where venta_promedio is not null;
\echo == DISTRIBUIDOR CBA: crea competidor y producto y releva precio
insert into competidores (nombre) values ('Bodega Nueva X') returning id as comp \gset
insert into productos_competencia (competidor_id, nombre, varietal, producto_ref_id) values (:'comp', 'X Malbec', 'Malbec', (select id from productos where sku='TN-MAL')) returning id as pc \gset
insert into relevamientos_precio (producto_competencia_id, precio, canal) values (:'pc', 13500, 'almacen');
select producto, ultimo_precio from v_competencia where competidor='Bodega Nueva X';
commit;
