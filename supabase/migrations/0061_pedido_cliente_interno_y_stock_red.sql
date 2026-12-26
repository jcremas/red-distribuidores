-- 0061 · Pedido de un cliente del portal cargado por la bodega · el cliente ya no consulta el stock de la bodega
--
-- 1) crear_pedido_cliente_interno(cliente, items, observaciones, fecha_deseada): un interno (admin o vendedor) carga
--    un pedido a nombre de un cliente de la red, por ejemplo uno que llamó por teléfono. Es el mismo pedido que
--    arma el cliente en el portal (mismas tablas, mismo recorrido enviado → derivado → confirmado → entregado) con
--    los mismos controles: precio de referencia de la lista del cliente (lo pone la base con
--    renglones_pedido_cliente), solo productos publicados (P0B57) y cajas cerradas (P0B51). El cliente lo ve en
--    «Mis pedidos» y puede cancelarlo mientras esté enviado, como si lo hubiera hecho él. creado_por = quien lo
--    cargó (default auth.uid()), así se distingue en la ficha.
-- 2) stock_red() y depositos_red(): el cliente del portal ya no las ejecuta. Ninguna pantalla del portal las usa
--    (su stock es el de su distribuidor, carteles_cliente de 0056). Internos y distribuidores, igual que antes.
--
-- Aditiva: una función nueva y un helper reescrito con una condición menos. No cambia tablas ni datos.

create or replace function _puede_ver_stock_red() returns boolean
language sql stable security definer set search_path = public as $$
  select es_interno() or mi_distribuidor() is not null
$$;

create or replace function crear_pedido_cliente_interno(p_cliente uuid, p_items jsonb, p_observaciones text default null,
                                                        p_fecha_deseada date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_mal record; c record;
begin
  if not es_interno() then raise exception 'Solo la bodega carga pedidos a nombre de un cliente'; end if;
  select cl.id, cl.activo, cl.distribuidor_id, d.activo as dist_activo, d.tipo
    into c
  from clientes cl join distribuidores d on d.id = cl.distribuidor_id
  where cl.id = p_cliente;
  if not found then raise exception 'Cliente inexistente'; end if;
  if not c.activo then raise exception 'El cliente está inactivo' using errcode = 'P0B61'; end if;
  if not c.dist_activo then raise exception 'El distribuidor del cliente está inactivo' using errcode = 'P0B61'; end if;
  if p_fecha_deseada is not null and p_fecha_deseada < current_date then raise exception 'La fecha deseada no puede ser anterior a hoy'; end if;

  insert into pedidos_cliente (cliente_id, distribuidor_id, observaciones, fecha_deseada)
  values (c.id, c.distribuidor_id, nullif(trim(p_observaciones), ''), p_fecha_deseada)
  returning id into v_id;
  insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
  select v_id, r.producto_id, r.producto, r.sku, r.cantidad, r.precio_referencia from renglones_pedido_cliente(c.id, p_items) r;
  -- borrador: no está publicado en la tienda (igual que crear_pedido_cliente)
  select i.producto into v_mal
  from pedido_cliente_items i join productos p on p.id = i.producto_id
  where i.pedido_id = v_id and not p.en_tienda
  limit 1;
  if found then
    raise exception 'Hay un producto que no está en el catálogo del cliente (%)', v_mal.producto using errcode = 'P0B57';
  end if;
  -- caja cerrada
  select i.producto, p.unidades_por_caja into v_mal
  from pedido_cliente_items i join productos p on p.id = i.producto_id
  where i.pedido_id = v_id and coalesce(p.unidades_por_caja, 1) > 1 and i.cantidad % p.unidades_por_caja <> 0
  limit 1;
  if found then
    raise exception 'Se pide por caja cerrada de % botellas (%)', v_mal.unidades_por_caja, v_mal.producto using errcode = 'P0B51';
  end if;
  return v_id;
end $$;

revoke execute on function crear_pedido_cliente_interno(uuid, jsonb, text, date) from public, anon, authenticated;
grant execute on function crear_pedido_cliente_interno(uuid, jsonb, text, date) to authenticated;
revoke execute on function _puede_ver_stock_red() from public, anon, authenticated;
