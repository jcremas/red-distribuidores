-- =====================================================================
-- 0026 · Modelos de listas para clientes
--   La bodega define modelos ("Vinotecas = sugerido mayorista +5%, redondeo $10").
--   El distribuidor (o la bodega) crea una lista desde un modelo, o se lo vuelve a
--   aplicar a una lista existente cuando cambia la lista de la bodega.
--   aplicar_modelo_lista() es security invoker: escribe con los permisos de quien llama
--   y cada cambio queda en historial_lista_cliente_items (trigger de 0024).
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

create table if not exists modelos_lista_cliente (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (btrim(nombre) <> ''),
  descripcion text,
  base        text not null default 'mayorista' check (base in ('mayorista','publico')),
  pct         numeric(6,2) not null default 0 check (pct > -100),
  redondeo    numeric(10,2) not null default 10 check (redondeo > 0),
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists modelos_lista_cliente_nombre on modelos_lista_cliente (lower(btrim(nombre)));

alter table listas_cliente add column if not exists modelo_id uuid references modelos_lista_cliente(id);

create or replace function antes_modelo_lista() returns trigger
language plpgsql set search_path = public as $$
begin
  new.nombre := btrim(new.nombre);
  return new;
end $$;
drop trigger if exists t_antes_modelo_lista on modelos_lista_cliente;
create trigger t_antes_modelo_lista before insert or update on modelos_lista_cliente
  for each row execute function antes_modelo_lista();

alter table modelos_lista_cliente enable row level security;
-- internos: todo; distribuidores: leen los activos (para crear sus listas). Clientes: nada.
create policy lee on modelos_lista_cliente for select to authenticated
  using (es_interno() or (activo and mi_distribuidor() is not null));
create policy interno_alta on modelos_lista_cliente for insert to authenticated with check (es_interno());
create policy interno_edita on modelos_lista_cliente for update to authenticated using (es_interno()) with check (es_interno());
revoke all on modelos_lista_cliente from anon, authenticated;
grant select, insert, update on modelos_lista_cliente to authenticated;

-- ---------------------------------------------------------------------
-- Aplica un modelo a una lista: precio = base de la lista de la bodega del
-- distribuidor × (1 + pct/100), redondeado; público = sugerido público.
-- Pisa los precios de los productos de la base; no toca los demás.
-- ---------------------------------------------------------------------
create or replace function aplicar_modelo_lista(p_lista uuid, p_modelo uuid)
returns int language plpgsql security invoker set search_path = public as $$
declare v_lc listas_cliente%rowtype; m modelos_lista_cliente%rowtype; v_base uuid; n int;
begin
  select * into v_lc from listas_cliente where id = p_lista;
  if not found then raise exception 'La lista no existe'; end if;
  select * into m from modelos_lista_cliente where id = p_modelo and activo;
  if not found then raise exception 'El modelo no existe o está inactivo'; end if;
  select lista_precio_id into v_base from distribuidores where id = v_lc.distribuidor_id;
  if v_base is null then raise exception 'El distribuidor no tiene una lista de la bodega asignada'; end if;

  insert into lista_cliente_items (lista_id, producto_id, precio, precio_publico)
  select p_lista, i.producto_id,
         round(b.base * (1 + m.pct / 100) / m.redondeo) * m.redondeo,
         i.precio_sugerido_publico
  from lista_precio_items i
  join productos p on p.id = i.producto_id and p.activo
  cross join lateral (select case m.base when 'publico' then i.precio_sugerido_publico else i.precio_sugerido_mayorista end as base) b
  where i.lista_id = v_base and b.base is not null
  on conflict (lista_id, producto_id) do update
    set precio = excluded.precio, precio_publico = excluded.precio_publico
    where lista_cliente_items.precio is distinct from excluded.precio
       or lista_cliente_items.precio_publico is distinct from excluded.precio_publico;
  get diagnostics n = row_count;

  update listas_cliente set modelo_id = p_modelo where id = p_lista and modelo_id is distinct from p_modelo;
  return n;
end $$;

revoke execute on function antes_modelo_lista(), aplicar_modelo_lista(uuid, uuid) from public, anon, authenticated;
grant execute on function aplicar_modelo_lista(uuid, uuid) to authenticated;
