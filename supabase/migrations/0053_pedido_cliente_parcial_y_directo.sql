-- 0053: pedidos de clientes con aceptación parcial y venta directa de la bodega. Aprobado por Javier (24/12/2026).
-- Aditiva: columnas nuevas; funciones reemplazadas con los mismos parámetros más uno opcional.
--
-- 1. Aceptar una parte: al confirmar, cada renglón puede traer "cantidad" (0..lo pedido, en cajas cerradas).
--    Lo no aceptado vuelve a la bodega como un pedido nuevo "enviado" (pedido_origen_id = el original), del mismo
--    cliente y para su distribuidor, que la bodega deriva a otro, vende directo o rechaza. El renglón guarda
--    cantidad_pedida (lo que pidió el cliente). Aceptar nada = rechazar (se pide el rechazo con motivo).
-- 2. Venta directa: derivar con p_directo = true deja el pedido en manos de la bodega (directo = true): el
--    distribuidor no lo ve ni recibe avisos; lo confirman y entregan los internos. Entregar exige un depósito:
--    descuenta del depósito (movimientos_deposito tipo entrega_pedido con pedido_cliente_id) y no registra venta
--    de distribuidor ni cuenta corriente (el cobro va por fuera, por ahora).

alter table pedidos_cliente add column if not exists directo boolean not null default false;
alter table pedidos_cliente add column if not exists pedido_origen_id uuid references pedidos_cliente(id);
alter table pedidos_cliente add column if not exists deposito_entrega_id uuid references depositos(id);
alter table pedido_cliente_items add column if not exists cantidad_pedida int check (cantidad_pedida > 0);
alter table movimientos_deposito add column if not exists pedido_cliente_id uuid references pedidos_cliente(id);
create index if not exists pedidos_cliente_origen_idx on pedidos_cliente (pedido_origen_id);
create index if not exists movimientos_deposito_pedido_cliente_idx on movimientos_deposito (pedido_cliente_id);
comment on column pedidos_cliente.directo is 'Venta directa de la bodega al cliente: el distribuidor no interviene (0053)';
comment on column pedidos_cliente.pedido_origen_id is 'Resto de otro pedido que el distribuidor aceptó en parte (0053)';
comment on column pedido_cliente_items.cantidad_pedida is 'Lo que pidió el cliente cuando el distribuidor aceptó menos (0053)';

-- el distribuidor no ve las ventas directas
drop policy if exists dist_lee on pedidos_cliente;
create policy dist_lee on pedidos_cliente for select to authenticated
  using (distribuidor_id = mi_distribuidor() and derivado_en is not null and not directo);

-- ---------------------------------------------------------------------
drop function if exists derivar_pedido_cliente(uuid, text, uuid);
create or replace function derivar_pedido_cliente(p_pedido uuid, p_nota text default null, p_distribuidor uuid default null, p_directo boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; d distribuidores%rowtype;
begin
  if not es_interno() then raise exception 'Solo la bodega puede derivar un pedido de cliente'; end if;
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.estado <> 'enviado' then raise exception 'Solo se deriva un pedido enviado (está %)', p.estado; end if;
  if coalesce(p_directo, false) then
    update pedidos_cliente set directo = true where id = p_pedido;
  elsif p_distribuidor is not null and p_distribuidor <> p.distribuidor_id then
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

-- ---------------------------------------------------------------------
-- p_precios: [{item_id, precio?, cantidad?}] (sin cantidad = todo lo pedido)
create or replace function confirmar_pedido_cliente(p_pedido uuid, p_precios jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; i jsonb; it record; v_cant int; v_caja int; v_resto uuid; v_hay_resto boolean := false;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null and not p.directo)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'derivado' then raise exception 'Solo se confirma un pedido derivado (está %)', p.estado; end if;

  -- cantidades aceptadas
  for i in select * from jsonb_array_elements(coalesce(p_precios, '[]')) loop
    if nullif(i->>'precio', '') is not null and (i->>'precio')::numeric < 0 then raise exception 'El precio no puede ser negativo'; end if;
    if nullif(i->>'cantidad', '') is null then continue; end if;
    select pi.*, coalesce(pr.unidades_por_caja, 1) as caja into it
    from pedido_cliente_items pi join productos pr on pr.id = pi.producto_id
    where pi.id = (i->>'item_id')::uuid and pi.pedido_id = p_pedido;
    if not found then raise exception 'Renglón inexistente'; end if;
    v_cant := (i->>'cantidad')::int;
    if v_cant < 0 or v_cant > it.cantidad then
      raise exception 'De % se puede aceptar entre 0 y % botellas', it.producto, it.cantidad using errcode = 'P0B53';
    end if;
    v_caja := it.caja;
    if v_caja > 1 and v_cant % v_caja <> 0 then
      raise exception 'De % se acepta por caja cerrada de % botellas', it.producto, v_caja using errcode = 'P0B53';
    end if;
    if v_cant < it.cantidad then
      if v_resto is null then
        insert into pedidos_cliente (cliente_id, distribuidor_id, observaciones, fecha_deseada, pedido_origen_id, creado_por)
        select p.cliente_id, c.distribuidor_id,
               'Resto del pedido #' || p.numero || ': el distribuidor no lo tenía todo.' || coalesce(' ' || p.observaciones, ''),
               p.fecha_deseada, p.id, auth.uid()
        from clientes c where c.id = p.cliente_id
        returning id into v_resto;
      end if;
      insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
      values (v_resto, it.producto_id, it.producto, it.sku, it.cantidad - v_cant, it.precio_referencia);
      if v_cant = 0 then
        delete from pedido_cliente_items where id = it.id;
      else
        update pedido_cliente_items set cantidad_pedida = coalesce(cantidad_pedida, cantidad), cantidad = v_cant where id = it.id;
      end if;
      v_hay_resto := true;
    end if;
  end loop;
  if v_hay_resto and not exists (select 1 from pedido_cliente_items where pedido_id = p_pedido) then
    raise exception 'Si no aceptás nada, rechazá el pedido con el motivo' using errcode = 'P0B53';
  end if;

  -- precios
  for i in select * from jsonb_array_elements(coalesce(p_precios, '[]')) loop
    if i ? 'precio' then
      update pedido_cliente_items set precio_final = nullif(i->>'precio', '')::numeric
      where id = (i->>'item_id')::uuid and pedido_id = p_pedido;
    end if;
  end loop;
  update pedido_cliente_items set precio_final = precio_referencia where pedido_id = p_pedido and precio_final is null;
  update pedidos_cliente set estado = 'confirmado', confirmado_en = now() where id = p_pedido;
end $$;

-- ---------------------------------------------------------------------
drop function if exists entregar_pedido_cliente(uuid, date, text);
create or replace function entregar_pedido_cliente(p_pedido uuid, p_fecha date default current_date, p_comprobante text default null, p_deposito uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; it record; v_firme int; v_items jsonb := '[]'; v_venta uuid; v_otro boolean;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null and not p.directo)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'confirmado' or p.venta_id is not null then raise exception 'Solo se entrega un pedido confirmado (está %)', p.estado; end if;
  if coalesce(p_fecha, current_date) > current_date then raise exception 'La fecha de entrega no puede ser futura'; end if;

  if p.directo then
    -- venta directa de la bodega: sale del depósito, sin venta de distribuidor ni cuenta corriente
    if p_deposito is null then raise exception 'Elegí el depósito desde el que se entrega' using errcode = 'P0B53'; end if;
    if not exists (select 1 from depositos where id = p_deposito and activo) then raise exception 'Depósito inexistente o inactivo' using errcode = 'P0B53'; end if;
    insert into movimientos_deposito (deposito_id, fecha, producto_id, cantidad, tipo, pedido_cliente_id, comprobante, nota, created_by)
    select p_deposito, coalesce(p_fecha, current_date), producto_id, -sum(cantidad), 'entrega_pedido', p_pedido,
           nullif(trim(p_comprobante), ''), 'Venta directa · pedido de cliente #' || p.numero, auth.uid()
    from pedido_cliente_items where pedido_id = p_pedido group by producto_id;
    perform verificar_stock_deposito(p_deposito);
    update pedidos_cliente set estado = 'entregado', entregado_en = now(), deposito_entrega_id = p_deposito where id = p_pedido;
    return null;
  end if;

  for it in select * from pedido_cliente_items where pedido_id = p_pedido order by producto loop
    v_firme := least(it.cantidad, greatest(stock_actual(p.distribuidor_id, it.producto_id, 'firme'), 0));
    if v_firme > 0 then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', v_firme, 'modalidad', 'firme', 'precio', it.precio_final);
    end if;
    if it.cantidad > v_firme then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', it.cantidad - v_firme, 'modalidad', 'consignacion', 'precio', it.precio_final);
    end if;
  end loop;
  v_otro := not exists (select 1 from clientes c where c.id = p.cliente_id and c.distribuidor_id = p.distribuidor_id);
  v_venta := registrar_venta(p.distribuidor_id, case when v_otro then null else p.cliente_id end, coalesce(p_fecha, current_date),
                             nullif(trim(p_comprobante), ''), 'Pedido de cliente #' || p.numero, v_items);
  if v_otro then update ventas set cliente_id = p.cliente_id where id = v_venta; end if;
  update pedidos_cliente set estado = 'entregado', entregado_en = now(), venta_id = v_venta where id = p_pedido;
  return v_venta;
end $$;

-- ---------------------------------------------------------------------
create or replace function rechazar_pedido_cliente(p_pedido uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; v_quien text;
begin
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Indicá el motivo del rechazo'; end if;
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if es_interno() then
    v_quien := 'bodega';
    if p.estado not in ('enviado','derivado','confirmado') then raise exception 'No se puede rechazar un pedido %', p.estado; end if;
  elsif p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null and not p.directo then
    v_quien := 'distribuidor';
    if p.estado not in ('derivado','confirmado') then raise exception 'No se puede rechazar un pedido %', p.estado; end if;
  else
    raise exception 'Pedido inexistente';
  end if;
  update pedidos_cliente set estado = 'rechazado', rechazado_en = now(), rechazado_por = v_quien, motivo_rechazo = trim(p_motivo)
  where id = p_pedido;
end $$;

create or replace function clientes_de_pedidos(p_pedidos uuid[])
returns table (pedido_id uuid, razon_social text, localidad text, direccion text, contacto text, telefono text, email text)
language sql stable security definer set search_path = public as $$
  select pc.id, c.razon_social, c.localidad, c.direccion, c.contacto, c.telefono, c.email
  from pedidos_cliente pc join clientes c on c.id = pc.cliente_id
  where pc.id = any(p_pedidos)
    and (es_interno() or (pc.distribuidor_id = mi_distribuidor() and pc.derivado_en is not null and not pc.directo));
$$;

-- ---------------------------------------------------------------------
-- Avisos: en la venta directa no se avisa al distribuidor y el que vende es Descomunal
create or replace function aviso_pedido_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cli text; v_dist text; v_n text := '#' || new.numero; v_det text; v_ruta_int text := '/pedidos-clientes/' || new.id;
        v_ruta_cli text := '/cliente/pedidos/' || new.id;
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  select razon_social into v_cli from clientes where id = new.cliente_id;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  if new.directo then v_dist := 'Descomunal'; end if;
  v_det := coalesce(detalle_pedido_cliente_html(new.id), '');

  if tg_op = 'INSERT' then
    perform encolar_aviso('pedido_cliente_nuevo', new.id, destinatarios_internos(new.distribuidor_id),
      'Nuevo pedido de cliente ' || v_n || ' · ' || v_cli, 'Nuevo pedido ' || v_n || ' de ' || v_cli,
      '<p>' || html_esc(v_cli) || ' (cliente de ' || html_esc(v_dist) || ') envió este pedido:</p>' || v_det
      || coalesce('<p><b>Observaciones:</b> ' || html_esc(new.observaciones) || '</p>', '')
      || coalesce('<p><b>Para el:</b> ' || to_char(new.fecha_deseada, 'DD/MM/YYYY') || '</p>', '')
      || '<p>Revisalo y derivalo al distribuidor.</p>', v_ruta_int, 'Revisar el pedido');
    return null;
  end if;

  case new.estado
  when 'derivado' then
    if not new.directo then
      perform encolar_aviso('pedido_cliente_derivado', new.id, destinatarios_distribuidor(new.distribuidor_id),
        'Pedido de cliente ' || v_n || ' para confirmar · ' || v_cli, 'Te derivamos el pedido ' || v_n || ' de ' || v_cli,
        '<p>La bodega te derivó este pedido de tu cliente ' || html_esc(v_cli) || ':</p>' || v_det
        || coalesce('<p><b>Nota de la bodega:</b> ' || html_esc(new.nota_bodega) || '</p>', '')
        || coalesce('<p><b>Observaciones del cliente:</b> ' || html_esc(new.observaciones) || '</p>', '')
        || '<p>Confirmalo con el precio final (o rechazalo con el motivo) dentro de las 48 horas.</p>', v_ruta_int, 'Confirmar el pedido');
    end if;
    perform encolar_aviso('pedido_cliente_derivado', new.id, destinatarios_cliente(new.cliente_id),
      'Tu pedido ' || v_n || ' está en manos de ' || v_dist, 'Tu pedido ' || v_n || ' ya está asignado',
      '<p>Revisamos tu pedido y ' || case when new.directo then 'te lo vendemos directo desde la bodega: te lo vamos a confirmar con el precio final.'
        else 'se lo pasamos a ' || html_esc(v_dist) || ', que te lo va a confirmar con el precio final.' end || '</p>' || v_det
      || coalesce('<p><b>Nota:</b> ' || html_esc(new.nota_bodega) || '</p>', ''), v_ruta_cli, 'Ver mi pedido');
  when 'confirmado' then
    perform encolar_aviso('pedido_cliente_confirmado', new.id, destinatarios_cliente(new.cliente_id),
      'Tu pedido ' || v_n || ' fue confirmado', 'Tu pedido ' || v_n || ' fue confirmado',
      '<p>' || html_esc(v_dist) || ' confirmó tu pedido:</p>' || coalesce(detalle_pedido_cliente_html(new.id, true), '')
      || case when exists (select 1 from pedidos_cliente r where r.pedido_origen_id = new.id)
           then '<p>Una parte no se pudo tomar: la bodega la revisa en un pedido aparte y te avisa.</p>' else '' end,
      v_ruta_cli, 'Ver mi pedido');
  when 'entregado' then
    perform encolar_aviso('pedido_cliente_entregado', new.id, destinatarios_cliente(new.cliente_id),
      'Tu pedido ' || v_n || ' fue entregado', 'Tu pedido ' || v_n || ' fue entregado',
      '<p>' || html_esc(v_dist) || ' registró la entrega de tu pedido. ¡Gracias por elegir Descomunal!</p>', v_ruta_cli, 'Ver mi pedido');
  when 'rechazado' then
    perform encolar_aviso('pedido_cliente_rechazado', new.id, destinatarios_cliente(new.cliente_id),
      'Tu pedido ' || v_n || ' no pudo tomarse', 'Tu pedido ' || v_n || ' no pudo tomarse',
      '<p><b>Motivo:</b> ' || html_esc(new.motivo_rechazo) || '</p><p>Si querés, podés armar un pedido nuevo.</p>', v_ruta_cli, 'Ver mi pedido');
    if new.rechazado_por = 'distribuidor' then
      perform encolar_aviso('pedido_cliente_rechazado', new.id, destinatarios_internos(new.distribuidor_id),
        'Pedido de cliente ' || v_n || ' rechazado por ' || v_dist, v_dist || ' rechazó el pedido ' || v_n,
        '<p>' || html_esc(v_dist) || ' rechazó el pedido de ' || html_esc(v_cli) || '.</p><p><b>Motivo:</b> '
        || html_esc(new.motivo_rechazo) || '</p>', v_ruta_int, 'Ver el pedido');
    end if;
  when 'cancelado' then
    perform encolar_aviso('pedido_cliente_cancelado', new.id, destinatarios_internos(new.distribuidor_id),
      'Pedido de cliente ' || v_n || ' cancelado · ' || v_cli, v_cli || ' canceló el pedido ' || v_n,
      '<p>El cliente canceló el pedido antes de que lo derivaran. No hay que hacer nada.</p>', v_ruta_int, 'Ver el pedido');
  else null;
  end case;
  return null;
end $$;

create or replace function recordar_pedidos_cliente() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select pc.id, pc.numero, pc.distribuidor_id, c.razon_social as cliente, d.razon_social as dist
    from pedidos_cliente pc join clientes c on c.id = pc.cliente_id join distribuidores d on d.id = pc.distribuidor_id
    where pc.estado = 'derivado' and not pc.directo and pc.derivado_en < now() - interval '48 hours'
      and not exists (select 1 from avisos a where a.tipo = 'pedido_cliente_recordatorio' and a.referencia_id = pc.id)
  loop
    n := n + encolar_aviso('pedido_cliente_recordatorio', r.id,
      destinatarios_distribuidor(r.distribuidor_id) || destinatarios_internos(r.distribuidor_id),
      'Recordatorio: pedido de cliente #' || r.numero || ' sin confirmar · ' || r.cliente,
      'El pedido #' || r.numero || ' de ' || r.cliente || ' sigue sin confirmar',
      '<p>Pasaron más de 48 horas desde que se derivó a ' || html_esc(r.dist) || ' y todavía no está confirmado.</p>'
      || coalesce(detalle_pedido_cliente_html(r.id), '') || '<p>El cliente está esperando la respuesta.</p>',
      '/pedidos-clientes/' || r.id, 'Ver el pedido');
  end loop;
  return n;
end $$;

revoke all on function derivar_pedido_cliente(uuid, text, uuid, boolean), confirmar_pedido_cliente(uuid, jsonb),
  entregar_pedido_cliente(uuid, date, text, uuid), rechazar_pedido_cliente(uuid, text), clientes_de_pedidos(uuid[]) from public, anon;
grant execute on function derivar_pedido_cliente(uuid, text, uuid, boolean), confirmar_pedido_cliente(uuid, jsonb),
  entregar_pedido_cliente(uuid, date, text, uuid), rechazar_pedido_cliente(uuid, text), clientes_de_pedidos(uuid[]) to authenticated;
revoke all on function aviso_pedido_cliente(), recordar_pedidos_cliente() from public, anon, authenticated;
