-- =====================================================================
-- 0002 — ESTADÍSTICAS, COSTOS / ROI, ROTACIÓN, PRECIOS DE MERCADO
--         y alta de productos de la competencia por los distribuidores
-- Ejecutar DESPUÉS de 0001_esquema.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. COSTOS DE PRODUCTO (confidenciales: solo equipo interno)
--    El costo sale de la suma de sus componentes (vino, botella, corcho,
--    etiqueta, caja, mano de obra…). Cada cambio queda en el historial,
--    así la rentabilidad de una venta usa el costo vigente a esa fecha.
-- ---------------------------------------------------------------------
create table costo_componentes (
  id          uuid primary key default gen_random_uuid(),
  producto_id uuid not null references productos(id) on delete cascade,
  concepto    text not null,
  importe     numeric(14,2) not null check (importe >= 0),
  orden       int not null default 0,
  created_at  timestamptz not null default now()
);
create table historial_costos (
  producto_id   uuid not null references productos(id) on delete cascade,
  vigente_desde date not null,
  costo         numeric(14,2) not null,
  primary key (producto_id, vigente_desde)
);

-- el costo ya no vive en "productos" (los distribuidores pueden leer esa tabla)
insert into costo_componentes (producto_id, concepto, importe)
  select id, 'Costo total', costo from productos where costo is not null;
insert into historial_costos (producto_id, vigente_desde, costo)
  select id, date '2000-01-01', costo from productos where costo is not null;
alter table productos drop column costo;

create or replace function sincronizar_costo() returns trigger
language plpgsql security definer set search_path = public as $$
declare p uuid := coalesce(new.producto_id, old.producto_id);
begin
  insert into historial_costos (producto_id, vigente_desde, costo)
  values (p, current_date, (select coalesce(sum(importe),0) from costo_componentes where producto_id = p))
  on conflict (producto_id, vigente_desde) do update set costo = excluded.costo;
  return null;
end $$;
create trigger t_sincronizar_costo after insert or update or delete on costo_componentes
  for each row execute function sincronizar_costo();

-- Costo vigente a una fecha. Devuelve NULL a los distribuidores.
create or replace function costo_a_fecha(p_prod uuid, p_fecha date) returns numeric
language plpgsql stable security definer set search_path = public as $$
begin
  if not puede_operar() then return null; end if;
  return coalesce(
    (select costo from historial_costos where producto_id = p_prod and vigente_desde <= p_fecha order by vigente_desde desc limit 1),
    (select costo from historial_costos where producto_id = p_prod order by vigente_desde limit 1));
end $$;

-- ---------------------------------------------------------------------
-- 2. GASTOS COMERCIALES (para el ROI por distribuidor)
-- ---------------------------------------------------------------------
create table gastos_comerciales (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid references distribuidores(id),          -- null = gasto general de la red
  fecha           date not null default current_date,
  categoria       text not null default 'otro'
                  check (categoria in ('degustacion','material_pop','muestras','flete','viaje','comision','publicidad','evento','otro')),
  descripcion     text,
  importe         numeric(14,2) not null check (importe > 0),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. PRECIO DE CONSIGNACIÓN CONGELADO EN CADA VENTA
--    (para que la facturación histórica no cambie si cambia la lista)
-- ---------------------------------------------------------------------
alter table venta_items add column precio_consignacion numeric(14,2);
alter table venta_items disable trigger t_venta_items_inmutables;
update venta_items vi set precio_consignacion = precio_distribuidor(v.distribuidor_id, vi.producto_id)
  from ventas v where v.id = vi.venta_id and vi.modalidad = 'consignacion';
alter table venta_items enable trigger t_venta_items_inmutables;

create or replace function antes_venta_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.modalidad = 'consignacion' then
    new.precio_consignacion := precio_distribuidor((select distribuidor_id from ventas where id = new.venta_id), new.producto_id);
    if new.precio_consignacion is null then
      raise exception 'El producto no tiene precio en la lista del distribuidor';
    end if;
  else
    new.precio_consignacion := null;
  end if;
  return new;
end $$;
create trigger t_antes_venta_item before insert on venta_items
  for each row execute function antes_venta_item();

create or replace function despues_venta_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; v_stock int; v_dias int; v_prod text;
begin
  select * into v from ventas where id = new.venta_id;
  if v.anulada then raise exception 'La venta está anulada'; end if;
  v_stock := stock_actual(v.distribuidor_id, new.producto_id, new.modalidad);
  select nombre into v_prod from productos where id = new.producto_id;
  if v_stock < new.cantidad then
    raise exception 'Stock insuficiente de % (%): hay %, se quieren registrar %', v_prod, new.modalidad, v_stock, new.cantidad;
  end if;
  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, venta_id, created_by)
  values (v.distribuidor_id, new.producto_id, new.modalidad, -new.cantidad, 'venta_cliente', v.fecha, v.id, auth.uid());
  if new.modalidad = 'consignacion' then
    select dias_pago into v_dias from distribuidores where id = v.distribuidor_id;
    insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, venta_id, created_by)
    values (v.distribuidor_id, v.fecha, 'consumo_consignacion', new.cantidad * new.precio_consignacion, v.fecha + v_dias,
            v.comprobante, 'Consignación vendida: ' || new.cantidad || ' x ' || v_prod, v.id, auth.uid());
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 4. COMPETENCIA: los distribuidores también pueden dar de alta
--    competidores y productos de la competencia
-- ---------------------------------------------------------------------
alter table competidores          add column creado_por uuid default auth.uid();
alter table productos_competencia add column creado_por uuid default auth.uid();
create unique index productos_competencia_unico on productos_competencia (competidor_id, lower(nombre));

-- ---------------------------------------------------------------------
-- 5. SEGURIDAD de lo nuevo
-- ---------------------------------------------------------------------
alter table costo_componentes  enable row level security;
alter table historial_costos   enable row level security;
alter table gastos_comerciales enable row level security;
create policy interno_todo on costo_componentes  for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_lee  on historial_costos   for select to authenticated using (es_interno());
create policy interno_todo on gastos_comerciales for all to authenticated using (es_interno()) with check (es_interno());

create policy dist_crea on competidores          for insert to authenticated with check (mi_distribuidor() is not null);
create policy dist_crea on productos_competencia for insert to authenticated with check (mi_distribuidor() is not null);

-- =====================================================================
-- VISTAS Y FUNCIONES DE ESTADÍSTICAS
-- (todas respetan los permisos de quien consulta: un distribuidor ve solo
--  lo suyo y nunca ve costos)
-- =====================================================================

-- Facturación línea a línea: ventas en firme + consignación vendida − devoluciones
create view v_facturacion with (security_invoker = on) as
select pe.fecha_entrega as fecha, pe.distribuidor_id, i.producto_id, 'venta_firme'::text as origen,
       (i.cantidad + i.bonificadas) as unidades, i.bonificadas as unidades_bonificadas,
       i.subtotal as importe, round(i.cantidad * i.precio_lista - i.subtotal, 2) as descuento,
       (i.cantidad + i.bonificadas) * costo_a_fecha(i.producto_id, pe.fecha_entrega) as costo
from pedido_items i join pedidos pe on pe.id = i.pedido_id
where pe.estado = 'entregado' and pe.modalidad = 'firme'
union all
select v.fecha, v.distribuidor_id, vi.producto_id, 'consignacion_vendida',
       vi.cantidad, 0, vi.cantidad * vi.precio_consignacion, 0,
       vi.cantidad * costo_a_fecha(vi.producto_id, v.fecha)
from venta_items vi join ventas v on v.id = vi.venta_id
where vi.modalidad = 'consignacion' and not v.anulada
union all
select d.fecha, d.distribuidor_id, di.producto_id, 'devolucion',
       -di.cantidad, 0, -di.cantidad * coalesce(di.precio_unitario,0), 0,
       -di.cantidad * costo_a_fecha(di.producto_id, d.fecha)
from devolucion_items di join devoluciones d on d.id = di.devolucion_id
where d.estado = 'aprobado' and di.modalidad = 'firme';

-- Facturación agrupada. p_dim: 'producto' | 'marca' | 'distribuidor' | 'mes'
create or replace function est_facturacion(p_desde date, p_hasta date, p_dim text, p_distribuidor uuid default null)
returns table (clave text, etiqueta text, unidades bigint, bonificadas bigint, importe numeric, descuento numeric, costo numeric)
language sql stable set search_path = public as $$
  select case p_dim when 'producto' then f.producto_id::text when 'distribuidor' then f.distribuidor_id::text
                    when 'marca' then p.marca else to_char(f.fecha, 'YYYY-MM') end,
         case p_dim when 'producto' then p.nombre when 'distribuidor' then d.razon_social
                    when 'marca' then p.marca else to_char(f.fecha, 'MM/YYYY') end,
         sum(f.unidades)::bigint, sum(f.unidades_bonificadas)::bigint,
         round(sum(f.importe), 2), round(sum(f.descuento), 2), round(sum(f.costo), 2)
  from v_facturacion f
  join productos p on p.id = f.producto_id
  join distribuidores d on d.id = f.distribuidor_id
  where f.fecha between p_desde and p_hasta
    and (p_distribuidor is null or f.distribuidor_id = p_distribuidor)
  group by 1, 2
  order by 1
$$;

-- ROI por distribuidor en un período (solo equipo interno)
create or replace function est_roi_distribuidores(p_desde date, p_hasta date)
returns table (distribuidor_id uuid, distribuidor text, unidades bigint, importe numeric, costo numeric,
               margen numeric, margen_pct numeric, descuentos numeric, gastos numeric, resultado numeric,
               roi_pct numeric, consignacion_a_costo numeric, saldo numeric, vencido numeric)
language sql stable set search_path = public as $$
  with f as (
    select distribuidor_id, sum(unidades)::bigint u, sum(importe) imp, sum(costo) cos, sum(descuento) des
    from v_facturacion where fecha between p_desde and p_hasta group by 1),
  g as (
    select distribuidor_id, sum(importe) gas from gastos_comerciales
    where fecha between p_desde and p_hasta and distribuidor_id is not null group by 1),
  c as (
    select distribuidor_id, sum(consignacion * coalesce(costo_a_fecha(producto_id, current_date), 0)) cc
    from v_stock group by 1)
  select d.id, d.razon_social, coalesce(f.u,0), round(coalesce(f.imp,0),2), round(coalesce(f.cos,0),2),
         round(coalesce(f.imp,0) - coalesce(f.cos,0), 2),
         case when f.imp > 0 then round((f.imp - f.cos) / f.imp * 100, 1) end,
         round(coalesce(f.des,0),2), round(coalesce(g.gas,0),2),
         round(coalesce(f.imp,0) - coalesce(f.cos,0) - coalesce(g.gas,0), 2),
         case when coalesce(f.cos,0) + coalesce(g.gas,0) > 0
              then round((coalesce(f.imp,0) - coalesce(f.cos,0) - coalesce(g.gas,0)) / (coalesce(f.cos,0) + coalesce(g.gas,0)) * 100, 1) end,
         round(coalesce(c.cc,0),2), s.saldo, s.vencido
  from distribuidores d
  left join f on f.distribuidor_id = d.id
  left join g on g.distribuidor_id = d.id
  left join c on c.distribuidor_id = d.id
  left join v_saldos s on s.distribuidor_id = d.id
  where puede_operar()
  order by 10 desc nulls last
$$;

-- Sell-out (ventas de los distribuidores a sus clientes)
-- p_dim: 'producto' | 'marca' | 'cliente' | 'canal' | 'distribuidor' | 'mes'
create or replace function est_sellout(p_desde date, p_hasta date, p_dim text, p_distribuidor uuid default null)
returns table (clave text, etiqueta text, unidades bigint, importe numeric, clientes bigint, operaciones bigint)
language sql stable set search_path = public as $$
  select case p_dim when 'producto' then vi.producto_id::text when 'marca' then p.marca
                    when 'cliente' then coalesce(v.cliente_id::text, 'cf') when 'canal' then coalesce(c.canal::text, 'sin_cliente')
                    when 'distribuidor' then v.distribuidor_id::text else to_char(v.fecha, 'YYYY-MM') end,
         case p_dim when 'producto' then p.nombre when 'marca' then p.marca
                    when 'cliente' then coalesce(c.razon_social, 'Consumidor final') when 'canal' then coalesce(c.canal::text, 'sin_cliente')
                    when 'distribuidor' then d.razon_social else to_char(v.fecha, 'MM/YYYY') end,
         sum(vi.cantidad)::bigint, round(sum(vi.cantidad * coalesce(vi.precio_venta, 0)), 2),
         count(distinct v.cliente_id), count(distinct v.id)
  from ventas v
  join venta_items vi on vi.venta_id = v.id
  join productos p on p.id = vi.producto_id
  join distribuidores d on d.id = v.distribuidor_id
  left join clientes c on c.id = v.cliente_id
  where not v.anulada and v.fecha between p_desde and p_hasta
    and (p_distribuidor is null or v.distribuidor_id = p_distribuidor)
  group by 1, 2
  order by 1
$$;

-- Movimiento de stock por mes
create or replace function est_movimientos(p_desde date, p_hasta date, p_distribuidor uuid default null)
returns table (mes text, entregas bigint, ventas bigint, devoluciones bigint, ajustes bigint, neto bigint)
language sql stable set search_path = public as $$
  select to_char(fecha, 'YYYY-MM'),
         coalesce(sum(cantidad) filter (where tipo = 'entrega'), 0)::bigint,
         coalesce(-sum(cantidad) filter (where tipo in ('venta_cliente','anulacion_venta')), 0)::bigint,
         coalesce(-sum(cantidad) filter (where tipo = 'devolucion'), 0)::bigint,
         coalesce(sum(cantidad) filter (where tipo in ('ajuste_conteo','ajuste_manual')), 0)::bigint,
         sum(cantidad)::bigint
  from movimientos_stock
  where fecha between p_desde and p_hasta and (p_distribuidor is null or distribuidor_id = p_distribuidor)
  group by 1 order by 1
$$;

-- Rotación por distribuidor y producto (ventana de 90 días)
create view v_rotacion with (security_invoker = on) as
with u as (
  select v.distribuidor_id, vi.producto_id, max(v.fecha) as ultima_venta,
         coalesce(sum(vi.cantidad) filter (where v.fecha >= current_date - 30), 0) as u30,
         coalesce(sum(vi.cantidad) filter (where v.fecha >= current_date - 90), 0) as u90
  from ventas v join venta_items vi on vi.venta_id = v.id where not v.anulada group by 1, 2),
e as (
  select distribuidor_id, producto_id, max(fecha) as ultima_entrega
  from movimientos_stock where tipo = 'entrega' group by 1, 2)
select s.distribuidor_id, d.razon_social as distribuidor, s.producto_id, p.sku, p.nombre as producto, p.marca,
       s.firme, s.consignacion, s.total,
       coalesce(u.u30, 0)::int as vendidas_30d, coalesce(u.u90, 0)::int as vendidas_90d,
       u.ultima_venta, e.ultima_entrega,
       (current_date - coalesce(u.ultima_venta, e.ultima_entrega))::int as dias_sin_venta,
       case when coalesce(u.u90, 0) > 0 then round(s.total / (u.u90 / 90.0))::int end as dias_cobertura,
       case when s.total > 0 then round(coalesce(u.u90, 0) * (365 / 90.0) / s.total, 1) end as rotacion_anual,
       round(s.total * coalesce(costo_a_fecha(s.producto_id, current_date), 0), 2) as valor_a_costo,
       case when s.total <= 0 then 'sin_stock'
            when coalesce(u.u90, 0) = 0 then 'inmovilizado'
            when s.total / (u.u90 / 90.0) > 120 then 'lento'
            when s.total / (u.u90 / 90.0) < 15 then 'riesgo_quiebre'
            else 'normal' end as clasificacion
from v_stock s
join distribuidores d on d.id = s.distribuidor_id
join productos p on p.id = s.producto_id
left join u on u.distribuidor_id = s.distribuidor_id and u.producto_id = s.producto_id
left join e on e.distribuidor_id = s.distribuidor_id and e.producto_id = s.producto_id;

-- Precios de mercado por producto (últimos 90 días):
-- tu lista vs. lo que realmente cobran los distribuidores vs. la competencia.
-- Para un distribuidor se compara contra SU lista y SUS ventas/relevamientos.
create view v_precios_mercado with (security_invoker = on) as
with lista as (
  select coalesce((select lista_precio_id from distribuidores where id = mi_distribuidor()),
                  (select id from listas_precio where es_base and activa order by vigente_desde desc limit 1)) as id),
so as (
  select vi.producto_id, round(sum(vi.cantidad * vi.precio_venta) / sum(vi.cantidad), 2) as promedio,
         min(vi.precio_venta) as minimo, max(vi.precio_venta) as maximo, sum(vi.cantidad)::int as unidades
  from venta_items vi join ventas v on v.id = vi.venta_id
  where not v.anulada and v.fecha >= current_date - 90 and vi.precio_venta > 0
  group by 1),
co as (
  select pc.producto_ref_id as producto_id, round(avg(r.precio), 2) as promedio,
         min(r.precio) as minimo, max(r.precio) as maximo, count(*)::int as relevamientos,
         count(distinct pc.id)::int as productos
  from relevamientos_precio r join productos_competencia pc on pc.id = r.producto_competencia_id
  where r.tipo_precio = 'publico' and r.fecha >= current_date - 90 and pc.producto_ref_id is not null
  group by 1)
select p.id as producto_id, p.sku, p.nombre as producto, p.marca,
       b.precio_distribuidor, b.precio_sugerido_mayorista, b.precio_sugerido_publico,
       so.promedio as venta_promedio, so.minimo as venta_minima, so.maximo as venta_maxima, so.unidades as venta_unidades,
       case when b.precio_distribuidor > 0 and so.promedio is not null
            then round((so.promedio / b.precio_distribuidor - 1) * 100, 1) end as markup_real_pct,
       case when b.precio_sugerido_mayorista > 0 and so.promedio is not null
            then round((so.promedio / b.precio_sugerido_mayorista - 1) * 100, 1) end as desvio_sugerido_pct,
       co.promedio as competencia_promedio, co.minimo as competencia_minima, co.maximo as competencia_maxima,
       co.relevamientos, co.productos as productos_competencia,
       case when co.promedio > 0 and b.precio_sugerido_publico is not null
            then round((b.precio_sugerido_publico / co.promedio - 1) * 100, 1) end as brecha_publico_pct
from productos p
cross join lista
left join lista_precio_items b on b.lista_id = lista.id and b.producto_id = p.id
left join so on so.producto_id = p.id
left join co on co.producto_id = p.id
where p.activo;

-- Costo actual por producto (vacío para distribuidores)
create view v_costos with (security_invoker = on) as
select p.id as producto_id, p.sku, p.nombre, p.marca, costo_a_fecha(p.id, current_date) as costo
from productos p;

-- Permisos de ejecución de lo nuevo
revoke execute on all functions in schema public from anon, authenticated, public;
grant execute on function entregar_pedido(uuid, date, text), anular_venta(uuid), aprobar_devolucion(uuid),
  aprobar_conteo(uuid), ajustar_stock(uuid, uuid, modalidad_stock, int, text),
  crear_pedido(uuid, modalidad_stock, date, text, jsonb), registrar_venta(uuid, uuid, date, text, text, jsonb),
  crear_devolucion(uuid, date, text, jsonb), crear_conteo(uuid, date, text, jsonb), aumentar_lista(uuid, numeric, numeric),
  mi_rol(), es_interno(), es_admin(), mi_distribuidor(), puede_operar(), fmt_ars(numeric),
  costo_a_fecha(uuid, date),
  est_facturacion(date, date, text, uuid), est_roi_distribuidores(date, date),
  est_sellout(date, date, text, uuid), est_movimientos(date, date, uuid)
  to authenticated;
