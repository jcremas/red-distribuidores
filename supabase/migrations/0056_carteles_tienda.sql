-- 0056: carteles de la tienda. Aprobada por Javier por escrito (24/12/2026). Aditiva.
-- Arriba: campaña vigente para el cliente o texto del producto. Abajo: situación del stock de SU distribuidor.
-- El cliente nunca recibe cantidades. Un pedido con algo «Sin stock» se acepta igual (crear_pedido_cliente no cambia).

alter table productos
  add column if not exists cartel_tienda text check (char_length(cartel_tienda) between 1 and 18),
  add column if not exists stock_minimo int check (stock_minimo > 0);
comment on column productos.cartel_tienda is 'Texto del cartel de arriba en la tienda: Destacado, Nuevo… (0056)';
comment on column productos.stock_minimo is 'Mínimo general en botellas: por debajo, «Últimas cajas». Cada distribuidor puede tener el suyo (0056)';

alter table distribuidores add column if not exists muestra_stock boolean not null default false;
comment on column distribuidores.muestra_stock is 'Sus clientes ven los carteles de stock. Se prende cuando su stock está al día (0056)';

create table if not exists stock_minimos (
  distribuidor_id uuid not null references distribuidores(id) on delete cascade,
  producto_id     uuid not null references productos(id) on delete cascade,
  minimo          int not null check (minimo > 0),
  actualizado_en  timestamptz not null default now(),
  primary key (distribuidor_id, producto_id)
);
create index if not exists stock_minimos_producto_idx on stock_minimos (producto_id);
alter table stock_minimos enable row level security;
drop policy if exists interno_lee on stock_minimos;
create policy interno_lee on stock_minimos for select to authenticated using (es_interno());
drop policy if exists dist_lee on stock_minimos;
create policy dist_lee on stock_minimos for select to authenticated using (distribuidor_id = mi_distribuidor());
revoke all on stock_minimos from anon, authenticated;
grant select on stock_minimos to authenticated;

-- Mínimo de un producto: el distribuidor el suyo, los internos el de cualquiera. Nulo = vuelve al general.
create or replace function guardar_stock_minimo(p_producto uuid, p_minimo int, p_distribuidor uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_dist uuid := case when es_interno() then p_distribuidor else mi_distribuidor() end;
begin
  if v_dist is null or not (es_interno() or mi_distribuidor() is not null) then raise exception 'Sin permiso'; end if;
  if p_minimo is null then
    delete from stock_minimos where distribuidor_id = v_dist and producto_id = p_producto;
  elsif p_minimo <= 0 then
    raise exception 'El mínimo tiene que ser mayor a cero';
  else
    insert into stock_minimos (distribuidor_id, producto_id, minimo) values (v_dist, p_producto, p_minimo)
    on conflict (distribuidor_id, producto_id) do update set minimo = excluded.minimo, actualizado_en = now();
  end if;
end $$;

-- Un renglón por producto de la lista del cliente que entró. situacion: disponible | ultimas | sin_stock,
-- o nula si su distribuidor todavía no muestra stock.
create or replace function carteles_cliente()
returns table (producto_id uuid, cartel text, es_promo boolean, situacion text)
language sql stable security definer set search_path = public as $$
  with yo as (
    select d.id as dist, d.lista_precio_id as lista, d.muestra_stock,
           (now() at time zone 'America/Argentina/Buenos_Aires')::date as hoy
    from clientes c join distribuidores d on d.id = c.distribuidor_id
    where c.id = mi_cliente()
  ), vigentes as (
    select ca.* from campanas ca, yo
    where ca.audiencia = 'clientes_red' and ca.activa and yo.hoy between ca.desde and ca.hasta
      and (ca.todos_distribuidores or exists (
        select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = yo.dist))
  ), st as (
    select m.producto_id, sum(m.cantidad)::bigint as stock
    from movimientos_stock m, yo where m.distribuidor_id = yo.dist group by 1
  ), comprometido as (  -- confirmado por el distribuidor y todavía no entregado
    select i.producto_id, sum(i.cantidad)::bigint as cantidad
    from pedidos_cliente pc join pedido_cliente_items i on i.pedido_id = pc.id, yo
    where pc.distribuidor_id = yo.dist and pc.estado = 'confirmado' and pc.venta_id is null and not pc.directo
    group by 1
  )
  select p.id, coalesce(pr.texto, p.cartel_tienda), pr.texto is not null,
         case when not yo.muestra_stock then null
              when x.disponible < coalesce(p.unidades_por_caja, 1) then 'sin_stock'
              when x.disponible < coalesce(sm.minimo, p.stock_minimo) then 'ultimas'
              else 'disponible' end
  from yo
  join lista_precio_items lpi on lpi.lista_id = yo.lista
  join productos p on p.id = lpi.producto_id and p.activo
  left join stock_minimos sm on sm.distribuidor_id = yo.dist and sm.producto_id = p.id
  left join st on st.producto_id = p.id
  left join comprometido co on co.producto_id = p.id
  cross join lateral (select coalesce(st.stock, 0) - coalesce(co.cantidad, 0) as disponible) x
  cross join lateral (
    select case count(*)
             when 0 then null
             when 1 then min(case v.tipo::text
               when 'porcentaje' then replace(trim_scale(v.descuento_pct)::text, '.', ',') || ' % off'
               else v.compra_unidades || ' + ' || v.bonifica_unidades end)
             else 'En promoción' end as texto
    from vigentes v
    where v.todos_productos or exists (
      select 1 from campana_productos cp where cp.campana_id = v.id and cp.producto_id = p.id)
  ) pr
$$;

revoke all on function guardar_stock_minimo(uuid, int, uuid), carteles_cliente() from public, anon;
grant execute on function guardar_stock_minimo(uuid, int, uuid), carteles_cliente() to authenticated;
