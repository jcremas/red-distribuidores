-- =====================================================================
-- 0009 · La deuda nace con la factura
--
-- * Pedido en firme: entregar ya NO genera la factura. Facturar es un paso
--   aparte (facturar_pedido: número, fecha, vencimiento), antes o después
--   de la entrega. entregar_pedido(…, nro_factura) con número sigue
--   entregando y facturando en un paso.
-- * Consignación: la venta del distribuidor a su cliente final ya NO genera
--   deuda. Lo vendido queda "a facturar" (v_consignacion_a_facturar) hasta
--   que un interno lo factura (facturar_consignacion).
-- * Ventas (v_facturacion, tablero, estadísticas): cuentan lo facturado,
--   en la fecha de la factura.
-- * Lo ya cargado no se toca: los "Consignación vendida" anteriores siguen
--   siendo deuda y venta (en la fecha de la venta).
-- Aditiva: no borra ni modifica datos existentes.
-- =====================================================================

-- Ítems de consignación vendidos que ya se facturaron
create table consignacion_facturada (
  venta_item_id uuid primary key references venta_items(id),
  cc_id         uuid not null references cc_movimientos(id),
  created_at    timestamptz not null default now()
);
create index on consignacion_facturada (cc_id);

-- ---------------------------------------------------------------------
-- 1. Facturar un pedido en firme
-- ---------------------------------------------------------------------
create or replace function facturar_pedido(p_pedido uuid, p_fecha date, p_numero text, p_vencimiento date default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare p pedidos%rowtype; v_dias int; v_total numeric; v_id uuid; v_nro text := nullif(trim(p_numero), '');
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into p from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.modalidad <> 'firme' then
    raise exception 'El pedido #% es en consignación: se factura lo que el distribuidor vende.', p.numero;
  end if;
  if p.estado not in ('confirmado', 'entregado') then
    raise exception 'Para facturar, el pedido #% tiene que estar confirmado o entregado (está %).', p.numero, p.estado;
  end if;
  if exists (select 1 from cc_movimientos where pedido_id = p_pedido and tipo = 'factura') then
    raise exception 'El pedido #% ya está facturado.', p.numero;
  end if;
  if v_nro is null then raise exception 'Indicá el número de factura.'; end if;
  if exists (select 1 from cc_movimientos where distribuidor_id = p.distribuidor_id and tipo = 'factura' and comprobante = v_nro) then
    raise exception 'Ya existe la factura % de este distribuidor.', v_nro;
  end if;
  select sum(subtotal) into v_total from pedido_items where pedido_id = p_pedido;
  if coalesce(v_total, 0) <= 0 then raise exception 'El pedido #% no tiene importe para facturar.', p.numero; end if;
  p_fecha := coalesce(p_fecha, current_date);
  select dias_pago into v_dias from distribuidores where id = p.distribuidor_id;
  if p_vencimiento is not null and p_vencimiento < p_fecha then
    raise exception 'El vencimiento no puede ser anterior a la fecha de la factura.';
  end if;
  p_vencimiento := coalesce(p_vencimiento, p_fecha + v_dias);

  insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, pedido_id, created_by)
  values (p.distribuidor_id, p_fecha, 'factura', v_total, p_vencimiento, v_nro,
          'Venta en firme — pedido #' || p.numero, p_pedido, auth.uid())
  returning id into v_id;
  update pedidos set nro_factura = v_nro, vencimiento = p_vencimiento where id = p_pedido;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 2. Entregar: suma stock; solo factura si se indica el número
-- ---------------------------------------------------------------------
create or replace function entregar_pedido(p_pedido uuid, p_fecha date default current_date, p_nro_factura text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare p pedidos%rowtype; v_nro text := nullif(trim(p_nro_factura), '');
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into p from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.estado not in ('borrador','solicitado','confirmado') then
    raise exception 'El pedido está %', p.estado;
  end if;
  if not exists (select 1 from pedido_items where pedido_id = p_pedido) then
    raise exception 'El pedido no tiene ítems';
  end if;
  p_fecha := coalesce(p_fecha, current_date);

  perform set_config('app.entregando', 'si', true);
  update pedidos set estado = 'entregado', fecha_entrega = p_fecha where id = p_pedido;
  perform set_config('app.entregando', '', true);

  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, pedido_id, created_by)
  select p.distribuidor_id, producto_id, p.modalidad, sum(cantidad + bonificadas), 'entrega', p_fecha, p_pedido, auth.uid()
  from pedido_items where pedido_id = p_pedido group by producto_id;

  -- "Entregar y facturar": con número, factura en la fecha de entrega (si no estaba facturado)
  if p.modalidad = 'firme' and v_nro is not null
     and not exists (select 1 from cc_movimientos where pedido_id = p_pedido and tipo = 'factura') then
    perform facturar_pedido(p_pedido, p_fecha, v_nro);
  end if;
end $$;

-- Un pedido facturado no se anula (se corrige con nota de crédito)
create or replace function antes_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creado_por := auth.uid();
    if not puede_operar() then        -- distribuidor: solo puede "solicitar"
      new.estado := 'solicitado';
      new.distribuidor_id := mi_distribuidor();
    end if;
  elsif tg_op = 'UPDATE' then
    if new.estado = 'entregado' and old.estado <> 'entregado'
       and coalesce(current_setting('app.entregando', true),'') <> 'si' then
      raise exception 'Para entregar un pedido usá la acción "Entregar" (suma el stock del distribuidor).';
    end if;
    if old.estado = 'entregado' and new.estado <> 'entregado' then
      raise exception 'Un pedido entregado no se puede cambiar de estado. Registrá una devolución.';
    end if;
    if new.estado = 'anulado' and old.estado <> 'anulado'
       and exists (select 1 from cc_movimientos where pedido_id = new.id and tipo = 'factura') then
      raise exception 'El pedido #% ya está facturado: para anularlo registrá una nota de crédito.', new.numero;
    end if;
  end if;
  return new;
end $$;

-- Un pedido facturado no cambia sus ítems
create or replace function pedido_facturado_fijo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ped uuid := coalesce(new.pedido_id, old.pedido_id); v_nro int;
begin
  if exists (select 1 from cc_movimientos where pedido_id = v_ped and tipo = 'factura') then
    select numero into v_nro from pedidos where id = v_ped;
    raise exception 'El pedido #% ya está facturado: sus ítems no se pueden cambiar.', v_nro;
  end if;
  return coalesce(new, old);
end $$;
create trigger t_pedido_facturado_fijo before insert or update or delete on pedido_items
  for each row execute function pedido_facturado_fijo();

-- ---------------------------------------------------------------------
-- 3. Venta del distribuidor a su cliente: solo stock (sin deuda)
-- ---------------------------------------------------------------------
create or replace function despues_venta_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; v_stock int; v_prod text;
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
  -- La consignación vendida queda "a facturar" (v_consignacion_a_facturar); la deuda nace al facturarla.
  return new;
end $$;

create or replace function anular_venta(p_venta uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  if (select anulada from ventas where id = p_venta) then raise exception 'La venta ya está anulada'; end if;
  if exists (select 1 from consignacion_facturada cf join venta_items vi on vi.id = cf.venta_item_id where vi.venta_id = p_venta) then
    raise exception 'La consignación de esta venta ya se facturó: no se puede anular. Si hubo un error, registrá una nota de crédito al distribuidor.';
  end if;
  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, venta_id, nota, created_by)
  select distribuidor_id, producto_id, modalidad, -cantidad, 'anulacion_venta', current_date, venta_id, 'Anulación de venta', auth.uid()
  from movimientos_stock where venta_id = p_venta and tipo = 'venta_cliente';
  -- Ventas anteriores a esta versión: revierte la deuda que habían generado
  insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, comprobante, descripcion, venta_id, created_by)
  select distribuidor_id, current_date, 'anulacion', -importe, comprobante, 'Anulación: ' || descripcion, venta_id, auth.uid()
  from cc_movimientos where venta_id = p_venta and tipo = 'consumo_consignacion';
  update ventas set anulada = true where id = p_venta;
end $$;

-- ---------------------------------------------------------------------
-- 4. A facturar
-- ---------------------------------------------------------------------
create view v_consignacion_a_facturar with (security_invoker = on) as
select vi.id as venta_item_id, v.id as venta_id, v.distribuidor_id, d.razon_social as distribuidor,
       v.fecha, v.comprobante, c.razon_social as cliente, vi.producto_id, p.nombre as producto,
       vi.cantidad, vi.precio_consignacion, vi.cantidad * vi.precio_consignacion as importe
from venta_items vi
join ventas v on v.id = vi.venta_id
join distribuidores d on d.id = v.distribuidor_id
join productos p on p.id = vi.producto_id
left join clientes c on c.id = v.cliente_id
where vi.modalidad = 'consignacion' and not v.anulada
  and not exists (select 1 from consignacion_facturada cf where cf.venta_item_id = vi.id)
  -- las ventas anteriores a esta versión ya generaron su deuda al venderse
  and not exists (select 1 from cc_movimientos m where m.venta_id = v.id and m.tipo = 'consumo_consignacion');

create view v_pedidos_a_facturar with (security_invoker = on) as
select pe.id, pe.numero, pe.distribuidor_id, d.razon_social as distribuidor, pe.fecha, pe.estado, pe.fecha_entrega,
       (select sum(i.subtotal) from pedido_items i where i.pedido_id = pe.id) as importe,
       (select sum(i.cantidad + i.bonificadas) from pedido_items i where i.pedido_id = pe.id) as unidades
from pedidos pe
join distribuidores d on d.id = pe.distribuidor_id
where pe.modalidad = 'firme' and pe.estado in ('confirmado', 'entregado')
  and not exists (select 1 from cc_movimientos m where m.pedido_id = pe.id and m.tipo = 'factura');

-- Factura de lo vendido en consignación hasta una fecha (todo lo pendiente del distribuidor)
create or replace function facturar_consignacion(
  p_dist uuid, p_hasta date, p_fecha date, p_numero text, p_vencimiento date default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_dias int; v_total numeric; v_unid int; v_id uuid; v_nro text := nullif(trim(p_numero), '');
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select dias_pago into v_dias from distribuidores where id = p_dist for update;
  if not found then raise exception 'Distribuidor inexistente'; end if;
  if v_nro is null then raise exception 'Indicá el número de factura.'; end if;
  if exists (select 1 from cc_movimientos where distribuidor_id = p_dist and tipo = 'factura' and comprobante = v_nro) then
    raise exception 'Ya existe la factura % de este distribuidor.', v_nro;
  end if;
  p_fecha := coalesce(p_fecha, current_date);
  p_hasta := coalesce(p_hasta, p_fecha);
  select sum(importe), sum(cantidad) into v_total, v_unid
    from v_consignacion_a_facturar where distribuidor_id = p_dist and fecha <= p_hasta;
  if coalesce(v_total, 0) <= 0 then raise exception 'No hay consignación vendida para facturar hasta el %.', to_char(p_hasta, 'DD/MM/YYYY'); end if;
  if p_vencimiento is not null and p_vencimiento < p_fecha then
    raise exception 'El vencimiento no puede ser anterior a la fecha de la factura.';
  end if;

  insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, created_by)
  values (p_dist, p_fecha, 'factura', v_total, coalesce(p_vencimiento, p_fecha + v_dias), v_nro,
          'Consignación vendida hasta el ' || to_char(p_hasta, 'DD/MM/YYYY') || ' — ' || v_unid || ' u', auth.uid())
  returning id into v_id;
  insert into consignacion_facturada (venta_item_id, cc_id)
  select venta_item_id, v_id from v_consignacion_a_facturar where distribuidor_id = p_dist and fecha <= p_hasta;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 5. Ventas = lo facturado (en la fecha de la factura)
-- ---------------------------------------------------------------------
create or replace view v_facturacion with (security_invoker = on) as
select f.fecha, pe.distribuidor_id, i.producto_id, 'venta_firme'::text as origen,
       (i.cantidad + i.bonificadas) as unidades, i.bonificadas as unidades_bonificadas,
       i.subtotal as importe, round(i.cantidad * i.precio_lista - i.subtotal, 2) as descuento,
       (i.cantidad + i.bonificadas) * costo_a_fecha(i.producto_id, f.fecha) as costo
from pedido_items i
join pedidos pe on pe.id = i.pedido_id
join cc_movimientos f on f.pedido_id = pe.id and f.tipo = 'factura'
where pe.modalidad = 'firme'
union all
-- consignación vendida y facturada
select f.fecha, v.distribuidor_id, vi.producto_id, 'consignacion_facturada',
       vi.cantidad, 0, vi.cantidad * vi.precio_consignacion, 0,
       vi.cantidad * costo_a_fecha(vi.producto_id, f.fecha)
from consignacion_facturada cf
join venta_items vi on vi.id = cf.venta_item_id
join ventas v on v.id = vi.venta_id
join cc_movimientos f on f.id = cf.cc_id
where not v.anulada
union all
-- consignación vendida antes de esta versión (se cobró al venderse)
select v.fecha, v.distribuidor_id, vi.producto_id, 'consignacion_vendida',
       vi.cantidad, 0, vi.cantidad * vi.precio_consignacion, 0,
       vi.cantidad * costo_a_fecha(vi.producto_id, v.fecha)
from venta_items vi join ventas v on v.id = vi.venta_id
where vi.modalidad = 'consignacion' and not v.anulada
  and exists (select 1 from cc_movimientos m where m.venta_id = v.id and m.tipo = 'consumo_consignacion')
union all
select d.fecha, d.distribuidor_id, di.producto_id, 'devolucion',
       -di.cantidad, 0, -di.cantidad * coalesce(di.precio_unitario,0), 0,
       -di.cantidad * costo_a_fecha(di.producto_id, d.fecha)
from devolucion_items di join devoluciones d on d.id = di.devolucion_id
where d.estado = 'aprobado' and di.modalidad = 'firme';

-- ---------------------------------------------------------------------
-- 6. Seguridad
-- ---------------------------------------------------------------------
alter table consignacion_facturada enable row level security;
create policy interno_lee on consignacion_facturada for select to authenticated using (es_interno());
create policy dist_lee on consignacion_facturada for select to authenticated using (
  exists (select 1 from venta_items vi join ventas v on v.id = vi.venta_id
           where vi.id = consignacion_facturada.venta_item_id and v.distribuidor_id = mi_distribuidor()));

revoke execute on function facturar_pedido(uuid, date, text, date), facturar_consignacion(uuid, date, date, text, date) from public, anon;
grant execute on function facturar_pedido(uuid, date, text, date), facturar_consignacion(uuid, date, date, text, date) to authenticated;
