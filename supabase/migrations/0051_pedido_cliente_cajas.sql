-- 0051 · El cliente del portal pide siempre por caja cerrada.
-- Aprobada por Javier por escrito (24/12/2026). Solo cambia crear_pedido_cliente:
-- no toca los pedidos existentes, la edición de los internos ni los pedidos de distribuidores.

create or replace function crear_pedido_cliente(p_items jsonb, p_observaciones text default null, p_fecha_deseada date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_id uuid; v_mal record;
begin
  if v_cli is null then raise exception 'Solo un cliente puede enviar pedidos desde el portal'; end if;
  if p_fecha_deseada is not null and p_fecha_deseada < current_date then raise exception 'La fecha deseada no puede ser anterior a hoy'; end if;
  insert into pedidos_cliente (cliente_id, distribuidor_id, observaciones, fecha_deseada)
  select c.id, c.distribuidor_id, nullif(trim(p_observaciones), ''), p_fecha_deseada from clientes c where c.id = v_cli
  returning id into v_id;
  insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
  select v_id, r.producto_id, r.producto, r.sku, r.cantidad, r.precio_referencia from renglones_pedido_cliente(v_cli, p_items) r;
  -- caja cerrada: cada renglón tiene que ser múltiplo de las botellas por caja del producto
  select i.producto, p.unidades_por_caja into v_mal
  from pedido_cliente_items i join productos p on p.id = i.producto_id
  where i.pedido_id = v_id and coalesce(p.unidades_por_caja, 1) > 1 and i.cantidad % p.unidades_por_caja <> 0
  limit 1;
  if found then
    raise exception 'Se pide por caja cerrada de % botellas (%)', v_mal.unidades_por_caja, v_mal.producto using errcode = 'P0B51';
  end if;
  return v_id;
end $$;
revoke execute on function crear_pedido_cliente(jsonb, text, date) from public, anon;
grant execute on function crear_pedido_cliente(jsonb, text, date) to authenticated;
