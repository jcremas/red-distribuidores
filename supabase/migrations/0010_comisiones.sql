-- =====================================================================
-- 0010 · Comisiones de vendedores
--
-- * Cada vendedor tiene un % de comisión con vigencia
--   (comisiones_vendedores): si cambia, lo facturado antes conserva el %
--   que regía el día de la factura.
-- * La comisión se gana sobre lo COBRADO. Los precios de la app ya son
--   netos de impuestos: la base es el importe tal cual.
-- * Cada factura de un distribuidor (y los consumos de consignación
--   anteriores a 0009) es de un vendedor: el asignado al distribuidor al
--   facturar (cc_movimientos.vendedor_id, lo completa un trigger). Lo
--   cargado antes de esta versión toma el vendedor actual del distribuidor.
-- * Cobrado de cada factura: de los créditos de la cuenta, primero las
--   notas de crédito, ajustes y anulaciones (achican la venta) y después
--   los pagos, ambos por vencimiento (FIFO), como en v_facturas. Solo la
--   parte cubierta por pagos genera comisión.
-- * Liquidar (liquidar_comisiones) congela lo devengado y no liquidado y lo
--   carga como factura del proveedor vinculado al vendedor (si no existe,
--   se crea uno con su nombre). Desde ahí se paga como cualquier factura de
--   proveedor (Pagos) y entra al cashflow. Las liquidaciones son
--   incrementales: la próxima toma solo la diferencia.
-- Aditiva: no borra ni modifica datos existentes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Estructura
-- ---------------------------------------------------------------------
create table comisiones_vendedores (
  vendedor_id   uuid not null references perfiles(id),
  vigente_desde date not null default current_date,
  pct           numeric(5,2) not null check (pct >= 0 and pct <= 100),
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  primary key (vendedor_id, vigente_desde)
);

alter table cc_movimientos add column vendedor_id uuid references perfiles(id);
alter table proveedores    add column vendedor_id uuid unique references perfiles(id);

create table comisiones_liquidaciones (
  id           uuid primary key default gen_random_uuid(),
  numero       int generated always as identity unique,
  vendedor_id  uuid not null references perfiles(id),
  fecha        date not null default current_date,
  importe      numeric(14,2) not null check (importe > 0),
  proveedor_id uuid not null references proveedores(id),
  factura_id   uuid references cc_proveedores(id) on delete set null,
  comprobante  text not null,
  vencimiento  date,
  anulada      boolean not null default false,
  anulada_en   date,
  notas        text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);
create index on comisiones_liquidaciones (vendedor_id, fecha);

create table comisiones_liquidacion_items (
  liquidacion_id uuid not null references comisiones_liquidaciones(id) on delete cascade,
  cc_id          uuid not null references cc_movimientos(id),
  cobrado        numeric(14,2) not null,   -- base cobrada de la factura al liquidar
  pct            numeric(5,2) not null,
  importe        numeric(14,2) not null,   -- lo que se liquida ahora (puede ser negativo: ajuste)
  primary key (liquidacion_id, cc_id)
);
create index on comisiones_liquidacion_items (cc_id);

-- ---------------------------------------------------------------------
-- 2. Vendedor de cada factura
-- ---------------------------------------------------------------------
create or replace function vendedor_de_factura() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.vendedor_id is null and new.tipo in ('factura', 'consumo_consignacion') and new.importe > 0 then
    new.vendedor_id := coalesce(
      (select vendedor_id from distribuidores where id = new.distribuidor_id),
      (select pe.vendedor_id from pedidos pe join perfiles pf on pf.id = pe.vendedor_id
        where pe.id = new.pedido_id and pf.rol = 'vendedor'));
  end if;
  return new;
end $$;
create trigger t_vendedor_de_factura before insert on cc_movimientos
  for each row execute function vendedor_de_factura();

-- % vigente de un vendedor a una fecha
create or replace function pct_comision(p_vendedor uuid, p_fecha date) returns numeric
language sql stable security definer set search_path = public as $$
  select pct from comisiones_vendedores
   where vendedor_id = p_vendedor and vigente_desde <= p_fecha
   order by vigente_desde desc limit 1
$$;

-- ---------------------------------------------------------------------
-- 3. Comisión por factura
-- ---------------------------------------------------------------------
create view v_comisiones_facturas with (security_invoker = on) as
with deb as (
  select c.id, c.distribuidor_id, c.fecha, c.tipo, c.comprobante, c.importe, c.pedido_id,
         coalesce(c.vendedor_id, d.vendedor_id) as vendedor_id,
         coalesce(c.vencimiento, c.fecha) as vencimiento,
         sum(c.importe) over (partition by c.distribuidor_id
                              order by coalesce(c.vencimiento, c.fecha), c.fecha, c.created_at, c.id) as acumulado
  from cc_movimientos c join distribuidores d on d.id = c.distribuidor_id
  where c.importe > 0
),
cre as (
  select distribuidor_id,
         coalesce(-sum(importe) filter (where tipo <> 'pago'), 0) as otros,
         coalesce(-sum(importe) filter (where tipo = 'pago'), 0)  as cobros
  from cc_movimientos where importe < 0 group by distribuidor_id
),
x as (
  select deb.*,
         greatest(0, least(deb.acumulado, coalesce(cre.otros, 0) + coalesce(cre.cobros, 0))
                     - greatest(deb.acumulado - deb.importe, coalesce(cre.otros, 0))) as cobrado,
         pct_comision(deb.vendedor_id, deb.fecha) as pct
  from deb left join cre on cre.distribuidor_id = deb.distribuidor_id
  where deb.tipo in ('factura', 'consumo_consignacion') and deb.vendedor_id is not null
),
liq as (
  select i.cc_id, sum(i.importe) as liquidado
  from comisiones_liquidacion_items i join comisiones_liquidaciones l on l.id = i.liquidacion_id
  where not l.anulada group by i.cc_id
)
select x.id, x.distribuidor_id, di.razon_social as distribuidor, x.vendedor_id, pf.nombre as vendedor,
       x.fecha, x.tipo, x.comprobante, x.pedido_id, x.vencimiento, x.importe, x.cobrado,
       x.importe - x.cobrado as a_cobrar,
       coalesce(x.pct, 0) as pct,
       round(x.importe * coalesce(x.pct, 0) / 100, 2) as comision_total,
       round(x.cobrado * coalesce(x.pct, 0) / 100, 2) as devengada,
       coalesce(liq.liquidado, 0) as liquidado,
       round(x.cobrado * coalesce(x.pct, 0) / 100, 2) - coalesce(liq.liquidado, 0) as a_liquidar
from x
join distribuidores di on di.id = x.distribuidor_id
join perfiles pf on pf.id = x.vendedor_id
left join liq on liq.cc_id = x.id
where es_admin() or x.vendedor_id = auth.uid();

create view v_comisiones_liquidaciones with (security_invoker = on) as
select l.*, pf.nombre as vendedor, pr.razon_social as proveedor,
       coalesce(f.cancelado, 0) as pagado,
       case when l.anulada then 0 else coalesce(f.pendiente, 0) end as pendiente,
       case when l.anulada then 'anulada' else coalesce(f.estado, 'pendiente') end as estado
from comisiones_liquidaciones l
join perfiles pf on pf.id = l.vendedor_id
join proveedores pr on pr.id = l.proveedor_id
left join v_facturas_proveedores f on f.id = l.factura_id
where es_admin() or l.vendedor_id = auth.uid();

create view v_comisiones_vendedores with (security_invoker = on) as
with fac as (
  select vendedor_id, count(*) as facturas, sum(importe) as facturado, sum(cobrado) as cobrado,
         sum(comision_total) as comision_total, sum(devengada) as devengada, sum(a_liquidar) as a_liquidar
  from v_comisiones_facturas group by vendedor_id
),
liq as (
  select vendedor_id, count(*) as liquidaciones, sum(importe) as liquidado, sum(pagado) as pagado, sum(pendiente) as pendiente_pago
  from v_comisiones_liquidaciones where estado <> 'anulada' group by vendedor_id
)
select p.id as vendedor_id, p.nombre as vendedor, p.rol, p.activo,
       pct_comision(p.id, current_date) as pct_actual,
       (select pr.id from proveedores pr where pr.vendedor_id = p.id) as proveedor_id,
       coalesce(fac.facturas, 0) as facturas, coalesce(fac.facturado, 0) as facturado, coalesce(fac.cobrado, 0) as cobrado,
       coalesce(fac.comision_total, 0) as comision_total, coalesce(fac.devengada, 0) as devengada,
       coalesce(fac.comision_total, 0) - coalesce(fac.devengada, 0) as a_cobrar,
       coalesce(fac.a_liquidar, 0) as a_liquidar,
       coalesce(liq.liquidaciones, 0) as liquidaciones, coalesce(liq.liquidado, 0) as liquidado,
       coalesce(liq.pagado, 0) as pagado, coalesce(liq.pendiente_pago, 0) as pendiente_pago
from perfiles p
left join fac on fac.vendedor_id = p.id
left join liq on liq.vendedor_id = p.id
where (es_admin() or p.id = auth.uid())
  and (fac.vendedor_id is not null or liq.vendedor_id is not null
       or exists (select 1 from comisiones_vendedores c where c.vendedor_id = p.id));

-- ---------------------------------------------------------------------
-- 4. Proveedor del vendedor, liquidar, anular y reasignar
-- ---------------------------------------------------------------------
-- Devuelve el proveedor vinculado al vendedor: el que ya tiene vinculado, si
-- no uno sin vincular con el mismo nombre, y si no lo crea.
create or replace function proveedor_de_vendedor(p_vendedor uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; pf perfiles%rowtype;
begin
  if not es_admin() then raise exception 'Solo un administrador puede hacer esto.'; end if;
  select id into v_id from proveedores where vendedor_id = p_vendedor;
  if v_id is not null then return v_id; end if;
  select * into pf from perfiles where id = p_vendedor;
  if not found then raise exception 'Vendedor inexistente'; end if;
  select id into v_id from proveedores
   where vendedor_id is null and lower(trim(razon_social)) = lower(trim(pf.nombre))
   order by created_at limit 1;
  if v_id is not null then
    update proveedores set vendedor_id = p_vendedor where id = v_id;
  else
    insert into proveedores (razon_social, rubro, email, dias_pago, notas, vendedor_id)
    values (pf.nombre, 'Comisiones', pf.email, 15, 'Creado para liquidar comisiones del vendedor.', p_vendedor)
    returning id into v_id;
    -- el depósito automático no se usa para un vendedor
    update depositos set activo = false where proveedor_id = v_id;
  end if;
  return v_id;
end $$;

create or replace function liquidar_comisiones(
  p_vendedor uuid, p_fecha date default null, p_numero text default null,
  p_vencimiento date default null, p_notas text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_total numeric; v_prov uuid; v_dias int; v_id uuid; v_num int; v_comp text; v_fac uuid; v_nombre text;
begin
  if not es_admin() then raise exception 'Solo un administrador puede liquidar comisiones.'; end if;
  perform pg_advisory_xact_lock(hashtext('comisiones:' || p_vendedor::text));
  p_fecha := coalesce(p_fecha, current_date);
  select sum(a_liquidar) into v_total from v_comisiones_facturas where vendedor_id = p_vendedor and a_liquidar <> 0;
  if coalesce(v_total, 0) <= 0 then
    raise exception 'No hay comisiones cobradas pendientes de liquidar para este vendedor.';
  end if;
  if p_vencimiento is not null and p_vencimiento < p_fecha then
    raise exception 'El vencimiento no puede ser anterior a la fecha de la liquidación.';
  end if;
  select nombre into v_nombre from perfiles where id = p_vendedor;
  v_prov := proveedor_de_vendedor(p_vendedor);
  select dias_pago into v_dias from proveedores where id = v_prov;

  insert into comisiones_liquidaciones (vendedor_id, fecha, importe, proveedor_id, comprobante, notas)
  values (p_vendedor, p_fecha, v_total, v_prov, 'pendiente', nullif(trim(p_notas), ''))
  returning id, numero into v_id, v_num;
  v_comp := coalesce(nullif(trim(p_numero), ''), 'COM-' || lpad(v_num::text, 5, '0'));
  if exists (select 1 from cc_proveedores where proveedor_id = v_prov and tipo = 'factura' and comprobante = v_comp) then
    raise exception 'Ya existe la factura % de este proveedor.', v_comp;
  end if;

  insert into cc_proveedores (proveedor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, created_by)
  values (v_prov, p_fecha, 'factura', v_total, coalesce(p_vencimiento, p_fecha + v_dias), v_comp,
          'Comisiones de ' || v_nombre || ' — liquidación #' || v_num, auth.uid())
  returning id into v_fac;
  update comisiones_liquidaciones
     set factura_id = v_fac, comprobante = v_comp, vencimiento = coalesce(p_vencimiento, p_fecha + v_dias)
   where id = v_id;

  insert into comisiones_liquidacion_items (liquidacion_id, cc_id, cobrado, pct, importe)
  select v_id, id, cobrado, pct, a_liquidar from v_comisiones_facturas
   where vendedor_id = p_vendedor and a_liquidar <> 0;
  return v_id;
end $$;

-- Anular una liquidación que todavía no se pagó: se borra su factura de
-- proveedor (la generó el sistema y no tiene pagos) y lo liquidado vuelve a
-- quedar "a liquidar".
create or replace function anular_liquidacion_comisiones(p_liq uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l comisiones_liquidaciones%rowtype; v_cancelado numeric;
begin
  if not es_admin() then raise exception 'Solo un administrador puede anular liquidaciones.'; end if;
  select * into l from comisiones_liquidaciones where id = p_liq for update;
  if not found then raise exception 'Liquidación inexistente'; end if;
  if l.anulada then raise exception 'La liquidación #% ya está anulada.', l.numero; end if;
  if l.factura_id is not null then
    select cancelado into v_cancelado from v_facturas_proveedores where id = l.factura_id;
    if coalesce(v_cancelado, 0) > 0 or exists (select 1 from aplicaciones_pago where factura_id = l.factura_id) then
      raise exception 'La liquidación #% ya tiene pagos aplicados: no se puede anular.', l.numero;
    end if;
    update comisiones_liquidaciones set factura_id = null where id = p_liq;
    delete from cc_proveedores where id = l.factura_id;
  end if;
  update comisiones_liquidaciones set anulada = true, anulada_en = current_date where id = p_liq;
end $$;

-- Cambiar el vendedor de una factura (si todavía no se liquidó nada de ella)
create or replace function asignar_vendedor_factura(p_cc uuid, p_vendedor uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo un administrador puede cambiar el vendedor de una factura.'; end if;
  if not exists (select 1 from cc_movimientos where id = p_cc and tipo in ('factura', 'consumo_consignacion')) then
    raise exception 'Solo se asigna vendedor a facturas.';
  end if;
  if exists (select 1 from comisiones_liquidacion_items i join comisiones_liquidaciones l on l.id = i.liquidacion_id
              where i.cc_id = p_cc and not l.anulada) then
    raise exception 'La comisión de esta factura ya se liquidó: anulá la liquidación antes de cambiar el vendedor.';
  end if;
  update cc_movimientos set vendedor_id = p_vendedor where id = p_cc;
end $$;

-- ---------------------------------------------------------------------
-- 5. Seguridad: el admin ve todo; cada vendedor, lo suyo
-- ---------------------------------------------------------------------
alter table comisiones_vendedores        enable row level security;
alter table comisiones_liquidaciones     enable row level security;
alter table comisiones_liquidacion_items enable row level security;

create policy lee   on comisiones_vendedores for select to authenticated using (es_admin() or vendedor_id = auth.uid());
create policy admin on comisiones_vendedores for all to authenticated using (es_admin()) with check (es_admin());
create policy lee   on comisiones_liquidaciones for select to authenticated using (es_admin() or vendedor_id = auth.uid());
create policy lee   on comisiones_liquidacion_items for select to authenticated using (
  exists (select 1 from comisiones_liquidaciones l where l.id = liquidacion_id and (es_admin() or l.vendedor_id = auth.uid())));

revoke execute on function vendedor_de_factura(), pct_comision(uuid, date), proveedor_de_vendedor(uuid),
  liquidar_comisiones(uuid, date, text, date, text), anular_liquidacion_comisiones(uuid),
  asignar_vendedor_factura(uuid, uuid) from public, anon;
-- Supabase da permiso de ejecución por defecto a las funciones nuevas: la del trigger no se expone
revoke execute on function vendedor_de_factura() from authenticated;
grant execute on function pct_comision(uuid, date), proveedor_de_vendedor(uuid),
  liquidar_comisiones(uuid, date, text, date, text), anular_liquidacion_comisiones(uuid),
  asignar_vendedor_factura(uuid, uuid) to authenticated;
