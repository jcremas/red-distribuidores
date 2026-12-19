-- =====================================================================
-- 0024 · Listas de precios para clientes e historiales de precios y costos
--
-- 1. Listas de clientes: cada distribuidor tiene sus listas por tipo de cliente
--    ("Vinotecas", "Supermercados", "Restaurantes"…). Las arman y modifican la bodega
--    y el propio distribuidor. Cada cliente puede tener una asignada
--    (clientes.lista_cliente_id). En los pedidos de clientes, el precio de esa
--    lista es el precio propuesto (precio_referencia); el distribuidor lo puede
--    ajustar al confirmar, como hasta ahora.
-- 2. Historial completo:
--    · historial_lista_cliente_items: alta / cambio / baja de cada precio de una lista de clientes.
--    · historial_precios (listas de distribuidores): suma los sugeridos mayorista
--      y público, y registra altas y bajas (antes solo los cambios del precio al distribuidor).
--    · historial_listas_asignadas: qué lista tuvo cada distribuidor y cada cliente, y cuándo cambió.
--    · historial_costos_productos: cada cambio del costo de un producto, con el detalle de sus componentes.
--    · historial_costos_insumos suma quién lo cargó; cambios_costos_insumos guarda cada
--      corrección (aunque sea sobre la misma fecha de vigencia).
--    · precios_lista_a_fecha() y precios_lista_cliente_a_fecha(): la lista entera tal como estaba un día.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. LISTAS DE CLIENTES
-- ---------------------------------------------------------------------
create table if not exists listas_cliente (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  nombre          text not null check (btrim(nombre) <> ''),
  notas           text,
  activa          boolean not null default true,
  created_at      timestamptz not null default now()
);
create unique index if not exists listas_cliente_nombre on listas_cliente (distribuidor_id, lower(btrim(nombre)));

create table if not exists lista_cliente_items (
  lista_id        uuid not null references listas_cliente(id) on delete cascade,
  producto_id     uuid not null references productos(id),
  precio          numeric(14,2) not null check (precio >= 0),          -- por unidad, neto
  precio_publico  numeric(14,2) check (precio_publico >= 0),           -- sugerido al público (opcional)
  updated_at      timestamptz not null default now(),
  primary key (lista_id, producto_id)
);

create table if not exists historial_lista_cliente_items (
  id               uuid primary key default gen_random_uuid(),
  lista_id         uuid not null references listas_cliente(id) on delete cascade,
  producto_id      uuid not null references productos(id),
  accion           text not null check (accion in ('alta','cambio','baja')),
  precio_anterior  numeric(14,2),
  precio_nuevo     numeric(14,2),
  publico_anterior numeric(14,2),
  publico_nuevo    numeric(14,2),
  cambiado_por     uuid,
  fecha            timestamptz not null default now()
);
create index if not exists historial_lista_cliente_items_lista on historial_lista_cliente_items (lista_id, fecha);

alter table clientes add column if not exists lista_cliente_id uuid references listas_cliente(id);
create index if not exists clientes_lista_cliente on clientes (lista_cliente_id);

-- El distribuidor de la lista lo fija el usuario distribuidor (no puede crearla para otro)
drop trigger if exists t_fd_listas_cliente on listas_cliente;
create trigger t_fd_listas_cliente before insert or update on listas_cliente
  for each row execute function forzar_distribuidor();

create or replace function antes_lista_cliente() returns trigger
language plpgsql set search_path = public as $$
begin
  new.nombre := btrim(new.nombre);
  if tg_op = 'UPDATE' and new.distribuidor_id is distinct from old.distribuidor_id then
    raise exception 'Una lista de clientes no se pasa a otro distribuidor';
  end if;
  return new;
end $$;
revoke execute on function antes_lista_cliente() from public, anon, authenticated;
drop trigger if exists antes_lista_cliente on listas_cliente;
create trigger antes_lista_cliente before insert or update on listas_cliente
  for each row execute function antes_lista_cliente();

-- Historial de cada precio de una lista de clientes
create or replace function registrar_precio_lista_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into historial_lista_cliente_items (lista_id, producto_id, accion, precio_nuevo, publico_nuevo, cambiado_por)
    values (new.lista_id, new.producto_id, 'alta', new.precio, new.precio_publico, auth.uid());
  elsif tg_op = 'UPDATE' then
    if new.precio is distinct from old.precio or new.precio_publico is distinct from old.precio_publico then
      insert into historial_lista_cliente_items (lista_id, producto_id, accion, precio_anterior, precio_nuevo, publico_anterior, publico_nuevo, cambiado_por)
      values (new.lista_id, new.producto_id, 'cambio', old.precio, new.precio, old.precio_publico, new.precio_publico, auth.uid());
    end if;
  else
    -- si se borra la lista entera, el cascade ya borra su historial
    if exists (select 1 from listas_cliente where id = old.lista_id) then
      insert into historial_lista_cliente_items (lista_id, producto_id, accion, precio_anterior, publico_anterior, cambiado_por)
      values (old.lista_id, old.producto_id, 'baja', old.precio, old.precio_publico, auth.uid());
    end if;
  end if;
  return null;
end $$;
revoke execute on function registrar_precio_lista_cliente() from public, anon, authenticated;
drop trigger if exists t_historial_lista_cliente on lista_cliente_items;
create trigger t_historial_lista_cliente after insert or update or delete on lista_cliente_items
  for each row execute function registrar_precio_lista_cliente();

create or replace function antes_lista_cliente_item() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke execute on function antes_lista_cliente_item() from public, anon, authenticated;
drop trigger if exists antes_lista_cliente_item on lista_cliente_items;
create trigger antes_lista_cliente_item before update on lista_cliente_items
  for each row execute function antes_lista_cliente_item();

-- La lista de un cliente tiene que ser de su distribuidor. Si el cliente pasa a
-- otro distribuidor (0019), pierde la lista (era del anterior).
create or replace function antes_lista_de_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist uuid;
begin
  if new.lista_cliente_id is null then return new; end if;
  select distribuidor_id into v_dist from listas_cliente where id = new.lista_cliente_id;
  if v_dist is distinct from new.distribuidor_id then
    if tg_op = 'UPDATE' and new.distribuidor_id is distinct from old.distribuidor_id
       and new.lista_cliente_id is not distinct from old.lista_cliente_id then
      new.lista_cliente_id := null;
    else
      raise exception 'La lista de precios elegida es de otro distribuidor';
    end if;
  end if;
  return new;
end $$;
revoke execute on function antes_lista_de_cliente() from public, anon, authenticated;
drop trigger if exists t_lista_de_cliente on clientes;
create trigger t_lista_de_cliente before insert or update of lista_cliente_id, distribuidor_id on clientes
  for each row execute function antes_lista_de_cliente();

-- ---------------------------------------------------------------------
-- 2. QUÉ LISTA TUVO CADA UNO
-- ---------------------------------------------------------------------
create table if not exists historial_listas_asignadas (
  id              uuid primary key default gen_random_uuid(),
  entidad         text not null check (entidad in ('distribuidor','cliente')),
  distribuidor_id uuid references distribuidores(id) on delete cascade,  -- en clientes: su distribuidor en ese momento
  cliente_id      uuid references clientes(id) on delete cascade,
  lista_anterior  uuid,
  lista_nueva     uuid,
  nombre_anterior text,          -- copiados: el nombre de la lista puede cambiar después
  nombre_nuevo    text,
  cambiado_por    uuid,
  fecha           timestamptz not null default now(),
  check ((entidad = 'cliente') = (cliente_id is not null))
);
create index if not exists historial_listas_asignadas_dist on historial_listas_asignadas (distribuidor_id, fecha);
create index if not exists historial_listas_asignadas_cli on historial_listas_asignadas (cliente_id, fecha);

create or replace function registrar_lista_asignada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'distribuidores' then
    if tg_op = 'INSERT' and new.lista_precio_id is null then return null; end if;
    if tg_op = 'UPDATE' and new.lista_precio_id is not distinct from old.lista_precio_id then return null; end if;
    insert into historial_listas_asignadas (entidad, distribuidor_id, lista_anterior, lista_nueva, nombre_anterior, nombre_nuevo, cambiado_por)
    values ('distribuidor', new.id,
            case when tg_op = 'UPDATE' then old.lista_precio_id end, new.lista_precio_id,
            case when tg_op = 'UPDATE' then (select nombre from listas_precio where id = old.lista_precio_id) end,
            (select nombre from listas_precio where id = new.lista_precio_id), auth.uid());
  else
    if tg_op = 'INSERT' and new.lista_cliente_id is null then return null; end if;
    if tg_op = 'UPDATE' and new.lista_cliente_id is not distinct from old.lista_cliente_id then return null; end if;
    insert into historial_listas_asignadas (entidad, distribuidor_id, cliente_id, lista_anterior, lista_nueva, nombre_anterior, nombre_nuevo, cambiado_por)
    values ('cliente', new.distribuidor_id, new.id,
            case when tg_op = 'UPDATE' then old.lista_cliente_id end, new.lista_cliente_id,
            case when tg_op = 'UPDATE' then (select nombre from listas_cliente where id = old.lista_cliente_id) end,
            (select nombre from listas_cliente where id = new.lista_cliente_id), auth.uid());
  end if;
  return null;
end $$;
revoke execute on function registrar_lista_asignada() from public, anon, authenticated;
drop trigger if exists t_lista_asignada on distribuidores;
create trigger t_lista_asignada after insert or update of lista_precio_id on distribuidores
  for each row execute function registrar_lista_asignada();
drop trigger if exists t_lista_asignada on clientes;
create trigger t_lista_asignada after insert or update of lista_cliente_id on clientes
  for each row execute function registrar_lista_asignada();

-- Punto de partida: la lista que tiene hoy cada distribuidor
insert into historial_listas_asignadas (entidad, distribuidor_id, lista_nueva, nombre_nuevo, fecha)
select 'distribuidor', d.id, d.lista_precio_id, l.nombre, now()
from distribuidores d join listas_precio l on l.id = d.lista_precio_id
where not exists (select 1 from historial_listas_asignadas h where h.entidad = 'distribuidor' and h.distribuidor_id = d.id);

-- ---------------------------------------------------------------------
-- 3. LISTAS DE DISTRIBUIDORES: historial con los tres precios, altas y bajas
-- ---------------------------------------------------------------------
alter table historial_precios add column if not exists accion text not null default 'cambio' check (accion in ('alta','cambio','baja'));
alter table historial_precios add column if not exists mayorista_anterior numeric(14,2);
alter table historial_precios add column if not exists mayorista_nuevo numeric(14,2);
alter table historial_precios add column if not exists publico_anterior numeric(14,2);
alter table historial_precios add column if not exists publico_nuevo numeric(14,2);
create index if not exists historial_precios_lista on historial_precios (lista_id, fecha);

create or replace function registrar_cambio_precio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.precio_distribuidor is distinct from old.precio_distribuidor
     or new.precio_sugerido_mayorista is distinct from old.precio_sugerido_mayorista
     or new.precio_sugerido_publico is distinct from old.precio_sugerido_publico then
    insert into historial_precios (lista_id, producto_id, accion, precio_anterior, precio_nuevo,
                                   mayorista_anterior, mayorista_nuevo, publico_anterior, publico_nuevo, cambiado_por)
    values (new.lista_id, new.producto_id, 'cambio', old.precio_distribuidor, new.precio_distribuidor,
            old.precio_sugerido_mayorista, new.precio_sugerido_mayorista, old.precio_sugerido_publico, new.precio_sugerido_publico, auth.uid());
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function registrar_alta_baja_precio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into historial_precios (lista_id, producto_id, accion, precio_nuevo, mayorista_nuevo, publico_nuevo, cambiado_por)
    values (new.lista_id, new.producto_id, 'alta', new.precio_distribuidor, new.precio_sugerido_mayorista, new.precio_sugerido_publico, auth.uid());
  elsif exists (select 1 from listas_precio where id = old.lista_id) then
    insert into historial_precios (lista_id, producto_id, accion, precio_anterior, mayorista_anterior, publico_anterior, cambiado_por)
    values (old.lista_id, old.producto_id, 'baja', old.precio_distribuidor, old.precio_sugerido_mayorista, old.precio_sugerido_publico, auth.uid());
  end if;
  return null;
end $$;
revoke execute on function registrar_cambio_precio(), registrar_alta_baja_precio() from public, anon, authenticated;
drop trigger if exists t_historial_alta_baja_precio on lista_precio_items;
create trigger t_historial_alta_baja_precio after insert or delete on lista_precio_items
  for each row execute function registrar_alta_baja_precio();

-- ---------------------------------------------------------------------
-- 4. LISTAS A UNA FECHA (hora de Argentina; incluye los cambios de ese día)
-- Para cada producto: el último movimiento hasta ese día; si no hubo ninguno, el valor
-- "anterior" del primer movimiento posterior; si nunca se movió, el precio actual.
-- security invoker: cada uno ve solo las listas que puede ver.
-- ---------------------------------------------------------------------
create or replace function precios_lista_a_fecha(p_lista uuid, p_fecha date)
returns table (producto_id uuid, precio_distribuidor numeric, precio_sugerido_mayorista numeric, precio_sugerido_publico numeric)
language sql stable set search_path = public as $$
  with corte as (select ((p_fecha + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires') as t),
  prods as (
    select producto_id from lista_precio_items where lista_id = p_lista
    union select producto_id from historial_precios where lista_id = p_lista
  ),
  x as (
    select pr.producto_id,
      (select h from historial_precios h, corte
        where h.lista_id = p_lista and h.producto_id = pr.producto_id and h.fecha >= corte.t order by h.fecha, h.id limit 1) as despues,
      (select h from historial_precios h, corte
        where h.lista_id = p_lista and h.producto_id = pr.producto_id and h.fecha < corte.t order by h.fecha desc, h.id desc limit 1) as ultimo,
      i as actual
    from prods pr
    left join lista_precio_items i on i.lista_id = p_lista and i.producto_id = pr.producto_id
  )
  select producto_id,
    case when (ultimo).id is not null then (ultimo).precio_nuevo
         when (despues).id is not null then (despues).precio_anterior
         else (actual).precio_distribuidor end,
    case when (ultimo).id is not null then coalesce((ultimo).mayorista_nuevo, (actual).precio_sugerido_mayorista)  -- registros previos a 0024 no tienen sugeridos
         when (despues).id is not null then coalesce((despues).mayorista_anterior, (actual).precio_sugerido_mayorista)
         else (actual).precio_sugerido_mayorista end,
    case when (ultimo).id is not null then coalesce((ultimo).publico_nuevo, (actual).precio_sugerido_publico)
         when (despues).id is not null then coalesce((despues).publico_anterior, (actual).precio_sugerido_publico)
         else (actual).precio_sugerido_publico end
  from x
  where case when (ultimo).id is not null then (ultimo).accion <> 'baja'
             when (despues).id is not null then (despues).accion <> 'alta'
             else (actual).producto_id is not null end
$$;

create or replace function precios_lista_cliente_a_fecha(p_lista uuid, p_fecha date)
returns table (producto_id uuid, precio numeric, precio_publico numeric)
language sql stable set search_path = public as $$
  with corte as (select ((p_fecha + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires') as t),
  prods as (
    select producto_id from lista_cliente_items where lista_id = p_lista
    union select producto_id from historial_lista_cliente_items where lista_id = p_lista
  ),
  x as (
    select pr.producto_id,
      (select h from historial_lista_cliente_items h, corte
        where h.lista_id = p_lista and h.producto_id = pr.producto_id and h.fecha < corte.t order by h.fecha desc, h.id desc limit 1) as ultimo,
      (select h from historial_lista_cliente_items h, corte
        where h.lista_id = p_lista and h.producto_id = pr.producto_id and h.fecha >= corte.t order by h.fecha, h.id limit 1) as despues,
      i as actual
    from prods pr
    left join lista_cliente_items i on i.lista_id = p_lista and i.producto_id = pr.producto_id
  )
  select producto_id,
    case when (ultimo).id is not null then (ultimo).precio_nuevo when (despues).id is not null then (despues).precio_anterior else (actual).precio end,
    case when (ultimo).id is not null then (ultimo).publico_nuevo when (despues).id is not null then (despues).publico_anterior else (actual).precio_publico end
  from x
  where case when (ultimo).id is not null then (ultimo).accion <> 'baja'
             when (despues).id is not null then (despues).accion <> 'alta'
             else (actual).producto_id is not null end
$$;

-- ---------------------------------------------------------------------
-- 5. COSTOS: cada cambio con su detalle y quién lo hizo
-- ---------------------------------------------------------------------
create table if not exists historial_costos_productos (
  id           uuid primary key default gen_random_uuid(),
  producto_id  uuid not null references productos(id) on delete cascade,
  fecha        timestamptz not null default now(),
  costo        numeric(14,2) not null,
  componentes  jsonb not null default '[]',      -- [{concepto, importe}] como quedaron
  cambiado_por uuid,
  txid         bigint not null default txid_current(),
  unique (producto_id, txid)                     -- varios renglones en una misma operación = un solo registro
);
create index if not exists historial_costos_productos_prod on historial_costos_productos (producto_id, fecha);

create or replace function sincronizar_costo() returns trigger
language plpgsql security definer set search_path = public as $$
declare p uuid := coalesce(new.producto_id, old.producto_id); v_costo numeric;
begin
  -- si se borra el producto entero, no hay nada que registrar
  if not exists (select 1 from productos where id = p) then return null; end if;
  select coalesce(sum(importe), 0) into v_costo from costo_componentes where producto_id = p;
  insert into historial_costos (producto_id, vigente_desde, costo)
  values (p, current_date, v_costo)
  on conflict (producto_id, vigente_desde) do update set costo = excluded.costo;
  insert into historial_costos_productos (producto_id, costo, componentes, cambiado_por)
  values (p, v_costo,
          coalesce((select jsonb_agg(jsonb_build_object('concepto', concepto, 'importe', importe) order by orden, concepto)
                    from costo_componentes where producto_id = p), '[]'),
          auth.uid())
  on conflict (producto_id, txid) do update set costo = excluded.costo, componentes = excluded.componentes, fecha = now();
  return null;
end $$;
revoke execute on function sincronizar_costo() from public, anon, authenticated;

-- Punto de partida: el costo actual de cada producto con su detalle
insert into historial_costos_productos (producto_id, costo, componentes, txid)
select p.id, coalesce(sum(c.importe), 0),
       coalesce(jsonb_agg(jsonb_build_object('concepto', c.concepto, 'importe', c.importe) order by c.orden, c.concepto) filter (where c.id is not null), '[]'),
       -1
from productos p join costo_componentes c on c.producto_id = p.id
where not exists (select 1 from historial_costos_productos h where h.producto_id = p.id)
group by p.id;

alter table historial_costos_insumos add column if not exists cargado_por uuid default auth.uid();

create table if not exists cambios_costos_insumos (
  id              uuid primary key default gen_random_uuid(),
  insumo_id       uuid not null references insumos(id) on delete cascade,
  vigente_desde   date not null,
  accion          text not null check (accion in ('alta','cambio','baja')),
  costo_anterior  numeric(14,4),
  costo_nuevo     numeric(14,4),
  cambiado_por    uuid,
  fecha           timestamptz not null default now()
);
create index if not exists cambios_costos_insumos_ins on cambios_costos_insumos (insumo_id, fecha);

create or replace function registrar_cambio_costo_insumo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into cambios_costos_insumos (insumo_id, vigente_desde, accion, costo_nuevo, cambiado_por)
    values (new.insumo_id, new.vigente_desde, 'alta', new.costo, auth.uid());
  elsif tg_op = 'UPDATE' then
    if new.costo is distinct from old.costo then
      insert into cambios_costos_insumos (insumo_id, vigente_desde, accion, costo_anterior, costo_nuevo, cambiado_por)
      values (new.insumo_id, new.vigente_desde, 'cambio', old.costo, new.costo, auth.uid());
    end if;
  elsif exists (select 1 from insumos where id = old.insumo_id) then
    insert into cambios_costos_insumos (insumo_id, vigente_desde, accion, costo_anterior, cambiado_por)
    values (old.insumo_id, old.vigente_desde, 'baja', old.costo, auth.uid());
  end if;
  return null;
end $$;
revoke execute on function registrar_cambio_costo_insumo() from public, anon, authenticated;
drop trigger if exists t_cambio_costo_insumo on historial_costos_insumos;
create trigger t_cambio_costo_insumo after insert or update or delete on historial_costos_insumos
  for each row execute function registrar_cambio_costo_insumo();

-- ---------------------------------------------------------------------
-- 6. PORTAL Y PEDIDOS DE CLIENTES: el precio de la lista del cliente
-- ---------------------------------------------------------------------
-- precios_cliente suma al final el precio de la lista del cliente (null si no tiene)
drop function if exists precios_cliente();
create function precios_cliente()
returns table (producto_id uuid, sku text, nombre text, marca text, linea text, varietal text,
               formato_ml int, unidades_por_caja int,
               precio_sugerido_mayorista numeric, precio_sugerido_publico numeric, precio_lista numeric)
language sql stable security definer set search_path = public as $$
  select p.id, p.sku, p.nombre, p.marca, p.linea, p.varietal, p.formato_ml, p.unidades_por_caja,
         lpi.precio_sugerido_mayorista, coalesce(lci.precio_publico, lpi.precio_sugerido_publico), lci.precio
  from clientes c
  join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo
  left join listas_cliente lc on lc.id = c.lista_cliente_id and lc.activa
  left join lista_cliente_items lci on lci.lista_id = lc.id and lci.producto_id = p.id
  where c.id = mi_cliente()
  order by p.marca, p.nombre
$$;
revoke execute on function precios_cliente() from public, anon;
grant execute on function precios_cliente() to authenticated;

-- El precio propuesto de cada renglón: el de la lista del cliente; si no tiene, el sugerido mayorista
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
      select p.id, p.nombre, p.sku, v_cant, coalesce(lci.precio, lpi.precio_sugerido_mayorista)
      from clientes c
      join distribuidores d on d.id = c.distribuidor_id
      join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id and lpi.producto_id = v_prod
      join productos p on p.id = lpi.producto_id and p.activo
      left join listas_cliente lc on lc.id = c.lista_cliente_id and lc.activa
      left join lista_cliente_items lci on lci.lista_id = lc.id and lci.producto_id = p.id
      where c.id = p_cliente;
    if not found then raise exception 'Hay un producto que no está en el catálogo del cliente'; end if;
  end loop;
end $$;
revoke execute on function renglones_pedido_cliente(uuid, jsonb) from public, anon, authenticated;

-- Aumento general de una lista de clientes (security invoker: lo pueden hacer la bodega
-- y el distribuidor dueño de la lista; cada cambio queda en el historial)
create or replace function aumentar_lista_cliente(p_lista uuid, p_pct numeric, p_redondeo numeric default 10)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  if p_pct is null or p_pct <= -100 then raise exception 'Indicá un porcentaje válido'; end if;
  if coalesce(p_redondeo, 0) <= 0 then p_redondeo := 1; end if;
  if not exists (select 1 from listas_cliente where id = p_lista) then raise exception 'Lista inexistente'; end if;
  update lista_cliente_items set
    precio         = round(precio * (1 + p_pct/100) / p_redondeo) * p_redondeo,
    precio_publico = round(precio_publico * (1 + p_pct/100) / p_redondeo) * p_redondeo
  where lista_id = p_lista;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 7. SEGURIDAD
-- ---------------------------------------------------------------------
alter table listas_cliente                enable row level security;
alter table lista_cliente_items           enable row level security;
alter table historial_lista_cliente_items enable row level security;
alter table historial_listas_asignadas    enable row level security;
alter table historial_costos_productos    enable row level security;
alter table cambios_costos_insumos        enable row level security;

revoke all on listas_cliente, lista_cliente_items, historial_lista_cliente_items, historial_listas_asignadas,
              historial_costos_productos, cambios_costos_insumos from anon;
revoke all on listas_cliente, lista_cliente_items, historial_lista_cliente_items, historial_listas_asignadas,
              historial_costos_productos, cambios_costos_insumos from authenticated;
grant select, insert, update on listas_cliente to authenticated;                  -- no se borran: se desactivan
grant select, insert, update, delete on lista_cliente_items to authenticated;
grant select on historial_lista_cliente_items, historial_listas_asignadas,
                historial_costos_productos, cambios_costos_insumos to authenticated;  -- los escriben solo los triggers

drop policy if exists interno_todo on listas_cliente;
create policy interno_todo on listas_cliente for all to authenticated using (es_interno()) with check (es_interno());
drop policy if exists dist_todo on listas_cliente;
create policy dist_todo on listas_cliente for all to authenticated
  using (distribuidor_id = mi_distribuidor()) with check (distribuidor_id = mi_distribuidor());

drop policy if exists interno_todo on lista_cliente_items;
create policy interno_todo on lista_cliente_items for all to authenticated using (es_interno()) with check (es_interno());
drop policy if exists dist_todo on lista_cliente_items;
create policy dist_todo on lista_cliente_items for all to authenticated
  using (exists (select 1 from listas_cliente l where l.id = lista_id and l.distribuidor_id = mi_distribuidor()))
  with check (exists (select 1 from listas_cliente l where l.id = lista_id and l.distribuidor_id = mi_distribuidor()));

drop policy if exists lee on historial_lista_cliente_items;
create policy lee on historial_lista_cliente_items for select to authenticated
  using (es_interno() or exists (select 1 from listas_cliente l where l.id = lista_id and l.distribuidor_id = mi_distribuidor()));

drop policy if exists lee on historial_listas_asignadas;
create policy lee on historial_listas_asignadas for select to authenticated
  using (es_interno() or (distribuidor_id is not null and distribuidor_id = mi_distribuidor()));

drop policy if exists interno_lee on historial_costos_productos;
create policy interno_lee on historial_costos_productos for select to authenticated using (es_interno());
drop policy if exists interno_lee on cambios_costos_insumos;
create policy interno_lee on cambios_costos_insumos for select to authenticated using (es_interno());

-- El distribuidor ve el historial de SU lista (para consultar precios de una fecha)
drop policy if exists dist_lee on historial_precios;
create policy dist_lee on historial_precios for select to authenticated
  using (lista_id = (select lista_precio_id from distribuidores where id = mi_distribuidor()));

revoke execute on function precios_lista_a_fecha(uuid, date), precios_lista_cliente_a_fecha(uuid, date) from public, anon;
grant execute on function precios_lista_a_fecha(uuid, date), precios_lista_cliente_a_fecha(uuid, date) to authenticated;
revoke execute on function aumentar_lista_cliente(uuid, numeric, numeric) from public, anon;
grant execute on function aumentar_lista_cliente(uuid, numeric, numeric) to authenticated;
