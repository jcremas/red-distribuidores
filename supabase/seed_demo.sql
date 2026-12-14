-- =====================================================================
-- DATOS DE EJEMPLO (opcional) — productos, precios y distribuidores ficticios
-- para probar la app. Ejecutar DESPUÉS de la migración, desde el SQL Editor.
-- Los precios y nombres son de ejemplo: reemplazalos por los reales.
-- =====================================================================
do $$
declare
  l_base uuid; l_interior uuid;
  d_amba uuid; d_cba uuid; d_ros uuid;
  p_tnm uuid; p_tncf uuid; p_tnsb uuid; p_tnd uuid; p_bz uuid; p_tr uuid; p_lp uuid;
  c1 uuid; c2 uuid; pc uuid; ped uuid; v uuid; cli uuid;
begin
  insert into listas_precio (nombre, es_base, vigente_desde) values ('Lista Distribuidores 2027', true, current_date) returning id into l_base;
  insert into listas_precio (nombre, vigente_desde, notas) values ('Lista Interior (flete incluido)', current_date, 'Incluye costo de flete') returning id into l_interior;

  insert into productos (sku, nombre, marca, linea, varietal) values
    ('TN-MAL', 'Traje Negro Malbec', 'Traje Negro', 'Clásica', 'Malbec') returning id into p_tnm;
  insert into productos (sku, nombre, marca, linea, varietal) values
    ('TN-CF', 'Traje Negro Cabernet Franc', 'Traje Negro', 'Clásica', 'Cabernet Franc') returning id into p_tncf;
  insert into productos (sku, nombre, marca, linea, varietal) values
    ('TN-SB', 'Traje Negro Sauvignon Blanc', 'Traje Negro', 'Clásica', 'Sauvignon Blanc') returning id into p_tnsb;
  insert into productos (sku, nombre, marca, linea, varietal) values
    ('TN-DES', 'Traje Negro Descomunal', 'Traje Negro', 'Alta gama', 'Ensamble') returning id into p_tnd;
  insert into productos (sku, nombre, marca, linea, varietal) values
    ('BZ-ORI', 'Brizz Original', 'Brizz', 'Bebida a base de vino', null) returning id into p_bz;
  insert into productos (sku, nombre, marca, varietal) values
    ('TR-MAL', 'Trasamor Malbec', 'Trasamor', 'Malbec') returning id into p_tr;
  insert into productos (sku, nombre, marca, varietal) values
    ('LP-MAL', 'Las Piedras Malbec', 'Las Piedras', 'Malbec') returning id into p_lp;

  insert into lista_precio_items (lista_id, producto_id, precio_distribuidor, precio_sugerido_mayorista, precio_sugerido_publico) values
    (l_base, p_tnm, 9500, 11500, 16900), (l_base, p_tncf, 11000, 13300, 19500), (l_base, p_tnsb, 9000, 10900, 15900),
    (l_base, p_tnd, 32000, 38500, 56000), (l_base, p_bz, 3200, 3900, 5500), (l_base, p_tr, 6200, 7500, 10900),
    (l_base, p_lp, 4800, 5800, 8500),
    (l_interior, p_tnm, 10200, 12300, 17900), (l_interior, p_tncf, 11800, 14200, 20500), (l_interior, p_tnsb, 9700, 11700, 16900),
    (l_interior, p_tnd, 33500, 40000, 58000), (l_interior, p_bz, 3500, 4200, 5900), (l_interior, p_tr, 6700, 8100, 11500),
    (l_interior, p_lp, 5200, 6300, 8900);

  insert into distribuidores (razon_social, nombre_fantasia, cuit, zona, provincia, localidad, contacto, telefono, email, lista_precio_id, dias_pago, limite_credito)
  values ('Distribuidora Río de la Plata SRL', 'RDP Vinos', '30-71111111-1', 'AMBA', 'Buenos Aires', 'CABA', 'Martín Gómez', '11-5555-0001', 'compras@rdpvinos.com.ar', l_base, 30, 4000000)
  returning id into d_amba;
  insert into distribuidores (razon_social, nombre_fantasia, cuit, zona, provincia, localidad, contacto, telefono, email, lista_precio_id, dias_pago, limite_credito)
  values ('Vinos del Centro SA', 'Del Centro', '30-72222222-2', 'Centro', 'Córdoba', 'Córdoba', 'Lucía Ferreyra', '351-555-0002', 'lucia@vinosdelcentro.com.ar', l_interior, 45, 3000000)
  returning id into d_cba;
  insert into distribuidores (razon_social, nombre_fantasia, cuit, zona, provincia, localidad, contacto, telefono, email, lista_precio_id, dias_pago, limite_credito)
  values ('Litoral Bebidas SRL', 'Litoral', '30-73333333-3', 'Litoral', 'Santa Fe', 'Rosario', 'Pablo Bianchi', '341-555-0003', 'pablo@litoralbebidas.com.ar', l_interior, 30, 2000000)
  returning id into d_ros;

  -- Campañas
  insert into campanas (nombre, descripcion, tipo, descuento_pct, minimo_unidades, desde, hasta)
  values ('Lanzamiento verano', '8% en compras de 24 botellas o más', 'porcentaje', 8, 24, current_date - 10, current_date + 5);
  insert into campanas (nombre, descripcion, tipo, compra_unidades, bonifica_unidades, desde, hasta, todos_productos)
  values ('Brizz 12+1', 'Por cada 12 Brizz, 1 sin cargo', 'bonificacion', 12, 1, current_date - 10, current_date + 50, false)
  returning id into c1;
  insert into campana_productos values (c1, p_bz);

  -- Competencia
  insert into competidores (nombre) values ('Bodega Competidora A') returning id into c1;
  insert into competidores (nombre) values ('Bodega Competidora B') returning id into c2;
  insert into productos_competencia (competidor_id, nombre, varietal, segmento, producto_ref_id)
  values (c1, 'Competidor A Malbec Reserva', 'Malbec', 'Premium', p_tnm) returning id into pc;
  insert into relevamientos_precio (producto_competencia_id, distribuidor_id, fecha, canal, precio, localidad, fuente) values
    (pc, d_amba, current_date - 60, 'vinoteca', 15500, 'CABA', 'Visita vinoteca'),
    (pc, d_amba, current_date - 5,  'vinoteca', 17200, 'CABA', 'Visita vinoteca');
  insert into productos_competencia (competidor_id, nombre, varietal, segmento, producto_ref_id)
  values (c2, 'Competidor B Cabernet Franc', 'Cabernet Franc', 'Premium', p_tncf) returning id into pc;
  insert into relevamientos_precio (producto_competencia_id, distribuidor_id, fecha, canal, precio, localidad, fuente) values
    (pc, d_cba, current_date - 3, 'supermercado', 18900, 'Córdoba', 'Góndola');

  -- Operaciones de ejemplo: AMBA compra en firme y recibe consignación
  insert into pedidos (distribuidor_id, fecha, modalidad, estado) values (d_amba, current_date - 40, 'firme', 'confirmado') returning id into ped;
  insert into pedido_items (pedido_id, producto_id, cantidad) values (ped, p_tnm, 60), (ped, p_tncf, 36), (ped, p_bz, 48);
  perform entregar_pedido(ped, current_date - 38, 'A-0001-00001234');

  insert into pedidos (distribuidor_id, fecha, modalidad, estado) values (d_amba, current_date - 30, 'consignacion', 'confirmado') returning id into ped;
  insert into pedido_items (pedido_id, producto_id, cantidad) values (ped, p_tnd, 18), (ped, p_tnsb, 24);
  perform entregar_pedido(ped, current_date - 29);

  insert into pedidos (distribuidor_id, fecha, modalidad, estado) values (d_cba, current_date - 20, 'firme', 'confirmado') returning id into ped;
  insert into pedido_items (pedido_id, producto_id, cantidad) values (ped, p_tnm, 36), (ped, p_tr, 48), (ped, p_lp, 60);
  perform entregar_pedido(ped, current_date - 18, 'A-0001-00001240');

  -- Clientes y ventas del distribuidor
  insert into clientes (distribuidor_id, razon_social, canal, localidad, contacto) values
    (d_amba, 'Vinoteca Palermo', 'vinoteca', 'CABA', 'Sofía') returning id into cli;
  insert into ventas (distribuidor_id, cliente_id, fecha, comprobante) values (d_amba, cli, current_date - 12, 'X-0001-77') returning id into v;
  insert into venta_items (venta_id, producto_id, modalidad, cantidad, precio_venta) values
    (v, p_tnm, 'firme', 24, 11500), (v, p_tnd, 'consignacion', 6, 38500);
  insert into clientes (distribuidor_id, razon_social, canal, localidad) values
    (d_amba, 'Restaurante La Esquina', 'restaurante', 'San Isidro') returning id into cli;
  insert into ventas (distribuidor_id, cliente_id, fecha) values (d_amba, cli, current_date - 4) returning id into v;
  insert into venta_items (venta_id, producto_id, modalidad, cantidad, precio_venta) values
    (v, p_tncf, 'firme', 30, 13300), (v, p_tnsb, 'consignacion', 12, 10900);

  -- Pagos
  insert into pagos (distribuidor_id, fecha, importe, medio, numero, banco, fecha_acreditacion, estado)
  values (d_amba, current_date - 8, 500000, 'echeq', '00012345', 'Banco Galicia', current_date + 22, 'confirmado');
  insert into pagos (distribuidor_id, fecha, importe, medio, numero, estado)
  values (d_amba, current_date - 1, 250000, 'transferencia', 'TRF-998', 'informado');

  -- Referidos
  insert into referidos (distribuidor_id, nombre, canal, localidad, contacto, telefono, fecha, fecha_ultimo_estado)
  values (d_amba, 'Hotel Boutique Recoleta', 'hotel', 'CABA', 'Gerente de A&B', '11-5555-1234', current_date - 15, now() - interval '15 days');
  insert into referidos (distribuidor_id, nombre, canal, localidad)
  values (d_cba, 'Vinoteca Nueva Córdoba', 'vinoteca', 'Córdoba');

  -- Objetivos del mes
  insert into objetivos values (d_amba, date_trunc('month', current_date)::date, 300),
                               (d_cba,  date_trunc('month', current_date)::date, 200),
                               (d_ros,  date_trunc('month', current_date)::date, 120);
end $$;

-- ---------------------------------------------------------------------
-- Costos, gastos y más historia de ventas (requiere 0002_estadisticas)
-- ---------------------------------------------------------------------
do $$
declare
  d_amba uuid := (select id from distribuidores where cuit = '30-71111111-1');
  d_cba  uuid := (select id from distribuidores where cuit = '30-72222222-2');
  ped uuid; v uuid; cli uuid;
  r record;
begin
  -- Costos por componente (ejemplo)
  for r in select id, sku from productos loop
    insert into costo_componentes (producto_id, concepto, importe, orden)
    select r.id, c.concepto, c.importe, c.orden from (values
      ('Vino',            case r.sku when 'TN-DES' then 9000 when 'TN-CF' then 3200 when 'TN-MAL' then 2600 when 'TN-SB' then 2400 when 'TR-MAL' then 1500 when 'LP-MAL' then 1100 else 600 end, 1),
      ('Botella',         case r.sku when 'TN-DES' then 2200 when 'BZ-ORI' then 450 else 900 end, 2),
      ('Corcho / tapa',   case r.sku when 'TN-DES' then 900 when 'BZ-ORI' then 80 else 350 end, 3),
      ('Etiqueta y cápsula', case r.sku when 'TN-DES' then 700 else 280 end, 4),
      ('Caja (prorrateo)', case r.sku when 'TN-DES' then 600 else 180 end, 5),
      ('Fraccionamiento', 300, 6)
    ) as c(concepto, importe, orden);
  end loop;

  -- Gastos comerciales
  insert into gastos_comerciales (distribuidor_id, fecha, categoria, descripcion, importe) values
    (d_amba, current_date - 35, 'degustacion', 'Degustación en Vinoteca Palermo', 85000),
    (d_amba, current_date - 20, 'material_pop', 'Exhibidores y cartelería', 120000),
    (d_cba,  current_date - 15, 'viaje', 'Viaje comercial a Córdoba', 180000),
    (d_cba,  current_date - 15, 'muestras', 'Muestras para clientes', 60000);

  -- Córdoba: algo de sell-out (Las Piedras queda sin venderse → baja rotación)
  insert into clientes (distribuidor_id, razon_social, canal, localidad) values (d_cba, 'Almacén Gourmet Güemes', 'almacen', 'Córdoba') returning id into cli;
  insert into ventas (distribuidor_id, cliente_id, fecha, comprobante) values (d_cba, cli, current_date - 9, 'B-0003-11') returning id into v;
  insert into venta_items (venta_id, producto_id, modalidad, cantidad, precio_venta)
  select v, id, 'firme', case sku when 'TN-MAL' then 18 else 30 end, case sku when 'TN-MAL' then 12900 else 8400 end
  from productos where sku in ('TN-MAL','TR-MAL');
end $$;
