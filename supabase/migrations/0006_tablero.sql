-- =====================================================================
-- 0006 — Tablero de control
--  * est_antiguedad_deuda(): deuda por distribuidor o por proveedor,
--    separada en a vencer y vencida por antigüedad (0-30, 31-60, 61-90,
--    más de 90 días), con la misma imputación FIFO que v_facturas.
-- Migración aditiva: compatible con la versión anterior de la app.
-- =====================================================================

create or replace function est_antiguedad_deuda(p_tipo text)
returns table (id uuid, nombre text, saldo numeric, a_vencer numeric, vencido numeric,
               d0_30 numeric, d31_60 numeric, d61_90 numeric, mas_90 numeric,
               factura_mas_vieja date)
language sql stable set search_path = public as $$
  with s as (
    select distribuidor_id as id, distribuidor as nombre, saldo from v_saldos where p_tipo = 'clientes'
    union all
    select proveedor_id, proveedor, saldo from v_saldos_proveedores where p_tipo = 'proveedores'
  ),
  f as (
    select distribuidor_id as id, pendiente, dias_vencida, vencimiento from v_facturas where p_tipo = 'clientes' and pendiente > 0
    union all
    select proveedor_id, pendiente, dias_vencida, vencimiento from v_facturas_proveedores where p_tipo = 'proveedores' and pendiente > 0
  )
  select s.id, s.nombre, s.saldo,
         coalesce(sum(f.pendiente) filter (where f.dias_vencida is null), 0),
         coalesce(sum(f.pendiente) filter (where f.dias_vencida is not null), 0),
         coalesce(sum(f.pendiente) filter (where f.dias_vencida between 1 and 30), 0),
         coalesce(sum(f.pendiente) filter (where f.dias_vencida between 31 and 60), 0),
         coalesce(sum(f.pendiente) filter (where f.dias_vencida between 61 and 90), 0),
         coalesce(sum(f.pendiente) filter (where f.dias_vencida > 90), 0),
         min(f.vencimiento) filter (where f.dias_vencida is not null)
  from s left join f on f.id = s.id
  where s.saldo <> 0 or f.id is not null
  group by s.id, s.nombre, s.saldo
  order by s.saldo desc
$$;

revoke execute on function est_antiguedad_deuda(text) from public, anon;
grant execute on function est_antiguedad_deuda(text) to authenticated;
