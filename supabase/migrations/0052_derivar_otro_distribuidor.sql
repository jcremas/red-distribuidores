-- 0052: la bodega puede derivar un pedido de cliente a un distribuidor que no es el del cliente (solo ese pedido).
-- Aprobado por Javier (24/12/2026). Aditiva: columna nueva, función con un parámetro más (con default) y una función de lectura.
--
-- * derivar_pedido_cliente(pedido, nota, distribuidor): sin distribuidor (o el mismo) funciona como siempre.
--   Con otro: tiene que ser un distribuidor (no revendedor directo) activo. El pedido pasa a ese distribuidor y el del
--   cliente queda en distribuidor_original_id. El cliente NO cambia de distribuidor (para eso está la ficha del cliente).
-- * entregar_pedido_cliente: registrar_venta exige que el cliente sea del distribuidor; para un pedido derivado a otro
--   registra la venta sin cliente y después le pone el cliente (excepción solo para estos pedidos).
-- * clientes_de_pedidos(ids): nombre y contacto del cliente de pedidos que el usuario puede ver (el distribuidor elegido
--   no lee la tabla clientes de otro distribuidor).

alter table pedidos_cliente add column if not exists distribuidor_original_id uuid references distribuidores(id);
comment on column pedidos_cliente.distribuidor_original_id is 'Distribuidor del cliente cuando la bodega derivó el pedido a otro (0052)';

drop function if exists derivar_pedido_cliente(uuid, text);
create or replace function derivar_pedido_cliente(p_pedido uuid, p_nota text default null, p_distribuidor uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; d distribuidores%rowtype;
begin
  if not es_interno() then raise exception 'Solo la bodega puede derivar un pedido de cliente'; end if;
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.estado <> 'enviado' then raise exception 'Solo se deriva un pedido enviado (está %)', p.estado; end if;
  if p_distribuidor is not null and p_distribuidor <> p.distribuidor_id then
    select * into d from distribuidores where id = p_distribuidor;
    if not found then raise exception 'Distribuidor inexistente' using errcode = 'P0B52'; end if;
    if d.tipo <> 'distribuidor' then raise exception 'Un pedido de cliente se deriva a un distribuidor, no a un revendedor directo' using errcode = 'P0B52'; end if;
    if not d.activo then raise exception 'El distribuidor % no está activo', d.razon_social using errcode = 'P0B52'; end if;
    update pedidos_cliente
       set distribuidor_original_id = coalesce(distribuidor_original_id, distribuidor_id),
           distribuidor_id = p_distribuidor
     where id = p_pedido;
  end if;
  update pedidos_cliente set estado = 'derivado', derivado_en = now(), nota_bodega = nullif(trim(p_nota), '') where id = p_pedido;
end $$;

create or replace function entregar_pedido_cliente(p_pedido uuid, p_fecha date default current_date, p_comprobante text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; it record; v_firme int; v_items jsonb := '[]'; v_venta uuid; v_otro boolean;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'confirmado' or p.venta_id is not null then raise exception 'Solo se entrega un pedido confirmado (está %)', p.estado; end if;
  if coalesce(p_fecha, current_date) > current_date then raise exception 'La fecha de entrega no puede ser futura'; end if;
  for it in select * from pedido_cliente_items where pedido_id = p_pedido order by producto loop
    v_firme := least(it.cantidad, greatest(stock_actual(p.distribuidor_id, it.producto_id, 'firme'), 0));
    if v_firme > 0 then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', v_firme, 'modalidad', 'firme', 'precio', it.precio_final);
    end if;
    if it.cantidad > v_firme then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', it.cantidad - v_firme, 'modalidad', 'consignacion', 'precio', it.precio_final);
    end if;
  end loop;
  -- pedido derivado a un distribuidor que no es el del cliente (0052)
  v_otro := not exists (select 1 from clientes c where c.id = p.cliente_id and c.distribuidor_id = p.distribuidor_id);
  v_venta := registrar_venta(p.distribuidor_id, case when v_otro then null else p.cliente_id end, coalesce(p_fecha, current_date),
                             nullif(trim(p_comprobante), ''), 'Pedido de cliente #' || p.numero, v_items);
  if v_otro then update ventas set cliente_id = p.cliente_id where id = v_venta; end if;
  update pedidos_cliente set estado = 'entregado', entregado_en = now(), venta_id = v_venta where id = p_pedido;
  return v_venta;
end $$;

create or replace function clientes_de_pedidos(p_pedidos uuid[])
returns table (pedido_id uuid, razon_social text, localidad text, direccion text, contacto text, telefono text, email text)
language sql stable security definer set search_path = public as $$
  select pc.id, c.razon_social, c.localidad, c.direccion, c.contacto, c.telefono, c.email
  from pedidos_cliente pc join clientes c on c.id = pc.cliente_id
  where pc.id = any(p_pedidos)
    and (es_interno() or (pc.distribuidor_id = mi_distribuidor() and pc.derivado_en is not null));
$$;

revoke all on function derivar_pedido_cliente(uuid, text, uuid), entregar_pedido_cliente(uuid, date, text), clientes_de_pedidos(uuid[]) from public, anon;
grant execute on function derivar_pedido_cliente(uuid, text, uuid), entregar_pedido_cliente(uuid, date, text), clientes_de_pedidos(uuid[]) to authenticated;
