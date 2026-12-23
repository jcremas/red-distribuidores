-- =====================================================================
-- 0041 · Stock de la bodega visible para la red y pedidos con / sin stock
--   Los internos marcan qué depósitos ve la red (depositos.visible_red).
--   Distribuidores, revendedores directos y clientes del portal ven el
--   disponible de esos depósitos: stock − lo reservado por pedidos abiertos.
--   Un pedido reserva desde que se hace (solicitado, borrador o confirmado)
--   hasta que se entrega o se anula. Un pedido sin stock reserva recién
--   cuando la bodega lo acepta con fecha.
--   enviar_pedido() parte cada renglón: lo que hay va a un pedido "con
--   stock" (envío o retiro con fecha probable) y lo que falta a un pedido
--   "sin stock" vinculado, con la fecha en que lo necesita. La bodega
--   responde (acepta, propone otra fecha o rechaza) y el distribuidor
--   acepta o desiste de la fecha propuesta.
-- Aditiva: crear_pedido() sigue igual y la versión anterior de la app funciona.
-- =====================================================================

alter table depositos add column if not exists visible_red boolean not null default false;

alter table pedidos
  add column if not exists entrega text not null default 'envio',
  add column if not exists fecha_retiro date,
  add column if not exists sin_stock boolean not null default false,
  add column if not exists fecha_necesidad date,
  add column if not exists estado_stock text,
  add column if not exists fecha_propuesta date,
  add column if not exists fecha_comprometida date,
  add column if not exists respuesta_nota text,
  add column if not exists respuesta_cliente text,
  add column if not exists respondido_por uuid,
  add column if not exists respondido_en timestamptz,
  add column if not exists pedido_origen_id uuid references pedidos(id);

alter table pedidos drop constraint if exists pedidos_entrega_chk;
alter table pedidos add constraint pedidos_entrega_chk check (entrega in ('envio', 'retira'));
alter table pedidos drop constraint if exists pedidos_estado_stock_chk;
alter table pedidos add constraint pedidos_estado_stock_chk check (
  (not sin_stock and estado_stock is null)
  or (sin_stock and fecha_necesidad is not null
      and estado_stock in ('pendiente', 'propuesta', 'aceptado', 'rechazado', 'desistido')
      and (estado_stock <> 'propuesta' or fecha_propuesta is not null)
      and (estado_stock <> 'aceptado' or fecha_comprometida is not null)));

create index if not exists pedidos_deposito_abiertos on pedidos (deposito_id)
  where estado in ('solicitado', 'borrador', 'confirmado');

-- ---------------------------------------------------------------------
-- Reglas: el estado del pedido sin stock solo cambia con las funciones de respuesta
-- (el nombre ordena después de t_antes_pedido, que completa distribuidor y estado)
-- ---------------------------------------------------------------------
create or replace function antes_pedido_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_resp boolean := coalesce(current_setting('app.respondiendo_stock', true), '') = 'si';
begin
  if tg_op = 'INSERT' then
    new.respuesta_nota := null; new.respuesta_cliente := null;
    new.respondido_por := null; new.respondido_en := null;
    new.fecha_propuesta := null; new.fecha_comprometida := null;
    if new.sin_stock then
      new.estado_stock := 'pendiente';
      if new.fecha_necesidad is null then
        raise exception 'Para pedir sin stock indicá la fecha en que lo necesitás.' using errcode = 'P0B41';
      end if;
      if new.fecha_necesidad < current_date then
        raise exception 'La fecha de necesidad no puede ser anterior a hoy.';
      end if;
      if new.estado not in ('solicitado', 'borrador') then new.estado := 'solicitado'; end if;
    else
      new.estado_stock := null; new.fecha_necesidad := null;
    end if;
    if new.entrega = 'retira' and not new.sin_stock then
      if new.fecha_retiro is null then raise exception 'Indicá la fecha probable de retiro.'; end if;
      if new.fecha_retiro < current_date and not puede_operar() then
        raise exception 'La fecha de retiro no puede ser anterior a hoy.';
      end if;
    end if;
    if new.entrega = 'envio' then new.fecha_retiro := null; end if;
    return new;
  end if;

  -- UPDATE
  if new.sin_stock is distinct from old.sin_stock or new.fecha_necesidad is distinct from old.fecha_necesidad
     or new.pedido_origen_id is distinct from old.pedido_origen_id then
    raise exception 'El tipo de pedido (con o sin stock) y la fecha de necesidad no se cambian.';
  end if;
  if not v_resp and (new.estado_stock is distinct from old.estado_stock
       or new.fecha_propuesta is distinct from old.fecha_propuesta
       or new.fecha_comprometida is distinct from old.fecha_comprometida
       or new.respuesta_nota is distinct from old.respuesta_nota
       or new.respuesta_cliente is distinct from old.respuesta_cliente
       or new.respondido_por is distinct from old.respondido_por
       or new.respondido_en is distinct from old.respondido_en) then
    raise exception 'La respuesta a un pedido sin stock se carga con "Responder".';
  end if;
  if new.sin_stock and new.estado in ('confirmado', 'entregado') and new.estado <> old.estado
     and new.estado_stock <> 'aceptado' then
    raise exception 'El pedido #% es sin stock: primero aceptalo con una fecha (o que el distribuidor acepte la propuesta).', new.numero;
  end if;
  if new.entrega = 'retira' and not new.sin_stock and new.fecha_retiro is null then
    raise exception 'Indicá la fecha probable de retiro.';
  end if;
  return new;
end $$;
drop trigger if exists t_antes_pedido_stock on pedidos;
create trigger t_antes_pedido_stock before insert or update on pedidos
  for each row execute function antes_pedido_stock();

-- ---------------------------------------------------------------------
-- Lectura para la red
-- ---------------------------------------------------------------------
create or replace function _puede_ver_stock_red() returns boolean
language sql stable security definer set search_path = public as $$
  select es_interno() or mi_distribuidor() is not null or mi_cliente() is not null
$$;

-- Depósitos que ve la red (nombre y dirección, para retirar)
create or replace function depositos_red() returns table (id uuid, nombre text, direccion text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not _puede_ver_stock_red() then raise exception 'Sin permiso'; end if;
  return query select d.id, d.nombre, d.direccion from depositos d
    where d.activo and d.visible_red order by d.nombre;
end $$;

-- Lo reservado por pedidos abiertos, por depósito y producto
create or replace function _reservado_red() returns table (deposito_id uuid, producto_id uuid, reservado bigint)
language sql stable security definer set search_path = public as $$
  select pe.deposito_id, i.producto_id, sum(i.cantidad + coalesce(i.bonificadas, 0))::bigint
  from pedidos pe join pedido_items i on i.pedido_id = pe.id
  where pe.deposito_id is not null
    and pe.estado in ('solicitado', 'borrador', 'confirmado')
    and (not pe.sin_stock or pe.estado_stock = 'aceptado')
  group by 1, 2
$$;

-- Stock disponible por depósito visible y producto activo. A la red le muestra solo el disponible;
-- los internos ven además stock y reservado (y pueden pedir un depósito no visible con p_dep).
create or replace function stock_red(p_dep uuid default null)
returns table (deposito_id uuid, deposito text, producto_id uuid, sku text, nombre text, marca text,
               unidades_por_caja int, stock bigint, reservado bigint, disponible bigint)
language plpgsql stable security definer set search_path = public as $$
declare v_int boolean := es_interno();
begin
  if not _puede_ver_stock_red() then raise exception 'Sin permiso'; end if;
  return query
  with st as (
    select m.deposito_id, m.producto_id, sum(m.cantidad)::bigint as stock
    from movimientos_deposito m where m.producto_id is not null group by 1, 2
  )
  select d.id, d.nombre, p.id, p.sku, p.nombre, p.marca::text, p.unidades_por_caja,
         case when v_int then coalesce(st.stock, 0) end,
         case when v_int then coalesce(r.reservado, 0) end,
         greatest(coalesce(st.stock, 0) - coalesce(r.reservado, 0), 0)
  from depositos d
  cross join productos p
  left join st on st.deposito_id = d.id and st.producto_id = p.id
  left join _reservado_red() r on r.deposito_id = d.id and r.producto_id = p.id
  where d.activo and p.activo
    and (d.visible_red or (v_int and d.id = p_dep))
    and (p_dep is null or d.id = p_dep)
    and (coalesce(st.stock, 0) <> 0 or coalesce(r.reservado, 0) <> 0)
  order by d.nombre, p.marca, p.nombre;
end $$;

-- ---------------------------------------------------------------------
-- Enviar un pedido: parte lo que hay y lo que falta en dos pedidos vinculados
--   p: distribuidor_id (internos), modalidad (internos), fecha, observaciones,
--      deposito_id, entrega envio|retira, fecha_retiro, fecha_necesidad,
--      items [{producto_id, cantidad, precio (internos)}]
--   Devuelve {con_stock, sin_stock, con_numero, sin_numero}
-- ---------------------------------------------------------------------
create or replace function enviar_pedido(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_int boolean := es_interno();
  v_dist uuid;
  v_dep uuid := nullif(p->>'deposito_id', '')::uuid;
  v_mod modalidad_stock := coalesce(nullif(p->>'modalidad', ''), 'firme')::modalidad_stock;
  v_fecha date := coalesce(nullif(p->>'fecha', '')::date, current_date);
  v_entrega text := coalesce(nullif(p->>'entrega', ''), 'envio');
  v_retiro date := nullif(p->>'fecha_retiro', '')::date;
  v_nec date := nullif(p->>'fecha_necesidad', '')::date;
  v_obs text := nullif(trim(p->>'observaciones'), '');
  v_con uuid; v_sin uuid; v_con_n int; v_sin_n int;
  v_hay_con boolean; v_hay_sin boolean; v_lineas jsonb;
begin
  if v_int then
    v_dist := nullif(p->>'distribuidor_id', '')::uuid;
    if v_dist is null then raise exception 'Elegí el distribuidor.'; end if;
  else
    v_dist := mi_distribuidor();
    if v_dist is null then raise exception 'Sin permiso para hacer pedidos a la bodega.'; end if;
    v_mod := 'firme';
  end if;
  if not exists (select 1 from distribuidores where id = v_dist and activo) then
    raise exception 'Distribuidor inexistente o inactivo.';
  end if;
  if v_entrega not in ('envio', 'retira') then raise exception 'Entrega inválida.'; end if;

  -- renglones agrupados por producto
  select coalesce(jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'cantidad', x.cantidad, 'precio', x.precio)), '[]')
    into v_lineas
  from (select (i->>'producto_id')::uuid as producto_id, sum((i->>'cantidad')::int) as cantidad,
               case when v_int then max(nullif(i->>'precio', '')::numeric) end as precio
        from jsonb_array_elements(coalesce(p->'items', '[]')) i
        where nullif(i->>'producto_id', '') is not null
        group by 1) x;
  if jsonb_array_length(v_lineas) = 0 then raise exception 'Agregá al menos un producto'; end if;
  if exists (select 1 from jsonb_to_recordset(v_lineas) l(producto_id uuid, cantidad int) where l.cantidad is null or l.cantidad <= 0) then
    raise exception 'Las cantidades tienen que ser mayores a cero.';
  end if;
  if exists (select 1 from jsonb_to_recordset(v_lineas) l(producto_id uuid)
             left join productos pr on pr.id = l.producto_id where pr.id is null or not pr.activo) then
    raise exception 'Hay un producto inexistente o inactivo.';
  end if;

  if v_dep is not null then
    -- bloquea el depósito: dos pedidos simultáneos no reservan lo mismo
    perform 1 from depositos where id = v_dep and activo and (visible_red or v_int) for update;
    if not found then raise exception 'Ese depósito no está disponible para pedidos.'; end if;
  end if;
  -- sin depósito: como siempre, todo "con stock" sin control ni reserva
  select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'precio', l.precio,
                   'con', least(l.cantidad, d.disp), 'sin', l.cantidad - least(l.cantidad, d.disp)))
    into v_lineas
  from jsonb_to_recordset(v_lineas) l(producto_id uuid, cantidad int, precio numeric)
  cross join lateral (
    select case when v_dep is null then l.cantidad::bigint else greatest(
             (select coalesce(sum(m.cantidad), 0) from movimientos_deposito m
               where m.deposito_id = v_dep and m.producto_id = l.producto_id)
             - coalesce((select r.reservado from _reservado_red() r
                          where r.deposito_id = v_dep and r.producto_id = l.producto_id), 0), 0)::bigint end as disp) d;

  select bool_or(l.con > 0), bool_or(l.sin > 0) into v_hay_con, v_hay_sin
  from jsonb_to_recordset(v_lineas) l(con int, sin int);
  if v_hay_sin and v_nec is null then
    raise exception 'No hay stock suficiente de algunos productos: indicá la fecha en que los necesitás.' using errcode = 'P0B41';
  end if;
  if v_hay_con and v_entrega = 'retira' and v_retiro is null then
    raise exception 'Indicá la fecha probable de retiro.';
  end if;

  if v_hay_con then
    insert into pedidos (distribuidor_id, modalidad, fecha, observaciones, estado, vendedor_id, deposito_id, entrega, fecha_retiro)
    values (v_dist, v_mod, v_fecha, v_obs,
            case when v_int then 'confirmado' else 'solicitado' end::estado_pedido,
            case when v_int then auth.uid() end, v_dep, v_entrega, case when v_entrega = 'retira' then v_retiro end)
    returning id, numero into v_con, v_con_n;
    insert into pedido_items (pedido_id, producto_id, cantidad, precio_lista)
    select v_con, l.producto_id, l.con, l.precio from jsonb_to_recordset(v_lineas) l(producto_id uuid, con int, precio numeric) where l.con > 0;
  end if;
  if v_hay_sin then
    insert into pedidos (distribuidor_id, modalidad, fecha, observaciones, estado, vendedor_id, deposito_id, entrega,
                         sin_stock, fecha_necesidad, pedido_origen_id)
    values (v_dist, v_mod, v_fecha, v_obs, 'solicitado', case when v_int then auth.uid() end, v_dep, v_entrega,
            true, v_nec, v_con)
    returning id, numero into v_sin, v_sin_n;
    insert into pedido_items (pedido_id, producto_id, cantidad, precio_lista)
    select v_sin, l.producto_id, l.sin, l.precio from jsonb_to_recordset(v_lineas) l(producto_id uuid, sin int, precio numeric) where l.sin > 0;
  end if;
  return jsonb_build_object('con_stock', v_con, 'sin_stock', v_sin, 'con_numero', v_con_n, 'sin_numero', v_sin_n);
end $$;

-- ---------------------------------------------------------------------
-- Respuesta de la bodega a un pedido sin stock: acepta (con la fecha de necesidad),
-- propone otra fecha o rechaza (con motivo)
-- ---------------------------------------------------------------------
create or replace function responder_pedido_sin_stock(p_pedido uuid, p_respuesta text, p_fecha date, p_nota text)
returns void language plpgsql security definer set search_path = public as $$
declare r pedidos%rowtype; v_nota text := nullif(trim(p_nota), '');
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into r from pedidos where id = p_pedido for update;
  if not found or not r.sin_stock then raise exception 'No es un pedido sin stock.'; end if;
  if r.estado_stock not in ('pendiente', 'propuesta') or r.estado not in ('solicitado', 'borrador', 'confirmado') then
    raise exception 'El pedido #% ya tiene respuesta (%).', r.numero, r.estado_stock;
  end if;
  perform set_config('app.respondiendo_stock', 'si', true);
  if p_respuesta = 'acepta' then
    update pedidos set estado_stock = 'aceptado', fecha_comprometida = r.fecha_necesidad, estado = 'confirmado',
           vendedor_id = coalesce(vendedor_id, auth.uid()), respuesta_nota = v_nota,
           respondido_por = auth.uid(), respondido_en = now()
     where id = p_pedido;
  elsif p_respuesta = 'propone' then
    if p_fecha is null then raise exception 'Indicá la fecha que proponés.'; end if;
    if p_fecha < current_date then raise exception 'La fecha propuesta no puede ser anterior a hoy.'; end if;
    update pedidos set estado_stock = 'propuesta', fecha_propuesta = p_fecha, respuesta_nota = v_nota,
           respondido_por = auth.uid(), respondido_en = now()
     where id = p_pedido;
  elsif p_respuesta = 'rechaza' then
    if v_nota is null then raise exception 'Para rechazar indicá el motivo.'; end if;
    update pedidos set estado_stock = 'rechazado', estado = 'anulado', respuesta_nota = v_nota,
           respondido_por = auth.uid(), respondido_en = now()
     where id = p_pedido;
  else
    raise exception 'Respuesta inválida.';
  end if;
  perform set_config('app.respondiendo_stock', '', true);
end $$;

-- El distribuidor acepta la fecha propuesta o desiste del pedido sin stock
-- (también puede desistir mientras está pendiente). Un interno puede cargarlo por él.
create or replace function responder_propuesta_stock(p_pedido uuid, p_acepta boolean, p_nota text)
returns void language plpgsql security definer set search_path = public as $$
declare r pedidos%rowtype; v_nota text := nullif(trim(p_nota), '');
begin
  select * into r from pedidos where id = p_pedido for update;
  if not found or not (es_interno() or r.distribuidor_id = mi_distribuidor()) then raise exception 'Sin permiso'; end if;
  if not r.sin_stock then raise exception 'No es un pedido sin stock.'; end if;
  if r.estado not in ('solicitado', 'borrador', 'confirmado') then raise exception 'El pedido #% ya está cerrado.', r.numero; end if;
  perform set_config('app.respondiendo_stock', 'si', true);
  if coalesce(p_acepta, false) then
    if r.estado_stock <> 'propuesta' then raise exception 'No hay una fecha propuesta para aceptar.'; end if;
    update pedidos set estado_stock = 'aceptado', fecha_comprometida = r.fecha_propuesta, estado = 'confirmado',
           respuesta_cliente = v_nota
     where id = p_pedido;
  else
    if r.estado_stock not in ('pendiente', 'propuesta') then raise exception 'El pedido #% ya tiene respuesta.', r.numero; end if;
    update pedidos set estado_stock = 'desistido', estado = 'anulado', respuesta_cliente = v_nota where id = p_pedido;
  end if;
  perform set_config('app.respondiendo_stock', '', true);
end $$;

-- ---------------------------------------------------------------------
-- Avisos por email
-- ---------------------------------------------------------------------
create or replace function aviso_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist text; v_n text := '#' || new.numero; v_extra text := '';
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  -- las respuestas de un pedido sin stock las avisa aviso_pedido_stock()
  if tg_op = 'UPDATE' and new.sin_stock and new.estado_stock is distinct from old.estado_stock then return null; end if;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  if new.entrega = 'retira' and new.fecha_retiro is not null then
    v_extra := '<p>Lo retira el ' || to_char(new.fecha_retiro, 'DD/MM/YYYY') || '.</p>';
  end if;
  if new.estado = 'solicitado' and new.sin_stock then
    perform encolar_aviso('pedido_sin_stock', new.id, destinatarios_internos(new.distribuidor_id),
      'Pedido sin stock ' || v_n || ' de ' || v_dist, v_dist || ' pidió sin stock (pedido ' || v_n || ')',
      '<p>Lo necesita el <b>' || to_char(new.fecha_necesidad, 'DD/MM/YYYY') || '</b>.</p>'
      || coalesce('<p><b>Observaciones:</b> ' || html_esc(new.observaciones) || '</p>', '')
      || '<p>Respondé si podés tenerlo para esa fecha, proponé otra o rechazalo.</p>', '/pedidos/' || new.id, 'Responder');
  elsif new.estado = 'solicitado' then
    perform encolar_aviso('pedido_solicitado', new.id, destinatarios_internos(new.distribuidor_id),
      'Pedido ' || v_n || ' de ' || v_dist, v_dist || ' hizo el pedido ' || v_n,
      '<p>Modalidad: ' || new.modalidad::text || '.</p>' || v_extra
      || coalesce('<p><b>Observaciones:</b> ' || html_esc(new.observaciones) || '</p>', '')
      || '<p>Revisalo y confirmalo.</p>', '/pedidos/' || new.id, 'Ver el pedido');
  elsif new.estado in ('confirmado','entregado') and tg_op = 'UPDATE' then
    perform encolar_aviso('pedido_' || new.estado::text, new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Tu pedido ' || v_n || ' fue ' || new.estado::text, 'Tu pedido ' || v_n || ' fue ' || new.estado::text,
      case when new.estado = 'confirmado' then '<p>La bodega confirmó tu pedido' || coalesce(' para entregar el ' || to_char(new.fecha_entrega, 'DD/MM/YYYY'), '') || '.</p>' || v_extra
           else '<p>La bodega registró la entrega de tu pedido; ya está sumado a tu stock.</p>' end,
      '/pedidos/' || new.id, 'Ver el pedido');
  end if;
  return null;
end $$;

create or replace function aviso_pedido_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist text; v_n text := '#' || new.numero;
begin
  if not new.sin_stock or new.estado_stock is not distinct from old.estado_stock then return null; end if;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  if new.estado_stock = 'propuesta' then
    perform encolar_aviso('pedido_stock_propuesta', new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Tu pedido ' || v_n || ': la bodega propone otra fecha', 'La bodega propone el ' || to_char(new.fecha_propuesta, 'DD/MM/YYYY'),
      '<p>Pediste para el ' || to_char(new.fecha_necesidad, 'DD/MM/YYYY') || '; la bodega puede tenerlo el <b>'
      || to_char(new.fecha_propuesta, 'DD/MM/YYYY') || '</b>.</p>' || coalesce('<p>' || html_esc(new.respuesta_nota) || '</p>', '')
      || '<p>Entrá para aceptar la fecha o desistir.</p>', '/pedidos/' || new.id, 'Responder');
  elsif new.estado_stock = 'aceptado' and old.estado_stock = 'pendiente' then
    perform encolar_aviso('pedido_stock_aceptado', new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Tu pedido ' || v_n || ' fue aceptado', 'La bodega acepta tu pedido ' || v_n,
      '<p>Lo tendrás para el ' || to_char(new.fecha_comprometida, 'DD/MM/YYYY') || '.</p>'
      || coalesce('<p>' || html_esc(new.respuesta_nota) || '</p>', ''), '/pedidos/' || new.id, 'Ver el pedido');
  elsif new.estado_stock = 'rechazado' then
    perform encolar_aviso('pedido_stock_rechazado', new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Tu pedido ' || v_n || ' no se puede cumplir', 'La bodega no puede cumplir el pedido ' || v_n,
      coalesce('<p>' || html_esc(new.respuesta_nota) || '</p>', ''), '/pedidos/' || new.id, 'Ver el pedido');
  elsif new.estado_stock = 'aceptado' and old.estado_stock = 'propuesta' then
    perform encolar_aviso('pedido_stock_acepta_fecha', new.id, destinatarios_internos(new.distribuidor_id),
      v_dist || ' aceptó la fecha del pedido ' || v_n, v_dist || ' aceptó el ' || to_char(new.fecha_comprometida, 'DD/MM/YYYY'),
      coalesce('<p>' || html_esc(new.respuesta_cliente) || '</p>', '') || '<p>El pedido quedó confirmado y reserva el stock cuando ingrese.</p>',
      '/pedidos/' || new.id, 'Ver el pedido');
  elsif new.estado_stock = 'desistido' then
    perform encolar_aviso('pedido_stock_desistido', new.id, destinatarios_internos(new.distribuidor_id),
      v_dist || ' desistió del pedido ' || v_n, v_dist || ' desistió del pedido sin stock ' || v_n,
      coalesce('<p>' || html_esc(new.respuesta_cliente) || '</p>', ''), '/pedidos/' || new.id, 'Ver el pedido');
  end if;
  return null;
end $$;
drop trigger if exists t_aviso_pedido_stock on pedidos;
create constraint trigger t_aviso_pedido_stock after update of estado_stock on pedidos
  deferrable initially deferred for each row execute function aviso_pedido_stock();

-- ---------------------------------------------------------------------
-- v_pedidos con las columnas nuevas (pe.* se expande al crear la vista)
-- ---------------------------------------------------------------------
drop view if exists v_pedidos;
create view v_pedidos with (security_invoker = on) as
select pe.*, d.razon_social as distribuidor,
       coalesce((select sum(subtotal) from pedido_items i where i.pedido_id = pe.id), 0) as total,
       coalesce((select sum(cantidad + bonificadas) from pedido_items i where i.pedido_id = pe.id), 0)::int as unidades,
       (select o.numero from pedidos o where o.id = pe.pedido_origen_id) as origen_numero,
       (select min(s.numero) from pedidos s where s.pedido_origen_id = pe.id) as sin_stock_numero,
       (select min(s.id::text)::uuid from pedidos s where s.pedido_origen_id = pe.id) as sin_stock_id
from pedidos pe join distribuidores d on d.id = pe.distribuidor_id;
revoke all on v_pedidos from public, anon;
grant select on v_pedidos to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function antes_pedido_stock(), aviso_pedido_stock(), aviso_pedido(), _puede_ver_stock_red(), _reservado_red()
  from public, anon, authenticated;
revoke execute on function depositos_red(), stock_red(uuid), enviar_pedido(jsonb),
  responder_pedido_sin_stock(uuid, text, date, text), responder_propuesta_stock(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function depositos_red(), stock_red(uuid), enviar_pedido(jsonb),
  responder_pedido_sin_stock(uuid, text, date, text), responder_propuesta_stock(uuid, boolean, text)
  to authenticated;
