-- =====================================================================
-- 0044 · Lote de botella hasta el distribuidor
--   Cierra la trazabilidad de punta a punta: uva → lote de vino → lote de
--   botella (embotellado E<AA>-NNNN) → depósito → pedido del distribuidor.
--   Cada movimiento de producto terminado en un depósito se reparte entre
--   lotes de botella (lotes_botella_movimientos), escrito solo por el trigger
--   de movimientos_deposito:
--     · entra por un embotellado (su producción) → ese lote;
--     · sale (entrega de pedido, traslado, ajuste, consumo) → primero el
--       stock sin lote (anterior al sistema o comprado hecho), después los
--       lotes más viejos (FIFO por fecha de embotellado);
--     · la anulación de un embotellado saca de su propio lote;
--     · un traslado lleva al destino los mismos lotes que salieron del origen;
--     · cualquier otro ingreso (compra de producto terminado, ajuste) queda
--       sin lote.
--   Es una asignación automática (FIFO), no una lectura del código impreso:
--   sirve para saber a qué distribuidores pudo llegar un lote ante un reclamo.
--   Al aplicar la migración se recorren los movimientos existentes en orden.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

create table if not exists lotes_botella_movimientos (
  id                     uuid primary key default gen_random_uuid(),
  movimiento_deposito_id uuid not null references movimientos_deposito(id) on delete cascade,
  deposito_id            uuid not null references depositos(id),
  producto_id            uuid not null references productos(id),
  embotellado_id         uuid references embotellados(id),
  cantidad               numeric(14,3) not null check (cantidad <> 0),
  fecha                  date not null,
  pedido_id              uuid references pedidos(id),
  created_at             timestamptz not null default now()
);
create index if not exists lbm_mov on lotes_botella_movimientos (movimiento_deposito_id);
create index if not exists lbm_dep_prod on lotes_botella_movimientos (deposito_id, producto_id);
create index if not exists lbm_emb on lotes_botella_movimientos (embotellado_id);
create index if not exists lbm_pedido on lotes_botella_movimientos (pedido_id);
alter table lotes_botella_movimientos enable row level security;
drop policy if exists interno_lee on lotes_botella_movimientos;
create policy interno_lee on lotes_botella_movimientos for select using (es_interno());
revoke all on lotes_botella_movimientos from public, anon, authenticated;
grant select on lotes_botella_movimientos to authenticated;

-- Reparte un movimiento de depósito entre lotes de botella (idempotente)
create or replace function _lote_botella_procesar(p_mov uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  mv movimientos_deposito%rowtype; v_emb uuid; v_resta numeric; r record; v_toma numeric; o record;
begin
  select * into mv from movimientos_deposito where id = p_mov;
  if not found or mv.producto_id is null or mv.cantidad = 0 then return; end if;
  if exists (select 1 from lotes_botella_movimientos where movimiento_deposito_id = p_mov) then return; end if;
  perform pg_advisory_xact_lock(hashtext('lote_botella:' || mv.deposito_id || ':' || mv.producto_id));

  if mv.produccion_id is not null then
    select id into v_emb from embotellados where produccion_id = mv.produccion_id and producto_id = mv.producto_id limit 1;
  end if;

  if mv.cantidad > 0 then
    -- traslado: los mismos lotes que salieron del origen
    if mv.traslado_id is not null then
      select * into o from movimientos_deposito
       where traslado_id = mv.traslado_id and producto_id = mv.producto_id and cantidad < 0 and id <> mv.id
       order by created_at limit 1;
      if found then
        perform _lote_botella_procesar(o.id);
        insert into lotes_botella_movimientos (movimiento_deposito_id, deposito_id, producto_id, embotellado_id, cantidad, fecha, pedido_id)
        select mv.id, mv.deposito_id, mv.producto_id, l.embotellado_id, -l.cantidad, mv.fecha, null
        from lotes_botella_movimientos l where l.movimiento_deposito_id = o.id;
        return;
      end if;
    end if;
    insert into lotes_botella_movimientos (movimiento_deposito_id, deposito_id, producto_id, embotellado_id, cantidad, fecha, pedido_id)
    values (mv.id, mv.deposito_id, mv.producto_id, v_emb, mv.cantidad, mv.fecha, mv.pedido_id);
    return;
  end if;

  -- sale: el propio embotellado si es su anulación; si no, sin lote y después FIFO
  v_resta := -mv.cantidad;
  for r in
    select l.embotellado_id, sum(l.cantidad) as saldo
    from lotes_botella_movimientos l left join embotellados e on e.id = l.embotellado_id
    where l.deposito_id = mv.deposito_id and l.producto_id = mv.producto_id
    group by l.embotellado_id
    having sum(l.cantidad) > 0
    order by (l.embotellado_id is not distinct from v_emb and v_emb is not null) desc,
             (l.embotellado_id is null) desc, min(e.fecha) nulls first, min(e.codigo)
  loop
    exit when v_resta <= 0;
    v_toma := least(v_resta, r.saldo);
    insert into lotes_botella_movimientos (movimiento_deposito_id, deposito_id, producto_id, embotellado_id, cantidad, fecha, pedido_id)
    values (mv.id, mv.deposito_id, mv.producto_id, r.embotellado_id, -v_toma, mv.fecha, mv.pedido_id);
    v_resta := v_resta - v_toma;
  end loop;
  if v_resta > 0 then
    insert into lotes_botella_movimientos (movimiento_deposito_id, deposito_id, producto_id, embotellado_id, cantidad, fecha, pedido_id)
    values (mv.id, mv.deposito_id, mv.producto_id, null, -v_resta, mv.fecha, mv.pedido_id);
  end if;
end $$;

create or replace function despues_mov_deposito_lote() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.producto_id is not null then perform _lote_botella_procesar(new.id); end if;
  return null;
end $$;
drop trigger if exists despues_mov_deposito_lote on movimientos_deposito;
create trigger despues_mov_deposito_lote after insert on movimientos_deposito
  for each row execute function despues_mov_deposito_lote();

-- registrar_embotellado() guarda produccion_id después de crear la producción: ahí se marcan sus botellas
create or replace function despues_embotellado_produccion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.produccion_id is not null and new.produccion_id is distinct from old.produccion_id then
    update lotes_botella_movimientos l set embotellado_id = new.id
      from movimientos_deposito m
     where m.id = l.movimiento_deposito_id and m.produccion_id = new.produccion_id
       and m.producto_id = new.producto_id and m.cantidad > 0 and l.embotellado_id is null;
  end if;
  return null;
end $$;
drop trigger if exists despues_embotellado_produccion on embotellados;
create trigger despues_embotellado_produccion after update of produccion_id on embotellados
  for each row execute function despues_embotellado_produccion();

-- Recorrido inicial de lo que ya existe
do $$
declare r record;
begin
  for r in select id from movimientos_deposito where producto_id is not null order by fecha, created_at, (cantidad > 0) desc, id loop
    perform _lote_botella_procesar(r.id);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Consultas
-- ---------------------------------------------------------------------
-- Stock por lote de botella en cada depósito (internos)
create or replace view v_stock_lotes_botella with (security_invoker = on) as
select l.deposito_id, d.nombre as deposito, l.producto_id, p.nombre as producto, p.sku,
       l.embotellado_id, e.codigo as lote_botella, e.lote_etiqueta, e.fecha as fecha_embotellado,
       sum(l.cantidad) as cantidad
from lotes_botella_movimientos l
join depositos d on d.id = l.deposito_id
join productos p on p.id = l.producto_id
left join embotellados e on e.id = l.embotellado_id
group by l.deposito_id, d.nombre, l.producto_id, p.nombre, p.sku, l.embotellado_id, e.codigo, e.lote_etiqueta, e.fecha
having sum(l.cantidad) <> 0;
revoke all on v_stock_lotes_botella from public, anon;
grant select on v_stock_lotes_botella to authenticated;

-- A qué pedidos / distribuidores salió cada lote de botella (internos)
create or replace function destinos_lote_botella(p_embotellados uuid[])
returns table (embotellado_id uuid, lote_botella text, pedido_id uuid, pedido_numero integer, fecha date,
               distribuidor_id uuid, distribuidor text, producto text, botellas numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  return query
  select l.embotellado_id, e.codigo, l.pedido_id, pe.numero, min(l.fecha), pe.distribuidor_id, d.razon_social, p.nombre, -sum(l.cantidad)
  from lotes_botella_movimientos l
  join embotellados e on e.id = l.embotellado_id
  join pedidos pe on pe.id = l.pedido_id
  join distribuidores d on d.id = pe.distribuidor_id
  join productos p on p.id = l.producto_id
  where l.embotellado_id = any (p_embotellados) and l.pedido_id is not null
  group by l.embotellado_id, e.codigo, l.pedido_id, pe.numero, pe.distribuidor_id, d.razon_social, p.nombre
  having sum(l.cantidad) < 0
  order by min(l.fecha), pe.numero;
end $$;

-- Recall de un lote de vino: sus lotes descendientes (cortes, divisiones…), los embotellados y adónde fueron
create or replace function recall_lote_vino(p_lote uuid)
returns table (nivel integer, lote_id uuid, lote_codigo text, embotellado_id uuid, lote_botella text, fecha_embotellado date,
               producto text, botellas integer, en_depositos numeric, distribuidores integer, botellas_entregadas numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  return query
  with recursive desc_lotes(lid, niv) as (
    select p_lote, 0
    union
    select x.hijo, d.niv + 1 from desc_lotes d
    join (select lp.lote_id as hijo, lp.padre_id as padre from lote_padres lp
          union select lv.id, lv.lote_padre_id from lotes_vino lv where lv.lote_padre_id is not null) x on x.padre = d.lid
    where d.niv < 20
  ), dl as (select lid, min(niv) as niv from desc_lotes group by lid)
  select dl.niv, lv.id, lv.codigo, e.id, e.codigo, e.fecha, e.producto_nombre, e.botellas,
         (select coalesce(sum(l.cantidad), 0) from lotes_botella_movimientos l where l.embotellado_id = e.id),
         (select count(distinct pe.distribuidor_id)::int from lotes_botella_movimientos l join pedidos pe on pe.id = l.pedido_id
           where l.embotellado_id = e.id and l.cantidad < 0),
         (select coalesce(-sum(l.cantidad), 0) from lotes_botella_movimientos l where l.embotellado_id = e.id and l.pedido_id is not null)
  from dl join lotes_vino lv on lv.id = dl.lid
  left join embotellados e on e.lote_id = lv.id and e.estado = 'embotellado'
  order by dl.niv, lv.codigo, e.fecha;
end $$;

-- Lotes de botella de un pedido (internos o el distribuidor dueño del pedido)
create or replace function lotes_botella_pedido(p_pedido uuid)
returns table (producto text, lote_botella text, lote_etiqueta text, fecha_embotellado date, botellas numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_interno() or exists (select 1 from pedidos where id = p_pedido and distribuidor_id = mi_distribuidor())) then
    raise exception 'Sin permiso';
  end if;
  return query
  select p.nombre, e.codigo, e.lote_etiqueta, e.fecha, -sum(l.cantidad)
  from lotes_botella_movimientos l
  join productos p on p.id = l.producto_id
  left join embotellados e on e.id = l.embotellado_id
  where l.pedido_id = p_pedido
  group by p.nombre, e.codigo, e.lote_etiqueta, e.fecha
  having sum(l.cantidad) < 0
  order by p.nombre, e.fecha nulls first;
end $$;

revoke execute on function _lote_botella_procesar(uuid), despues_mov_deposito_lote(), despues_embotellado_produccion() from public, anon, authenticated;
revoke execute on function destinos_lote_botella(uuid[]), recall_lote_vino(uuid), lotes_botella_pedido(uuid) from public, anon, authenticated;
grant execute on function destinos_lote_botella(uuid[]), recall_lote_vino(uuid), lotes_botella_pedido(uuid) to authenticated;
