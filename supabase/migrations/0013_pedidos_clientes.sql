-- =====================================================================
-- 0013 · Portal de clientes, etapa 3: pedidos de clientes
-- Flujo: el cliente envía (enviado) → la bodega revisa, puede editar y deriva
-- (derivado) o rechaza → el distribuidor confirma con el precio final
-- (confirmado) o rechaza → el distribuidor entrega (entregado) y se genera
-- sola su venta al cliente (registrar_venta: −stock, sell-out con el cliente
-- correcto; si sale de consignación queda a facturar, como toda venta).
-- El cliente puede cancelar mientras está enviado.
-- Todos los cambios pasan por funciones; las tablas solo se leen (RLS).
-- Aditiva y compatible con la versión anterior de la app.
-- =====================================================================

do $$ begin
  create type estado_pedido_cliente as enum ('enviado','derivado','confirmado','entregado','rechazado','cancelado');
exception when duplicate_object then null; end $$;

create table if not exists pedidos_cliente (
  id               uuid primary key default gen_random_uuid(),
  numero           int generated always as identity unique,
  cliente_id       uuid not null references clientes(id),
  distribuidor_id  uuid not null references distribuidores(id),
  estado           estado_pedido_cliente not null default 'enviado',
  observaciones    text,                 -- del cliente
  fecha_deseada    date,
  nota_bodega      text,                 -- mensaje de la bodega al derivar (lo ven cliente y distribuidor)
  motivo_rechazo   text,
  rechazado_por    text check (rechazado_por in ('bodega','distribuidor')),
  enviado_en       timestamptz not null default now(),
  derivado_en      timestamptz,
  confirmado_en    timestamptz,
  entregado_en     timestamptz,
  rechazado_en     timestamptz,
  cancelado_en     timestamptz,
  venta_id         uuid references ventas(id),
  creado_por       uuid default auth.uid(),
  created_at       timestamptz not null default now()
);
create index if not exists pedidos_cliente_cliente_idx on pedidos_cliente (cliente_id);
create index if not exists pedidos_cliente_dist_idx on pedidos_cliente (distribuidor_id, estado);
create index if not exists pedidos_cliente_venta_idx on pedidos_cliente (venta_id);

create table if not exists pedido_cliente_items (
  id                uuid primary key default gen_random_uuid(),
  pedido_id         uuid not null references pedidos_cliente(id) on delete cascade,
  producto_id       uuid not null references productos(id),
  producto          text not null,           -- nombre y SKU al momento del pedido (el cliente no lee productos)
  sku               text not null,
  cantidad          int not null check (cantidad > 0),
  precio_referencia numeric(14,2),           -- sugerido mayorista de la lista del distribuidor
  precio_final      numeric(14,2) check (precio_final >= 0),  -- lo fija el distribuidor al confirmar
  unique (pedido_id, producto_id)
);
create index if not exists pedido_cliente_items_prod_idx on pedido_cliente_items (producto_id);

-- Renglones validados: productos activos de la lista del distribuidor del cliente, cantidades > 0, sin repetidos
create or replace function renglones_pedido_cliente(p_cliente uuid, p_items jsonb)
returns table (producto_id uuid, producto text, sku text, cantidad int, precio_referencia numeric)
language plpgsql stable security definer set search_path = public as $$
declare i jsonb; v_prod uuid; v_cant int; v_vistos uuid[] := '{}';
begin
  if jsonb_typeof(coalesce(p_items, '[]')) <> 'array' or jsonb_array_length(coalesce(p_items, '[]')) = 0 then
    raise exception 'Agregá al menos un producto';
  end if;
  for i in select * from jsonb_array_elements(p_items) loop
    v_prod := (i->>'producto_id')::uuid;
    v_cant := (i->>'cantidad')::int;
    if v_cant is null or v_cant <= 0 then raise exception 'Las cantidades tienen que ser mayores que cero'; end if;
    if v_prod = any(v_vistos) then raise exception 'Hay un producto repetido en el pedido'; end if;
    v_vistos := v_vistos || v_prod;
    return query
      select p.id, p.nombre, p.sku, v_cant, lpi.precio_sugerido_mayorista
      from clientes c
      join distribuidores d on d.id = c.distribuidor_id
      join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id and lpi.producto_id = v_prod
      join productos p on p.id = lpi.producto_id and p.activo
      where c.id = p_cliente;
    if not found then raise exception 'Hay un producto que no está en el catálogo del cliente'; end if;
  end loop;
end $$;

-- El cliente envía un pedido
create or replace function crear_pedido_cliente(p_items jsonb, p_observaciones text default null, p_fecha_deseada date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_id uuid;
begin
  if v_cli is null then raise exception 'Solo un cliente puede enviar pedidos desde el portal'; end if;
  if p_fecha_deseada is not null and p_fecha_deseada < current_date then raise exception 'La fecha deseada no puede ser anterior a hoy'; end if;
  insert into pedidos_cliente (cliente_id, distribuidor_id, observaciones, fecha_deseada)
  select c.id, c.distribuidor_id, nullif(trim(p_observaciones), ''), p_fecha_deseada from clientes c where c.id = v_cli
  returning id into v_id;
  insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
  select v_id, r.producto_id, r.producto, r.sku, r.cantidad, r.precio_referencia from renglones_pedido_cliente(v_cli, p_items) r;
  return v_id;
end $$;

-- El cliente cancela (solo mientras la bodega no lo derivó)
create or replace function cancelar_pedido_cliente(p_pedido uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or p.cliente_id is distinct from mi_cliente() then raise exception 'Pedido inexistente'; end if;
  if p.estado <> 'enviado' then raise exception 'El pedido ya fue derivado a tu distribuidor: pedile a él que lo cancele'; end if;
  update pedidos_cliente set estado = 'cancelado', cancelado_en = now() where id = p_pedido;
end $$;

-- La bodega cambia los renglones antes de derivar (reemplaza todos)
create or replace function editar_pedido_cliente(p_pedido uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype;
begin
  if not es_interno() then raise exception 'Solo la bodega puede editar un pedido de cliente'; end if;
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.estado <> 'enviado' then raise exception 'Solo se edita un pedido antes de derivarlo (está %)', p.estado; end if;
  perform count(*) from renglones_pedido_cliente(p.cliente_id, p_items);  -- valida antes de borrar
  delete from pedido_cliente_items where pedido_id = p_pedido;
  insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
  select p_pedido, r.producto_id, r.producto, r.sku, r.cantidad, r.precio_referencia from renglones_pedido_cliente(p.cliente_id, p_items) r;
end $$;

-- La bodega deriva al distribuidor del cliente
create or replace function derivar_pedido_cliente(p_pedido uuid, p_nota text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype;
begin
  if not es_interno() then raise exception 'Solo la bodega puede derivar un pedido de cliente'; end if;
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.estado <> 'enviado' then raise exception 'Solo se deriva un pedido enviado (está %)', p.estado; end if;
  update pedidos_cliente set estado = 'derivado', derivado_en = now(), nota_bodega = nullif(trim(p_nota), '') where id = p_pedido;
end $$;

-- Rechazar: la bodega (enviado o derivado) o el distribuidor (derivado o confirmado), siempre con motivo
create or replace function rechazar_pedido_cliente(p_pedido uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; v_quien text;
begin
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Indicá el motivo del rechazo'; end if;
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if es_interno() then
    v_quien := 'bodega';
    if p.estado not in ('enviado','derivado','confirmado') then raise exception 'No se puede rechazar un pedido %', p.estado; end if;
  elsif p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null then
    v_quien := 'distribuidor';
    if p.estado not in ('derivado','confirmado') then raise exception 'No se puede rechazar un pedido %', p.estado; end if;
  else
    raise exception 'Pedido inexistente';
  end if;
  update pedidos_cliente set estado = 'rechazado', rechazado_en = now(), rechazado_por = v_quien, motivo_rechazo = trim(p_motivo)
  where id = p_pedido;
end $$;

-- El distribuidor confirma con el precio final de cada renglón ([{item_id, precio}]; sin precio = el de referencia)
create or replace function confirmar_pedido_cliente(p_pedido uuid, p_precios jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; i jsonb;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'derivado' then raise exception 'Solo se confirma un pedido derivado (está %)', p.estado; end if;
  for i in select * from jsonb_array_elements(coalesce(p_precios, '[]')) loop
    if nullif(i->>'precio', '') is not null and (i->>'precio')::numeric < 0 then raise exception 'El precio no puede ser negativo'; end if;
    update pedido_cliente_items set precio_final = nullif(i->>'precio', '')::numeric
    where id = (i->>'item_id')::uuid and pedido_id = p_pedido;
  end loop;
  update pedido_cliente_items set precio_final = precio_referencia where pedido_id = p_pedido and precio_final is null;
  update pedidos_cliente set estado = 'confirmado', confirmado_en = now() where id = p_pedido;
end $$;

-- El distribuidor entrega: genera su venta al cliente (una sola vez). Descuenta primero de su stock
-- en firme y el resto de consignación (que queda a facturar como cualquier venta de consignación).
create or replace function entregar_pedido_cliente(p_pedido uuid, p_fecha date default current_date, p_comprobante text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; it record; v_firme int; v_items jsonb := '[]'; v_venta uuid;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'confirmado' or p.venta_id is not null then raise exception 'Solo se entrega un pedido confirmado (está %)', p.estado; end if;
  if coalesce(p_fecha, current_date) > current_date then raise exception 'La fecha de entrega no puede ser futura'; end if;
  for it in select * from pedido_cliente_items where pedido_id = p_pedido order by producto loop
    v_firme := least(it.cantidad, greatest(stock_actual(p.distribuidor_id, it.producto_id, 'firme'), 0));
    if v_firme > 0 then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', v_firme, 'modalidad', 'firme', 'precio', it.precio_final);
    end if;
    if it.cantidad > v_firme then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', it.cantidad - v_firme, 'modalidad', 'consignacion', 'precio', it.precio_final);
    end if;
  end loop;
  v_venta := registrar_venta(p.distribuidor_id, p.cliente_id, coalesce(p_fecha, current_date),
                             nullif(trim(p_comprobante), ''), 'Pedido de cliente #' || p.numero, v_items);
  update pedidos_cliente set estado = 'entregado', entregado_en = now(), venta_id = v_venta where id = p_pedido;
  return v_venta;
end $$;

-- ---------------------------------------------------------------------
-- Seguridad: solo lectura por RLS; las escrituras van por las funciones
-- ---------------------------------------------------------------------
alter table pedidos_cliente enable row level security;
alter table pedido_cliente_items enable row level security;
create policy interno_lee on pedidos_cliente for select to authenticated using (es_interno());
create policy cliente_lee on pedidos_cliente for select to authenticated using (cliente_id = mi_cliente());
-- el distribuidor solo ve los pedidos que la bodega le derivó
create policy dist_lee on pedidos_cliente for select to authenticated
  using (distribuidor_id = mi_distribuidor() and derivado_en is not null);
create policy lee on pedido_cliente_items for select to authenticated
  using (exists (select 1 from pedidos_cliente pc where pc.id = pedido_cliente_items.pedido_id));
revoke all on pedidos_cliente, pedido_cliente_items from anon;
revoke insert, update, delete on pedidos_cliente, pedido_cliente_items from authenticated;
grant select on pedidos_cliente, pedido_cliente_items to authenticated;

-- ---------------------------------------------------------------------
-- Alertas: pedidos de clientes sin revisar por la bodega y derivados sin confirmar
-- ---------------------------------------------------------------------
create or replace view v_alertas with (security_invoker = on) as
select 'deuda_vencida'::text as tipo, 'alta'::text as severidad, s.distribuidor_id, s.distribuidor,
       'Deuda vencida de ' || fmt_ars(s.vencido) as mensaje
from v_saldos s where s.vencido > 0
union all
select 'limite_excedido', 'alta', s.distribuidor_id, s.distribuidor,
       'Saldo ' || fmt_ars(s.saldo) || ' supera el límite de crédito de ' || fmt_ars(s.limite_credito)
from v_saldos s where s.limite_credito > 0 and s.saldo > s.limite_credito
union all
select 'pago_por_confirmar', 'media', s.distribuidor_id, s.distribuidor,
       'Pagos informados por confirmar: ' || fmt_ars(s.pagos_por_confirmar)
from v_saldos s where s.pagos_por_confirmar > 0
union all
select 'stock_bajo', 'media', sd.distribuidor_id, sd.distribuidor,
       sd.producto || ': ' || sd.total || ' u. (cobertura ' || sd.dias_cobertura || ' días)'
from v_stock_detalle sd where sd.dias_cobertura is not null and sd.dias_cobertura < sd.cobertura_objetivo_dias / 2
union all
select 'pedido_solicitado', 'media', pe.distribuidor_id, d.razon_social,
       'Pedido #' || pe.numero || ' solicitado el ' || to_char(pe.fecha, 'DD/MM')
from pedidos pe join distribuidores d on d.id = pe.distribuidor_id where pe.estado = 'solicitado'
union all
select 'referido_sin_gestion', 'media', r.distribuidor_id, d.razon_social,
       'Referido "' || r.nombre || '" sin avance hace ' || (current_date - r.fecha_ultimo_estado::date) || ' días'
from referidos r join distribuidores d on d.id = r.distribuidor_id
where r.estado in ('nuevo','contactado') and r.fecha_ultimo_estado < now() - interval '7 days'
union all
select 'revision_pendiente', 'baja', x.distribuidor_id, d.razon_social, x.msg
from (select distribuidor_id, 'Conteo de stock del ' || to_char(fecha,'DD/MM') || ' por aprobar' as msg from conteos where estado = 'pendiente'
      union all
      select distribuidor_id, 'Devolución del ' || to_char(fecha,'DD/MM') || ' por aprobar' from devoluciones where estado = 'pendiente') x
join distribuidores d on d.id = x.distribuidor_id
union all
select 'conteo_vencido', 'baja', d.id, d.razon_social,
       'Sin conteo físico aprobado en los últimos 30 días'
from distribuidores d
where d.activo
  and exists (select 1 from movimientos_stock m where m.distribuidor_id = d.id)
  and not exists (select 1 from conteos c where c.distribuidor_id = d.id and c.estado = 'aprobado' and c.fecha >= current_date - 30)
union all
select 'campana_por_vencer', 'baja', null::uuid, null::text,
       'La campaña "' || nombre || '" vence el ' || to_char(hasta, 'DD/MM')
from campanas where activa and hasta between current_date and current_date + 7
union all
select 'pedido_cliente_sin_revisar', 'media', pc.distribuidor_id, d.razon_social,
       'Pedido de cliente #' || pc.numero || ' de ' || c.razon_social || ' sin revisar (enviado el ' || to_char(pc.enviado_en at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') || ')'
from pedidos_cliente pc join clientes c on c.id = pc.cliente_id join distribuidores d on d.id = pc.distribuidor_id
where pc.estado = 'enviado'
union all
select 'pedido_cliente_sin_confirmar', case when pc.derivado_en < now() - interval '48 hours' then 'alta' else 'media' end,
       pc.distribuidor_id, d.razon_social,
       'Pedido de cliente #' || pc.numero || ' de ' || c.razon_social ||
       case when pc.derivado_en < now() - interval '48 hours' then ' derivado hace más de 48 h y sin confirmar' else ' derivado, por confirmar' end
from pedidos_cliente pc join clientes c on c.id = pc.cliente_id join distribuidores d on d.id = pc.distribuidor_id
where pc.estado = 'derivado';

revoke execute on function renglones_pedido_cliente(uuid, jsonb) from anon, authenticated, public;
revoke execute on function crear_pedido_cliente(jsonb, text, date), cancelar_pedido_cliente(uuid), editar_pedido_cliente(uuid, jsonb),
  derivar_pedido_cliente(uuid, text), rechazar_pedido_cliente(uuid, text), confirmar_pedido_cliente(uuid, jsonb),
  entregar_pedido_cliente(uuid, date, text) from anon, public;
grant execute on function crear_pedido_cliente(jsonb, text, date), cancelar_pedido_cliente(uuid), editar_pedido_cliente(uuid, jsonb),
  derivar_pedido_cliente(uuid, text), rechazar_pedido_cliente(uuid, text), confirmar_pedido_cliente(uuid, jsonb),
  entregar_pedido_cliente(uuid, date, text) to authenticated;
