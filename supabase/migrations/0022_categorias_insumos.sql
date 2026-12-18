-- =====================================================================
-- 0022 · Categorías de insumos editables
-- Hasta ahora la categoría era un enum fijo (categoria_insumo). Pasa a una tabla que los
-- internos amplían y renombran. Aditiva: insumos.categoria (enum) queda y se mantiene en
-- sincronía con insumos.categoria_id (una categoría nueva guarda 'otro' en el enum), así la
-- versión anterior de la app sigue funcionando.
-- =====================================================================

create table if not exists categorias_insumo (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (btrim(nombre) <> ''),
  clave      categoria_insumo unique,          -- solo las que vienen del enum original
  orden      int not null default 100,
  activa     boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists categorias_insumo_nombre on categorias_insumo (lower(btrim(nombre)));

insert into categorias_insumo (nombre, clave, orden) values
  ('Vino', 'vino', 10), ('Botella', 'botella', 20), ('Etiqueta', 'etiqueta', 30),
  ('Contraetiqueta', 'contraetiqueta', 40), ('Tapón', 'tapon', 50), ('Tapa', 'tapa', 60),
  ('Cápsula', 'capsula', 70), ('Caja', 'caja', 80), ('Otro', 'otro', 990)
on conflict (clave) do nothing;

alter table insumos add column if not exists categoria_id uuid references categorias_insumo(id);
update insumos i set categoria_id = c.id from categorias_insumo c where c.clave = i.categoria and i.categoria_id is null;
create index if not exists insumos_categoria_id on insumos (categoria_id);

-- Mantiene enum y categoria_id de acuerdo, venga el cambio de la app nueva o de la anterior
create or replace function antes_categoria_insumo() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.categoria_id is not null
     and (tg_op = 'INSERT' or new.categoria_id is distinct from old.categoria_id) then
    -- la app nueva eligió la categoría: el enum la refleja (o 'otro' si es nueva)
    select coalesce(c.clave, 'otro') into new.categoria from categorias_insumo c where c.id = new.categoria_id;
  elsif new.categoria_id is null
     or (tg_op = 'UPDATE' and new.categoria is distinct from old.categoria) then
    -- la app anterior cambió el enum: se busca su categoría
    select c.id into new.categoria_id from categorias_insumo c where c.clave = new.categoria;
  end if;
  return new;
end $$;
revoke execute on function antes_categoria_insumo() from public, anon, authenticated;

drop trigger if exists antes_categoria_insumo on insumos;
create trigger antes_categoria_insumo before insert or update of categoria, categoria_id on insumos
  for each row execute function antes_categoria_insumo();

alter table categorias_insumo enable row level security;
revoke all on categorias_insumo from anon;
revoke delete, truncate, references, trigger on categorias_insumo from authenticated;
grant select, insert, update on categorias_insumo to authenticated;
drop policy if exists interno_lee on categorias_insumo;
create policy interno_lee on categorias_insumo for select to authenticated using (es_interno());
drop policy if exists interno_crea on categorias_insumo;
create policy interno_crea on categorias_insumo for insert to authenticated with check (es_interno() and clave is null);
drop policy if exists interno_edita on categorias_insumo;
create policy interno_edita on categorias_insumo for update to authenticated using (es_interno()) with check (es_interno());

-- La clave del enum no se cambia (la usa la sincronía)
create or replace function antes_editar_categoria_insumo() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.clave is distinct from old.clave then
    raise exception 'No se puede cambiar la clave de una categoría';
  end if;
  new.nombre := btrim(new.nombre);
  return new;
end $$;
revoke execute on function antes_editar_categoria_insumo() from public, anon, authenticated;
drop trigger if exists antes_editar_categoria_insumo on categorias_insumo;
create trigger antes_editar_categoria_insumo before update on categorias_insumo
  for each row execute function antes_editar_categoria_insumo();

-- Las vistas suman categoria_id al final (el resto de las columnas no cambia)
create or replace view v_stock_depositos with (security_invoker = on) as
select m.deposito_id, d.nombre as deposito, d.tipo as tipo_deposito, d.proveedor_id,
       case when m.producto_id is not null then 'producto' else 'insumo' end as clase,
       m.producto_id, m.insumo_id,
       coalesce(p.sku, i.codigo) as codigo, coalesce(p.nombre, i.nombre) as nombre,
       coalesce(p.marca, i.marca) as marca, i.categoria, coalesce(i.unidad, 'u') as unidad,
       sum(m.cantidad) as cantidad, max(m.fecha) as ultimo_movimiento,
       i.categoria_id
from movimientos_deposito m
join depositos d on d.id = m.deposito_id
left join productos p on p.id = m.producto_id
left join insumos i on i.id = m.insumo_id
group by m.deposito_id, d.nombre, d.tipo, d.proveedor_id, m.producto_id, m.insumo_id,
         p.sku, i.codigo, p.nombre, i.nombre, p.marca, i.marca, i.categoria, i.unidad, i.categoria_id
having sum(m.cantidad) <> 0;

create or replace view v_stock_insumos with (security_invoker = on) as
select i.id as insumo_id, i.codigo, i.nombre, i.categoria, i.unidad, i.marca, i.stock_minimo, i.activo,
       coalesce(sum(m.cantidad), 0) as stock,
       coalesce(sum(m.cantidad), 0) < i.stock_minimo as bajo_minimo,
       costo_insumo_a_fecha(i.id, current_date) as costo,
       round(coalesce(sum(m.cantidad), 0) * costo_insumo_a_fecha(i.id, current_date), 2) as valor,
       i.categoria_id
from insumos i
left join movimientos_deposito m on m.insumo_id = i.id
group by i.id;

create or replace view v_costo_recetas with (security_invoker = on) as
select r.producto_id, p.sku, p.nombre as producto, p.marca,
       r.insumo_id, i.codigo, i.nombre as insumo, i.categoria, i.unidad, r.cantidad,
       costo_insumo_a_fecha(r.insumo_id, current_date) as costo_unitario,
       round(r.cantidad * costo_insumo_a_fecha(r.insumo_id, current_date), 2) as subtotal,
       i.categoria_id
from recetas r
join productos p on p.id = r.producto_id
join insumos i on i.id = r.insumo_id;
