-- =====================================================================
-- 0012 · Portal de clientes, etapa 2: rol cliente
-- Un cliente de la red (vinoteca, restaurante que le compra a un distribuidor)
-- entra al portal con rol 'cliente' y ve SOLO:
--   · su distribuidor (nombre y contacto),
--   · el catálogo con precio sugerido mayorista y al público de la lista de su distribuidor,
--   · las promociones para clientes de la red (informativas),
--   · sus compras (lo que le vendió su distribuidor).
-- No tiene permiso sobre ninguna tabla: todo se lee por funciones security definer
-- que devuelven columnas puntuales (nunca el precio de compra del distribuidor ni costos).
-- Aditiva y compatible con la versión anterior de la app.
--
-- En producción: aplicar primero el `alter type` solo (un valor nuevo de enum
-- no puede usarse en la misma transacción) y después el resto.
-- =====================================================================

alter type rol_usuario add value if not exists 'cliente';

-- ---------------------------------------------------------------------
-- Perfil del cliente
-- ---------------------------------------------------------------------
alter table perfiles add column if not exists cliente_id uuid references clientes(id);
alter table perfiles add constraint cliente_requiere_cliente check (rol <> 'cliente' or cliente_id is not null);
create index if not exists perfiles_cliente_idx on perfiles (cliente_id);

-- Cliente del usuario logueado (null si no es cliente, está inactivo o su cliente fue dado de baja)
create or replace function mi_cliente() returns uuid
language sql stable security definer set search_path = public as $$
  select p.cliente_id
  from perfiles p join clientes c on c.id = p.cliente_id
  where p.id = auth.uid() and p.rol = 'cliente' and p.activo and c.activo
$$;

-- ---------------------------------------------------------------------
-- Campañas: audiencia
-- 'distribuidores' = como hasta ahora (se aplican solas en los pedidos de distribuidores y directos).
-- 'clientes_red'   = promoción para los clientes de la red: informativa, el descuento lo da el
--                    distribuidor al venderle. NO se aplica en los pedidos a la bodega.
-- ---------------------------------------------------------------------
do $$ begin
  create type audiencia_campana as enum ('distribuidores','clientes_red');
exception when duplicate_object then null; end $$;
alter table campanas add column if not exists audiencia audiencia_campana not null default 'distribuidores';

-- Las campañas para clientes de la red no se aplican en los pedidos a la bodega
create or replace function antes_pedido_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_dist uuid; v_estado estado_pedido; v_fecha date; c record;
begin
  if tg_op = 'DELETE' then
    select estado into v_estado from pedidos where id = old.pedido_id;
    if v_estado not in ('borrador','solicitado','confirmado') then
      raise exception 'No se pueden quitar ítems de un pedido %', v_estado;
    end if;
    return old;
  end if;

  select distribuidor_id, estado, fecha into v_dist, v_estado, v_fecha from pedidos where id = new.pedido_id;
  if v_estado not in ('borrador','solicitado','confirmado') then
    raise exception 'No se pueden modificar ítems de un pedido %', v_estado;
  end if;

  -- precio: de la lista del distribuidor (un distribuidor nunca puede fijarlo)
  if new.precio_lista is null or not puede_operar() then
    new.precio_lista := precio_distribuidor(v_dist, new.producto_id);
  end if;
  if new.precio_lista is null then
    raise exception 'El producto no tiene precio en la lista asignada al distribuidor';
  end if;

  -- campañas: se aplican automáticamente si no se indicó descuento manual
  if not puede_operar() or (coalesce(new.descuento_pct,0) = 0 and coalesce(new.bonificadas,0) = 0 and new.campana_id is null) then
    new.descuento_pct := 0; new.bonificadas := 0; new.campana_id := null;
    -- mejor descuento porcentual vigente
    select ca.* into c from campanas ca
    where ca.activa and ca.audiencia = 'distribuidores' and ca.tipo = 'porcentaje' and v_fecha between ca.desde and ca.hasta
      and new.cantidad >= ca.minimo_unidades
      and (ca.todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = v_dist))
      and (ca.todos_productos or exists (select 1 from campana_productos cp where cp.campana_id = ca.id and cp.producto_id = new.producto_id))
    order by ca.descuento_pct desc limit 1;
    if found then new.descuento_pct := c.descuento_pct; new.campana_id := c.id; end if;
    -- mejor bonificación vigente (compra N lleva M)
    select ca.* into c from campanas ca
    where ca.activa and ca.audiencia = 'distribuidores' and ca.tipo = 'bonificacion' and v_fecha between ca.desde and ca.hasta
      and new.cantidad >= greatest(ca.minimo_unidades, ca.compra_unidades)
      and (ca.todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = v_dist))
      and (ca.todos_productos or exists (select 1 from campana_productos cp where cp.campana_id = ca.id and cp.producto_id = new.producto_id))
    order by (ca.bonifica_unidades::numeric / ca.compra_unidades) desc limit 1;
    if found then
      new.bonificadas := (new.cantidad / c.compra_unidades) * c.bonifica_unidades;
      if new.campana_id is null then new.campana_id := c.id; end if;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Lo que ve el cliente (solo funciones; ninguna tabla le da acceso)
-- ---------------------------------------------------------------------
-- Su ficha y la de su distribuidor (solo datos de contacto)
create or replace function portal_cliente()
returns table (cliente_id uuid, razon_social text, nombre_fantasia text, localidad text,
               distribuidor text, distribuidor_contacto text, distribuidor_telefono text, distribuidor_email text)
language sql stable security definer set search_path = public as $$
  select c.id, c.razon_social, c.nombre_fantasia, c.localidad,
         coalesce(d.nombre_fantasia, d.razon_social), d.contacto, d.telefono, d.email
  from clientes c join distribuidores d on d.id = c.distribuidor_id
  where c.id = mi_cliente()
$$;

-- Catálogo: precio sugerido mayorista y al público de la lista de su distribuidor.
-- NUNCA devuelve precio_distribuidor (el precio de compra del distribuidor).
create or replace function precios_cliente()
returns table (producto_id uuid, sku text, nombre text, marca text, linea text, varietal text,
               formato_ml int, unidades_por_caja int,
               precio_sugerido_mayorista numeric, precio_sugerido_publico numeric)
language sql stable security definer set search_path = public as $$
  select p.id, p.sku, p.nombre, p.marca, p.linea, p.varietal, p.formato_ml, p.unidades_por_caja,
         lpi.precio_sugerido_mayorista, lpi.precio_sugerido_publico
  from clientes c
  join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo
  where c.id = mi_cliente()
  order by p.marca, p.nombre
$$;

-- Promociones para clientes de la red vigentes (o próximas) que alcanzan a su distribuidor
create or replace function promos_cliente()
returns table (campana_id uuid, nombre text, descripcion text, tipo tipo_campana, descuento_pct numeric,
               compra_unidades int, bonifica_unidades int, minimo_unidades int, desde date, hasta date, productos text)
language sql stable security definer set search_path = public as $$
  select ca.id, ca.nombre, ca.descripcion, ca.tipo, ca.descuento_pct, ca.compra_unidades, ca.bonifica_unidades,
         ca.minimo_unidades, ca.desde, ca.hasta,
         case when ca.todos_productos then null
              else (select string_agg(p.nombre, ', ' order by p.nombre) from campana_productos cp join productos p on p.id = cp.producto_id where cp.campana_id = ca.id) end
  from campanas ca, clientes c
  where c.id = mi_cliente()
    and ca.audiencia = 'clientes_red' and ca.activa and ca.hasta >= current_date
    and (ca.todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = c.distribuidor_id))
  order by ca.desde, ca.hasta
$$;

-- Sus compras: lo que le vendió su distribuidor (ventas no anuladas), un renglón por producto
create or replace function compras_cliente(p_desde date default null, p_hasta date default null)
returns table (venta_id uuid, fecha date, comprobante text, producto_id uuid, sku text, producto text,
               cantidad int, precio_venta numeric)
language sql stable security definer set search_path = public as $$
  select v.id, v.fecha, v.comprobante, p.id, p.sku, p.nombre, vi.cantidad, vi.precio_venta
  from ventas v
  join venta_items vi on vi.venta_id = v.id
  join productos p on p.id = vi.producto_id
  where v.cliente_id = mi_cliente() and not v.anulada
    and (p_desde is null or v.fecha >= p_desde)
    and (p_hasta is null or v.fecha <= p_hasta)
  order by v.fecha desc, v.created_at desc, p.nombre
$$;

-- ---------------------------------------------------------------------
-- Solicitudes de acceso: el distribuidor pide acceso al portal para un cliente suyo;
-- el administrador la aprueba (crea el usuario) o la rechaza.
-- ---------------------------------------------------------------------
create table if not exists solicitudes_acceso (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid not null references clientes(id),
  distribuidor_id uuid not null references distribuidores(id),
  nombre          text not null,
  email           text not null,
  estado          text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  motivo          text,
  solicitado_por  uuid default auth.uid(),
  resuelto_por    uuid,
  resuelto_en     timestamptz,
  perfil_id       uuid references perfiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create unique index if not exists solicitudes_acceso_pendiente on solicitudes_acceso (cliente_id) where estado = 'pendiente';
create index if not exists solicitudes_acceso_dist_idx on solicitudes_acceso (distribuidor_id);

-- El distribuidor se completa desde el cliente (así solo puede pedir para clientes suyos: lo valida la política)
create or replace function antes_solicitud_acceso() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select distribuidor_id into new.distribuidor_id from clientes where id = new.cliente_id;
    new.solicitado_por := auth.uid();
    new.email := lower(trim(new.email));
    if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'El email no es válido'; end if;
  end if;
  if new.estado <> 'pendiente' and (tg_op = 'INSERT' or old.estado = 'pendiente') then
    new.resuelto_por := auth.uid();
    new.resuelto_en := now();
  end if;
  if new.estado = 'rechazada' and nullif(trim(coalesce(new.motivo, '')), '') is null then
    raise exception 'Indicá el motivo del rechazo';
  end if;
  return new;
end $$;
drop trigger if exists t_antes_solicitud_acceso on solicitudes_acceso;
create trigger t_antes_solicitud_acceso before insert or update on solicitudes_acceso
  for each row execute function antes_solicitud_acceso();

alter table solicitudes_acceso enable row level security;
create policy interno_todo on solicitudes_acceso for all to authenticated using (es_interno()) with check (es_interno());
create policy dist_lee  on solicitudes_acceso for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on solicitudes_acceso for insert to authenticated
  with check (distribuidor_id = mi_distribuidor() and estado = 'pendiente');

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function antes_pedido_item(), antes_solicitud_acceso() from anon, authenticated, public;
revoke execute on function mi_cliente(), portal_cliente(), precios_cliente(), promos_cliente(), compras_cliente(date, date)
  from anon, public;
grant execute on function mi_cliente(), portal_cliente(), precios_cliente(), promos_cliente(), compras_cliente(date, date)
  to authenticated;
grant select, insert, update on solicitudes_acceso to authenticated;
revoke all on solicitudes_acceso from anon;
