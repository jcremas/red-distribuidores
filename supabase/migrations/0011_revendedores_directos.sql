-- =====================================================================
-- 0011 · Revendedores directos (aditiva)
--  Un revendedor directo (vinoteca, restaurante, revendedor) le compra a
--  la bodega sin distribuidor en el medio. Se modela como un distribuidor
--  de tipo 'revendedor_directo': reutiliza pedidos, facturación, cuenta
--  corriente, pagos, cheques, cashflow y comisiones.
--  Diferencias con un distribuidor:
--   * Compra solo en firme (sin consignación) y no registra ventas a
--     clientes: lo que compra es destino final, ya cuenta como vendido.
--   * Su stock NO es stock de la red: no aparece en Stock en la red, en la
--     rotación, en las alertas de stock ni en los movimientos de la red.
--     Los movimientos se siguen registrando (las devoluciones los validan).
--   * Estadísticas y ROI se pueden filtrar por tipo.
-- Compatible con la versión anterior de la app: las funciones de
-- estadísticas suman un parámetro opcional (p_tipo) al final.
-- =====================================================================

create type tipo_distribuidor as enum ('distribuidor', 'revendedor_directo');
alter table distribuidores add column tipo tipo_distribuidor not null default 'distribuidor';
comment on column distribuidores.tipo is
  'distribuidor = revende y tiene stock en la red; revendedor_directo = compra en firme para su propio comercio (destino final).';

-- ---------------------------------------------------------------------
-- 1. Reglas
-- ---------------------------------------------------------------------
create or replace function reglas_revendedor_directo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select tipo from distribuidores where id = new.distribuidor_id) = 'revendedor_directo' then
    -- condiciones anidadas: new.modalidad solo existe en pedidos
    if tg_table_name = 'pedidos' then
      if new.modalidad = 'consignacion' then
        raise exception 'Un revendedor directo compra solo en firme: no se le entrega en consignación.';
      end if;
    elsif tg_table_name = 'ventas' then
      raise exception 'Un revendedor directo no registra ventas a clientes: lo que compra ya cuenta como vendido.';
    end if;
  end if;
  return new;
end $$;

-- Los nombres ordenan después de t_antes_pedido / t_fd_ventas, que completan el distribuidor.
create trigger t_reglas_directo before insert or update of modalidad, distribuidor_id on pedidos
  for each row execute function reglas_revendedor_directo();
create trigger t_reglas_directo before insert on ventas
  for each row execute function reglas_revendedor_directo();

-- No se puede pasar a revendedor directo con consignación en su poder o pendiente de entregar.
create or replace function antes_tipo_distribuidor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'revendedor_directo' and old.tipo is distinct from 'revendedor_directo' then
    if exists (select 1 from movimientos_stock where distribuidor_id = new.id and modalidad = 'consignacion'
               group by producto_id having sum(cantidad) <> 0) then
      raise exception 'No se puede pasar a revendedor directo: tiene stock en consignación. Facturalo o devolvelo antes.';
    end if;
    if exists (select 1 from pedidos where distribuidor_id = new.id and modalidad = 'consignacion'
               and estado in ('borrador', 'solicitado', 'confirmado')) then
      raise exception 'No se puede pasar a revendedor directo: tiene pedidos en consignación sin entregar.';
    end if;
  end if;
  return new;
end $$;
create trigger t_antes_tipo_distribuidor before update of tipo on distribuidores
  for each row execute function antes_tipo_distribuidor();

-- ---------------------------------------------------------------------
-- 2. Stock de la red: sin revendedores directos
-- ---------------------------------------------------------------------
create or replace view v_stock_detalle with (security_invoker = on) as
select s.distribuidor_id, d.razon_social as distribuidor, d.zona,
       s.producto_id, p.sku, p.nombre as producto, p.marca, p.unidades_por_caja,
       s.firme, s.consignacion, s.total, s.ultimo_movimiento,
       lpi.precio_distribuidor,
       s.consignacion * coalesce(lpi.precio_distribuidor,0) as valor_consignacion,
       s.total        * coalesce(lpi.precio_distribuidor,0) as valor_total,
       coalesce(so.unidades,0) as vendidas_30d,
       case when coalesce(so.unidades,0) > 0 then round(s.total / (so.unidades / 30.0)) end::int as dias_cobertura,
       d.cobertura_objetivo_dias
from v_stock s
join distribuidores d on d.id = s.distribuidor_id
join productos p      on p.id = s.producto_id
left join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id and lpi.producto_id = s.producto_id
left join v_sellout_30d so on so.distribuidor_id = s.distribuidor_id and so.producto_id = s.producto_id
where d.tipo = 'distribuidor';

create or replace view v_rotacion with (security_invoker = on) as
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
left join e on e.distribuidor_id = s.distribuidor_id and e.producto_id = s.producto_id
where d.tipo = 'distribuidor';

-- Movimientos de stock de la red (o de un distribuidor puntual, de cualquier tipo)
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
  where fecha between p_desde and p_hasta
    and (case when p_distribuidor is null
              then distribuidor_id in (select id from distribuidores where tipo = 'distribuidor')
              else distribuidor_id = p_distribuidor end)
  group by 1 order by 1
$$;

-- ---------------------------------------------------------------------
-- 3. Estadísticas filtrables por tipo (p_tipo: null = todos)
-- ---------------------------------------------------------------------
drop function est_facturacion(date, date, text, uuid);
create function est_facturacion(p_desde date, p_hasta date, p_dim text, p_distribuidor uuid default null,
                                p_tipo text default null)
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
    and (p_tipo is null or d.tipo::text = p_tipo)
  group by 1, 2
  order by 1
$$;

drop function est_roi_distribuidores(date, date);
create function est_roi_distribuidores(p_desde date, p_hasta date, p_tipo text default null)
returns table (distribuidor_id uuid, distribuidor text, unidades bigint, importe numeric, costo numeric,
               margen numeric, margen_pct numeric, descuentos numeric, gastos numeric, resultado numeric,
               roi_pct numeric, consignacion_a_costo numeric, saldo numeric, vencido numeric, tipo text)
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
         round(coalesce(c.cc,0),2), s.saldo, s.vencido, d.tipo::text
  from distribuidores d
  left join f on f.distribuidor_id = d.id
  left join g on g.distribuidor_id = d.id
  left join c on c.distribuidor_id = d.id
  left join v_saldos s on s.distribuidor_id = d.id
  where puede_operar() and (p_tipo is null or d.tipo::text = p_tipo)
  order by 10 desc nulls last
$$;

-- ---------------------------------------------------------------------
-- 4. Permisos
-- ---------------------------------------------------------------------
revoke execute on function reglas_revendedor_directo(), antes_tipo_distribuidor() from public, anon, authenticated;
revoke execute on function est_facturacion(date, date, text, uuid, text), est_roi_distribuidores(date, date, text),
  est_movimientos(date, date, uuid) from public, anon;
grant execute on function est_facturacion(date, date, text, uuid, text), est_roi_distribuidores(date, date, text),
  est_movimientos(date, date, uuid) to authenticated;
