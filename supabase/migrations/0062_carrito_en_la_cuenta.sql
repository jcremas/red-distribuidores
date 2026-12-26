-- 0062 · Carrito guardado en la cuenta (aprobada por Javier con las opciones recomendadas).
-- El carrito de la tienda deja de vivir solo en el dispositivo: se guarda por cliente del portal o por distribuidor,
-- y lo comparten los usuarios de ese mismo comercio. Guarda solo producto y botellas: el precio se calcula al mostrar
-- y al confirmar, como siempre. Los internos que piden para un distribuidor siguen con el carrito en su dispositivo.
-- La bodega ve los carritos sin confirmar (v_carritos_sin_confirmar); no se borra nada solo: un carrito sin tocar
-- por 90 días deja de figurar ahí. Sin avisos por email. Todo es nuevo: no cambia ninguna función existente.

create table carritos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id),
  distribuidor_id uuid references distribuidores(id),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id) default auth.uid(),
  constraint carrito_un_dueno check (num_nonnulls(cliente_id, distribuidor_id) = 1)
);
create unique index carritos_cliente_uq on carritos (cliente_id) where cliente_id is not null;
create unique index carritos_distribuidor_uq on carritos (distribuidor_id) where distribuidor_id is not null;
create index carritos_actualizado_por_fk on carritos (actualizado_por);
create index carritos_actualizado_en_idx on carritos (actualizado_en);

create table carrito_renglones (
  carrito_id uuid not null references carritos(id) on delete cascade,
  producto_id uuid not null references productos(id),
  unidades integer not null check (unidades > 0 and unidades <= 100000),
  primary key (carrito_id, producto_id)
);
create index carrito_renglones_producto_id_fk on carrito_renglones (producto_id);

alter table carritos enable row level security;
alter table carrito_renglones enable row level security;
-- Solo los internos leen directo (para los carritos sin confirmar). Cliente y distribuidor usan las funciones.
create policy interno_lee on carritos for select to authenticated using ((select es_interno()));
create policy interno_lee on carrito_renglones for select to authenticated using ((select es_interno()));
revoke all on carritos, carrito_renglones from anon, authenticated;
grant select on carritos, carrito_renglones to authenticated;

-- El carrito propio: el del cliente del portal o el del distribuidor (revendedor directo incluido).
create or replace function mi_carrito()
returns table (producto_id uuid, unidades integer, actualizado_en timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_dist uuid := mi_distribuidor();
begin
  if v_cli is null and v_dist is null then raise exception 'Sin permiso'; end if;
  return query
    select r.producto_id, r.unidades, c.actualizado_en
    from carritos c join carrito_renglones r on r.carrito_id = c.id
    where (v_cli is not null and c.cliente_id = v_cli) or (v_cli is null and c.distribuidor_id = v_dist)
    order by r.producto_id;
end $$;

-- Reemplaza el carrito entero: [{producto_id, unidades}]; [] lo vacía. Mismos controles que el pedido:
-- el producto tiene que estar publicado en la lista que corresponde (P0B62), sin borradores, y en cajas cerradas (P0B51).
create or replace function guardar_carrito(p_renglones jsonb)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_dist uuid := mi_distribuidor(); v_lista uuid; v_carrito uuid;
        i jsonb; v_prod uuid; v_cant int; v_caja int; v_nombre text; v_vistos uuid[] := '{}'; v_ahora timestamptz := now();
begin
  if v_cli is null and v_dist is null then raise exception 'Sin permiso'; end if;
  if jsonb_typeof(coalesce(p_renglones, '[]')) <> 'array' then raise exception 'El carrito tiene que ser una lista'; end if;
  if jsonb_array_length(coalesce(p_renglones, '[]')) > 300 then raise exception 'El carrito tiene demasiados productos'; end if;

  if v_cli is not null then
    select d.lista_precio_id into v_lista from clientes c join distribuidores d on d.id = c.distribuidor_id where c.id = v_cli;
  else
    select d.lista_precio_id into v_lista from distribuidores d where d.id = v_dist and d.activo;
  end if;

  -- un carrito por dueño; se bloquea para que dos dispositivos no se pisen a mitad de camino
  if v_cli is not null then
    insert into carritos (cliente_id) values (v_cli) on conflict (cliente_id) where cliente_id is not null do nothing;
    select id into v_carrito from carritos where cliente_id = v_cli for update;
  else
    insert into carritos (distribuidor_id) values (v_dist) on conflict (distribuidor_id) where distribuidor_id is not null do nothing;
    select id into v_carrito from carritos where distribuidor_id = v_dist for update;
  end if;

  delete from carrito_renglones where carrito_id = v_carrito;
  for i in select * from jsonb_array_elements(coalesce(p_renglones, '[]')) loop
    v_prod := (i->>'producto_id')::uuid;
    v_cant := (i->>'unidades')::int;
    if v_prod is null or v_cant is null or v_cant <= 0 then raise exception 'Cada renglón lleva producto y botellas mayores que cero'; end if;
    if v_prod = any(v_vistos) then raise exception 'Hay un producto repetido en el carrito'; end if;
    v_vistos := v_vistos || v_prod;
    select p.unidades_por_caja, p.nombre into v_caja, v_nombre
    from lista_precio_items lpi join productos p on p.id = lpi.producto_id and p.activo and p.en_tienda
    where lpi.lista_id = v_lista and lpi.producto_id = v_prod;
    if not found then raise exception 'Hay un producto que no está en tu lista' using errcode = 'P0B62'; end if;
    if coalesce(v_caja, 1) > 1 and v_cant % v_caja <> 0 then
      raise exception 'Se pide por caja cerrada de % botellas (%)', v_caja, v_nombre using errcode = 'P0B51';
    end if;
    insert into carrito_renglones (carrito_id, producto_id, unidades) values (v_carrito, v_prod, v_cant);
  end loop;
  update carritos set actualizado_en = v_ahora, actualizado_por = auth.uid() where id = v_carrito;
  return v_ahora;
end $$;

create or replace function vaciar_carrito()
returns void language sql security definer set search_path = public as $$
  select guardar_carrito('[]'::jsonb);
$$;

-- Carritos con algo adentro, tocados en los últimos 90 días (solo internos, por RLS de las tablas).
-- Total de referencia: al cliente, su precio de lista (o el sugerido mayorista); al distribuidor, su precio.
create or replace view v_carritos_sin_confirmar with (security_invoker = on) as
select c.id as carrito_id,
       case when c.cliente_id is not null then 'cliente' else 'distribuidor' end as tipo,
       c.cliente_id, cl.razon_social as cliente,
       coalesce(c.distribuidor_id, cl.distribuidor_id) as distribuidor_id, d.razon_social as distribuidor,
       count(r.producto_id)::int as productos, sum(r.unidades)::int as botellas,
       sum(r.unidades * case when c.cliente_id is not null then coalesce(lci.precio, lpi.precio_sugerido_mayorista)
                             else lpi.precio_distribuidor end) as total_referencia,
       c.actualizado_en, c.actualizado_por
from carritos c
join carrito_renglones r on r.carrito_id = c.id
left join clientes cl on cl.id = c.cliente_id
join distribuidores d on d.id = coalesce(c.distribuidor_id, cl.distribuidor_id)
left join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id and lpi.producto_id = r.producto_id
left join listas_cliente lc on lc.id = cl.lista_cliente_id and lc.activa
left join lista_cliente_items lci on lci.lista_id = lc.id and lci.producto_id = r.producto_id
where c.actualizado_en > now() - interval '90 days'
group by c.id, cl.razon_social, cl.distribuidor_id, d.razon_social;
revoke all on v_carritos_sin_confirmar from anon, authenticated;
grant select on v_carritos_sin_confirmar to authenticated;

revoke execute on function mi_carrito(), guardar_carrito(jsonb), vaciar_carrito() from public, anon, authenticated;
grant execute on function mi_carrito(), guardar_carrito(jsonb), vaciar_carrito() to authenticated;
