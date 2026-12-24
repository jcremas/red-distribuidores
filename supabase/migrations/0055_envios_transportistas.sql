-- 0055: transportistas y envíos. Aprobado por Javier (24/12/2026). Aditiva.
-- El transportista es un proveedor (proveedores.transportista): ya tiene cuenta corriente con nosotros y su depósito
-- propio (si guarda stock, se le traslada y se entrega desde ahí con entregar_pedido_desde). Cada pedido que sale con
-- transportista tiene un envío (programado → en_viaje → entregado, o anulado) con el costo estimado del flete, que
-- queda como pendiente de pago (cashflow) hasta que llega la factura del transportista: facturar_envios() la carga en
-- su cuenta (registrar_comprobante_proveedor) y anula esos pendientes. La deuda nace con la factura, como siempre.
-- El costo es solo de los internos; distribuidores y clientes ven el estado con envios_seguimiento().

alter table proveedores add column if not exists transportista boolean not null default false;
comment on column proveedores.transportista is 'Lleva pedidos: se le asignan envíos (0055)';

create table if not exists envios (
  id              uuid primary key default gen_random_uuid(),
  numero          int generated always as identity unique,
  pedido_id       uuid not null references pedidos(id),
  transportista_id uuid not null references proveedores(id),
  deposito_id     uuid references depositos(id),
  fecha           date not null default current_date,
  estado          text not null default 'programado' check (estado in ('programado','en_viaje','entregado','anulado')),
  remito          text,
  seguimiento     text,
  costo_estimado  numeric(14,2) check (costo_estimado >= 0),
  pendiente_id    uuid references pendientes_pago(id),
  factura_id      uuid references cc_proveedores(id),
  notas           text,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);
create index if not exists envios_pedido_idx on envios (pedido_id);
create index if not exists envios_transportista_idx on envios (transportista_id, estado);
alter table envios enable row level security;
create policy interno_lee on envios for select to authenticated using (es_interno());
grant select on envios to authenticated;
comment on table envios is 'Envíos de pedidos con transportista; el costo solo lo ven los internos (0055)';

create or replace view v_envios with (security_invoker = on) as
select e.*, pe.numero as pedido_numero, pe.estado as pedido_estado, d.razon_social as destinatario, pr.razon_social as transportista,
       dep.nombre as deposito, cp.comprobante as factura, pe.pedido_cliente_id
from envios e
join pedidos pe on pe.id = e.pedido_id
join distribuidores d on d.id = pe.distribuidor_id
join proveedores pr on pr.id = e.transportista_id
left join depositos dep on dep.id = e.deposito_id
left join cc_proveedores cp on cp.id = e.factura_id;

-- p: {id?, pedido_id, transportista_id, deposito_id, fecha, remito, seguimiento, costo_estimado, notas}
create or replace function guardar_envio(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare e envios%rowtype; v_id uuid := nullif(p->>'id', '')::uuid; v_ped pedidos%rowtype; t proveedores%rowtype;
        v_costo numeric := nullif(p->>'costo_estimado', '')::numeric; v_pend uuid;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if v_id is not null then
    select * into e from envios where id = v_id for update;
    if not found then raise exception 'Envío inexistente'; end if;
    if e.factura_id is not null then raise exception 'El envío #% ya está facturado', e.numero using errcode = 'P0B55'; end if;
    if e.estado = 'anulado' then raise exception 'El envío #% está anulado', e.numero using errcode = 'P0B55'; end if;
  end if;
  select * into v_ped from pedidos where id = coalesce(e.pedido_id, nullif(p->>'pedido_id', '')::uuid);
  if not found then raise exception 'Pedido inexistente'; end if;
  if v_ped.estado = 'anulado' then raise exception 'El pedido #% está anulado', v_ped.numero using errcode = 'P0B55'; end if;
  select * into t from proveedores where id = nullif(p->>'transportista_id', '')::uuid;
  if not found or not t.transportista or not t.activo then
    raise exception 'Elegí un transportista activo' using errcode = 'P0B55';
  end if;
  if v_costo is not null and v_costo < 0 then raise exception 'El costo no puede ser negativo'; end if;

  if v_id is null then
    insert into envios (pedido_id, transportista_id, deposito_id, fecha, remito, seguimiento, costo_estimado, notas)
    values (v_ped.id, t.id, coalesce(nullif(p->>'deposito_id', '')::uuid, v_ped.deposito_id),
            coalesce(nullif(p->>'fecha', '')::date, current_date), nullif(trim(p->>'remito'), ''), nullif(trim(p->>'seguimiento'), ''),
            v_costo, nullif(trim(p->>'notas'), ''))
    returning * into e;
  else
    update envios set transportista_id = t.id, deposito_id = nullif(p->>'deposito_id', '')::uuid,
           fecha = coalesce(nullif(p->>'fecha', '')::date, fecha), remito = nullif(trim(p->>'remito'), ''),
           seguimiento = nullif(trim(p->>'seguimiento'), ''), costo_estimado = v_costo, notas = nullif(trim(p->>'notas'), ''),
           actualizado_en = now()
    where id = v_id returning * into e;
  end if;

  -- el flete estimado es un pendiente de pago hasta que llega la factura
  if coalesce(e.costo_estimado, 0) > 0 then
    if e.pendiente_id is null then
      insert into pendientes_pago (concepto, categoria, beneficiario, importe, vencimiento, notas)
      values ('Flete envío #' || e.numero || ' · pedido #' || v_ped.numero, 'flete', t.razon_social, e.costo_estimado,
              e.fecha + t.dias_pago, 'Estimado; se anula al cargar la factura del transportista')
      returning id into v_pend;
      update envios set pendiente_id = v_pend where id = e.id;
    else
      update pendientes_pago set importe = e.costo_estimado, beneficiario = t.razon_social, vencimiento = e.fecha + t.dias_pago, anulado = false
      where id = e.pendiente_id;
    end if;
  elsif e.pendiente_id is not null then
    update pendientes_pago set anulado = true where id = e.pendiente_id;
  end if;
  return e.id;
end $$;

create or replace function avanzar_envio(p_envio uuid, p_estado text)
returns void language plpgsql security definer set search_path = public as $$
declare e envios%rowtype;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into e from envios where id = p_envio for update;
  if not found then raise exception 'Envío inexistente'; end if;
  if not ((e.estado = 'programado' and p_estado in ('en_viaje', 'entregado', 'anulado'))
       or (e.estado = 'en_viaje' and p_estado in ('entregado', 'anulado'))) then
    raise exception 'Un envío % no pasa a %', e.estado, p_estado using errcode = 'P0B55';
  end if;
  if p_estado = 'anulado' and e.factura_id is not null then
    raise exception 'El envío #% ya está facturado', e.numero using errcode = 'P0B55';
  end if;
  update envios set estado = p_estado, actualizado_en = now() where id = p_envio;
  if p_estado = 'anulado' and e.pendiente_id is not null then update pendientes_pago set anulado = true where id = e.pendiente_id; end if;
end $$;

create or replace function facturar_envios(p_transportista uuid, p_envios uuid[], p_fecha date, p_numero text, p_importe numeric, p_vencimiento date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int; v_lista text;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if coalesce(array_length(p_envios, 1), 0) = 0 then raise exception 'Elegí los envíos que cubre la factura' using errcode = 'P0B55'; end if;
  select count(*), string_agg('#' || numero, ', ' order by numero) into v_n, v_lista from envios
  where id = any(p_envios) and transportista_id = p_transportista and estado <> 'anulado' and factura_id is null;
  if v_n <> (select count(distinct x) from unnest(p_envios) x) then
    raise exception 'Hay envíos de otro transportista, anulados o ya facturados' using errcode = 'P0B55';
  end if;
  perform 1 from envios where id = any(p_envios) for update;
  v_id := registrar_comprobante_proveedor(p_transportista, 'factura', p_fecha, p_numero, p_importe, p_vencimiento, 'Fletes: envíos ' || v_lista);
  update envios set factura_id = v_id, actualizado_en = now() where id = any(p_envios);
  update pendientes_pago set anulado = true where id in (select pendiente_id from envios where id = any(p_envios) and pendiente_id is not null);
  return v_id;
end $$;

-- Estado de los envíos sin costos: internos, el distribuidor del pedido o el cliente de la venta directa
create or replace function envios_seguimiento(p_pedidos uuid[] default null, p_pedidos_cliente uuid[] default null)
returns table (envio_id uuid, numero int, pedido_id uuid, pedido_cliente_id uuid, transportista text, estado text, fecha date,
               remito text, seguimiento text)
language sql stable security definer set search_path = public as $$
  select e.id, e.numero, e.pedido_id, pe.pedido_cliente_id, pr.razon_social, e.estado, e.fecha, e.remito, e.seguimiento
  from envios e join pedidos pe on pe.id = e.pedido_id join proveedores pr on pr.id = e.transportista_id
  where (e.pedido_id = any(coalesce(p_pedidos, '{}')) or pe.pedido_cliente_id = any(coalesce(p_pedidos_cliente, '{}')))
    and (es_interno() or pe.distribuidor_id = mi_distribuidor()
         or exists (select 1 from pedidos_cliente pc where pc.id = pe.pedido_cliente_id and pc.cliente_id = mi_cliente()))
  order by e.fecha, e.numero;
$$;

revoke all on function guardar_envio(jsonb), avanzar_envio(uuid, text), facturar_envios(uuid, uuid[], date, text, numeric, date),
  envios_seguimiento(uuid[], uuid[]) from public, anon;
grant execute on function guardar_envio(jsonb), avanzar_envio(uuid, text), facturar_envios(uuid, uuid[], date, text, numeric, date),
  envios_seguimiento(uuid[], uuid[]) to authenticated;
grant select on v_envios to authenticated;
