-- =====================================================================
-- 0008 · Cashflow
--
-- Proyección de caja desde hoy: saldo disponible (cajas y bancos, que se
-- actualizan a mano) + lo que vamos a cobrar − lo que vamos a pagar.
--   Ingresos: facturas de distribuidores pendientes (en su vencimiento; lo
--             vencido según un supuesto de cobro), cheques de terceros en
--             cartera o depositados, otros ingresos previstos.
--   Egresos:  facturas de proveedores pendientes, pendientes de pago y
--             cheques propios a debitar (lo vencido, hoy).
-- Las oportunidades del CRM NO se consideran.
-- Aditiva.
-- =====================================================================

create table cuentas_fondos (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null unique check (trim(nombre) <> ''),
  tipo       text not null default 'banco' check (tipo in ('caja','banco','billetera','inversion','otro')),
  activa     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Saldo de cada cuenta a una fecha (se carga a mano; vale el último)
create table saldos_fondos (
  id         uuid primary key default gen_random_uuid(),
  cuenta_id  uuid not null references cuentas_fondos(id),
  fecha      date not null default current_date,
  saldo      numeric(14,2) not null,
  notas      text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (cuenta_id, fecha)
);

create table ingresos_previstos (
  id         uuid primary key default gen_random_uuid(),
  concepto   text not null check (trim(concepto) <> ''),
  categoria  text not null default 'otro' check (categoria in ('venta','prestamo','aporte','reintegro','otro')),
  importe    numeric(14,2) not null check (importe > 0),
  fecha      date not null,
  realizado  boolean not null default false,
  notas      text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on ingresos_previstos (fecha);

create view v_saldos_fondos with (security_invoker = on) as
select c.id as cuenta_id, c.nombre, c.tipo, c.activa, s.fecha, coalesce(s.saldo, 0) as saldo, s.notas
from cuentas_fondos c
left join lateral (
  select fecha, saldo, notas from saldos_fondos where cuenta_id = c.id order by fecha desc, created_at desc limit 1
) s on true;

-- Cada movimiento proyectado, con signo (ingreso +, egreso −).
-- p_pct_vencido: % de lo vencido de distribuidores que se espera cobrar,
-- p_dias_vencido: en cuántos días desde hoy.
create or replace function cashflow_movimientos(
  p_hasta date, p_pct_vencido numeric default 50, p_dias_vencido int default 15
) returns table (fecha date, tipo text, origen text, concepto text, importe numeric, vencido boolean, ref uuid)
language sql stable set search_path = public as $$
  select * from (
    select case when f.vencimiento < current_date then current_date + greatest(coalesce(p_dias_vencido, 0), 0)
                else f.vencimiento end,
           'ingreso', 'cobros',
           f.distribuidor || ' · ' || coalesce(f.comprobante, f.tipo::text),
           round(f.pendiente * case when f.vencimiento < current_date
                                    then least(greatest(coalesce(p_pct_vencido, 0), 0), 100) / 100.0 else 1 end, 2),
           f.vencimiento < current_date, f.id
    from v_facturas f where f.pendiente > 0
    union all
    select greatest(c.fecha_pago, current_date), 'ingreso', 'cheques_terceros',
           'Cheque ' || c.numero || coalesce(' · ' || coalesce(c.distribuidor, c.librador), '')
             || case when c.estado = 'depositado' then ' (depositado)' else '' end,
           c.importe, c.fecha_pago < current_date, c.id
    from v_cheques c where c.tipo = 'tercero' and c.estado in ('en_cartera', 'depositado')
    union all
    select greatest(i.fecha, current_date), 'ingreso', 'otros_ingresos', i.concepto, i.importe, i.fecha < current_date, i.id
    from ingresos_previstos i where not i.realizado
    union all
    select greatest(f.vencimiento, current_date), 'egreso', 'proveedores',
           f.proveedor || ' · ' || coalesce(f.comprobante, f.tipo::text), -f.pendiente, f.vencimiento < current_date, f.id
    from v_facturas_proveedores f where f.pendiente > 0
    union all
    select greatest(p.vencimiento, current_date), 'egreso', 'pendientes',
           p.concepto || coalesce(' (' || p.cuota || '/' || p.cuotas || ')', '') || coalesce(' · ' || p.beneficiario, ''),
           -p.saldo, p.vencimiento < current_date, p.id
    from v_pendientes_pago p where p.saldo > 0
    union all
    select greatest(c.fecha_pago, current_date), 'egreso', 'cheques_propios',
           'Cheque ' || c.numero || coalesce(' · ' || c.entregado_a, ''), -c.importe, c.fecha_pago < current_date, c.id
    from v_cheques c where c.tipo = 'propio' and c.estado = 'emitido'
  ) m (fecha, tipo, origen, concepto, importe, vencido, ref)
  where es_interno() and m.fecha <= p_hasta and m.importe <> 0
  order by m.fecha, m.tipo desc, m.importe
$$;

-- Totales por semana (lunes) o por mes, desde hoy hasta p_hasta
create or replace function cashflow_resumen(
  p_hasta date, p_periodo text default 'semana', p_pct_vencido numeric default 50, p_dias_vencido int default 15
) returns table (inicio date, cobros numeric, cheques_terceros numeric, otros_ingresos numeric,
                 proveedores numeric, pendientes numeric, cheques_propios numeric,
                 ingresos numeric, egresos numeric, neto numeric)
language sql stable set search_path = public as $$
  with p as (
    select g::date as inicio
    from generate_series(date_trunc(case when p_periodo = 'mes' then 'month' else 'week' end, current_date),
                         p_hasta, case when p_periodo = 'mes' then interval '1 month' else interval '1 week' end) g
  ),
  m as (
    select date_trunc(case when p_periodo = 'mes' then 'month' else 'week' end, fecha)::date as inicio, origen, importe
    from cashflow_movimientos(p_hasta, p_pct_vencido, p_dias_vencido)
  )
  select p.inicio,
         coalesce(sum(m.importe) filter (where m.origen = 'cobros'), 0),
         coalesce(sum(m.importe) filter (where m.origen = 'cheques_terceros'), 0),
         coalesce(sum(m.importe) filter (where m.origen = 'otros_ingresos'), 0),
         coalesce(-sum(m.importe) filter (where m.origen = 'proveedores'), 0),
         coalesce(-sum(m.importe) filter (where m.origen = 'pendientes'), 0),
         coalesce(-sum(m.importe) filter (where m.origen = 'cheques_propios'), 0),
         coalesce(sum(m.importe) filter (where m.importe > 0), 0),
         coalesce(-sum(m.importe) filter (where m.importe < 0), 0),
         coalesce(sum(m.importe), 0)
  from p left join m on m.inicio = p.inicio
  where es_interno()
  group by p.inicio
  order by p.inicio
$$;

alter table cuentas_fondos     enable row level security;
alter table saldos_fondos      enable row level security;
alter table ingresos_previstos enable row level security;
create policy interno_todo on cuentas_fondos     for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on saldos_fondos      for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on ingresos_previstos for all to authenticated using (es_interno()) with check (es_interno());

revoke execute on function cashflow_movimientos(date, numeric, int), cashflow_resumen(date, text, numeric, int) from public, anon;
grant execute on function cashflow_movimientos(date, numeric, int), cashflow_resumen(date, text, numeric, int) to authenticated;
