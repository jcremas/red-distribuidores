-- 0021 · Bonificación N + M: el mínimo de compra incluye las unidades sin cargo
-- Antes, en 11 + 1 alcanzaba con pedir 11 (se pagaban 11 y se sumaba 1). Ahora la cantidad que se pide
-- incluye la bonificada: hay que pedir 12 (o múltiplos) y se pagan 11. Se mantiene el modelo:
-- pedido_items.cantidad = unidades que se pagan, bonificadas = sin cargo, entregadas = cantidad + bonificadas.

create or replace function antes_pedido_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_dist uuid; v_estado estado_pedido; v_fecha date; c record; v_total int; v_bloques int;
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
    -- mejor bonificación vigente (N + M). La cantidad pedida INCLUYE las sin cargo: en 11 + 1 hay que
    -- pedir 12 (se pagan 11). Se guarda cantidad = lo que se paga y bonificadas = lo sin cargo.
    -- En un UPDATE que no cambia la cantidad, el total es lo ya guardado (pagadas + bonificadas).
    v_total := case when tg_op = 'UPDATE' and new.cantidad = old.cantidad then old.cantidad + coalesce(old.bonificadas, 0) else new.cantidad end;
    select ca.* into c from campanas ca
    where ca.activa and ca.audiencia = 'distribuidores' and ca.tipo = 'bonificacion' and v_fecha between ca.desde and ca.hasta
      and v_total >= greatest(ca.minimo_unidades, ca.compra_unidades + ca.bonifica_unidades)
      and (ca.todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = v_dist))
      and (ca.todos_productos or exists (select 1 from campana_productos cp where cp.campana_id = ca.id and cp.producto_id = new.producto_id))
    order by (ca.bonifica_unidades::numeric / ca.compra_unidades) desc limit 1;
    if found then
      v_bloques := v_total / (c.compra_unidades + c.bonifica_unidades);
      new.bonificadas := v_bloques * c.bonifica_unidades;
      new.cantidad := v_total - new.bonificadas;
      if new.campana_id is null then new.campana_id := c.id; end if;
    end if;
  end if;
  return new;
end $$;

revoke execute on function antes_pedido_item() from public, anon, authenticated;
