-- =====================================================================
-- 0025 · Avisos por email de listas de precios
--   · Automático: cuando a un distribuidor le asignan otra lista de la bodega, o a un
--     cliente una lista de clientes (trigger sobre historial_listas_asignadas).
--   · Con botón: "Avisar cambios de precios" en la lista. Junta en un solo email todo lo
--     que cambió desde el último aviso (o de los últimos 30 días si nunca se avisó) y lo
--     manda a los usuarios de los distribuidores / clientes que tienen esa lista.
--   · Al cliente nunca le llega el precio del distribuidor ni el nombre de la lista.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

alter table listas_precio  add column if not exists avisado_hasta timestamptz;
alter table listas_cliente add column if not exists avisado_hasta timestamptz;

-- ---------------------------------------------------------------------
-- Cambios sin avisar, uno por producto (primer "anterior" y último "nuevo" del período).
-- security invoker: cada uno ve solo lo que su RLS le deja ver.
-- ---------------------------------------------------------------------
create or replace function cambios_sin_avisar_lista(p_lista uuid)
returns table (producto_id uuid, producto text, accion text, precio_anterior numeric, precio_nuevo numeric,
               publico_anterior numeric, publico_nuevo numeric)
language sql stable security invoker set search_path = public as $$
  with h as (
    select h.*, row_number() over (partition by h.producto_id order by h.fecha, h.id) as pri,
                row_number() over (partition by h.producto_id order by h.fecha desc, h.id desc) as ult
    from historial_precios h join listas_precio l on l.id = h.lista_id
    where h.lista_id = p_lista and h.fecha > coalesce(l.avisado_hasta, now() - interval '30 days')
  ), r as (
    select a.producto_id,
           case when a.accion = 'alta' and b.accion = 'baja' then null
                when a.accion = 'alta' then 'alta' when b.accion = 'baja' then 'baja' else 'cambio' end as accion,
           a.precio_anterior, b.precio_nuevo, a.publico_anterior, b.publico_nuevo
    from h a join h b on b.producto_id = a.producto_id and b.ult = 1
    where a.pri = 1
  )
  select r.producto_id, p.nombre, r.accion, r.precio_anterior, r.precio_nuevo, r.publico_anterior, r.publico_nuevo
  from r join productos p on p.id = r.producto_id
  where r.accion is not null
    and (r.accion <> 'cambio' or r.precio_anterior is distinct from r.precio_nuevo or r.publico_anterior is distinct from r.publico_nuevo)
  order by p.nombre
$$;

create or replace function cambios_sin_avisar_lista_cliente(p_lista uuid)
returns table (producto_id uuid, producto text, accion text, precio_anterior numeric, precio_nuevo numeric,
               publico_anterior numeric, publico_nuevo numeric)
language sql stable security invoker set search_path = public as $$
  with h as (
    select h.*, row_number() over (partition by h.producto_id order by h.fecha, h.id) as pri,
                row_number() over (partition by h.producto_id order by h.fecha desc, h.id desc) as ult
    from historial_lista_cliente_items h join listas_cliente l on l.id = h.lista_id
    where h.lista_id = p_lista and h.fecha > coalesce(l.avisado_hasta, now() - interval '30 days')
  ), r as (
    select a.producto_id,
           case when a.accion = 'alta' and b.accion = 'baja' then null
                when a.accion = 'alta' then 'alta' when b.accion = 'baja' then 'baja' else 'cambio' end as accion,
           a.precio_anterior, b.precio_nuevo, a.publico_anterior, b.publico_nuevo
    from h a join h b on b.producto_id = a.producto_id and b.ult = 1
    where a.pri = 1
  )
  select r.producto_id, p.nombre, r.accion, r.precio_anterior, r.precio_nuevo, r.publico_anterior, r.publico_nuevo
  from r join productos p on p.id = r.producto_id
  where r.accion is not null
    and (r.accion <> 'cambio' or r.precio_anterior is distinct from r.precio_nuevo or r.publico_anterior is distinct from r.publico_nuevo)
  order by p.nombre
$$;

-- Tabla HTML de cambios (p_cambios: filas de las funciones de arriba en jsonb)
create or replace function cambios_lista_html(p_cambios jsonb)
returns text language sql immutable set search_path = public as $$
  select '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:13px;margin:8px 0">'
      || '<tr style="color:#55555c"><td style="border-bottom:1px solid #d4d4d8">Producto</td>'
      || '<td align="right" style="border-bottom:1px solid #d4d4d8">Antes</td>'
      || '<td align="right" style="border-bottom:1px solid #d4d4d8">Ahora</td>'
      || '<td align="right" style="border-bottom:1px solid #d4d4d8">Variación</td>'
      || '<td align="right" style="border-bottom:1px solid #d4d4d8">Sugerido público</td></tr>'
      || string_agg('<tr><td style="border-bottom:1px solid #eeeeef">' || html_esc(c->>'producto') || '</td>'
           || '<td align="right" style="border-bottom:1px solid #eeeeef">'
           || case when c->>'accion' = 'alta' then 'Nuevo' else coalesce(fmt_ars((c->>'precio_anterior')::numeric), '—') end || '</td>'
           || '<td align="right" style="border-bottom:1px solid #eeeeef"><b>'
           || case when c->>'accion' = 'baja' then 'Ya no está' else coalesce(fmt_ars((c->>'precio_nuevo')::numeric), '—') end || '</b></td>'
           || '<td align="right" style="border-bottom:1px solid #eeeeef">'
           || case when c->>'accion' = 'cambio' and coalesce((c->>'precio_anterior')::numeric, 0) > 0 and c->>'precio_nuevo' is not null
                   then to_char(((c->>'precio_nuevo')::numeric / (c->>'precio_anterior')::numeric - 1) * 100, 'FMSG990.0') || '%' else '' end || '</td>'
           || '<td align="right" style="border-bottom:1px solid #eeeeef">'
           || case when c->>'accion' = 'baja' then '' else coalesce(fmt_ars((c->>'publico_nuevo')::numeric), '') end || '</td></tr>',
           '' order by c->>'producto')
      || '</table>'
  from jsonb_array_elements(p_cambios) c
$$;

-- ---------------------------------------------------------------------
-- Botón: avisar los cambios de una lista de la bodega (solo internos)
-- ---------------------------------------------------------------------
create or replace function avisar_cambios_lista(p_lista uuid, p_mensaje text default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_cambios jsonb; v_dest uuid[]; v_lista text; n int;
begin
  if not es_interno() then raise exception 'No autorizado'; end if;
  select nombre into v_lista from listas_precio where id = p_lista;
  if not found then raise exception 'La lista no existe'; end if;
  if not coalesce((select activo from config_avisos where id = 1), false) then
    raise exception 'Los avisos por email están desactivados (Configuración → Avisos por email)';
  end if;
  select jsonb_agg(to_jsonb(c)) into v_cambios from cambios_sin_avisar_lista(p_lista) c;
  if v_cambios is null then raise exception 'No hay cambios de precios sin avisar'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_dest
  from distribuidores d cross join lateral unnest(destinatarios_distribuidor(d.id)) x
  where d.lista_precio_id = p_lista and d.activo;
  if cardinality(v_dest) = 0 then raise exception 'Ningún distribuidor con esta lista tiene usuario para recibir el aviso'; end if;
  n := encolar_aviso('lista_precios_cambio', p_lista, v_dest,
    'Nuevos precios: ' || v_lista, 'Actualizamos los precios de tu lista',
    '<p>Estos son los cambios en tu lista <b>' || html_esc(v_lista) || '</b> (precio por unidad):</p>'
    || coalesce('<p style="background:#f4f4f5;padding:10px;border-radius:6px">' || html_esc(nullif(btrim(p_mensaje), '')) || '</p>', '')
    || cambios_lista_html(v_cambios),
    '/listas', 'Ver la lista completa');
  update listas_precio set avisado_hasta = now() where id = p_lista;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Botón: avisar los cambios de una lista de clientes (internos o su distribuidor)
-- ---------------------------------------------------------------------
create or replace function avisar_cambios_lista_cliente(p_lista uuid, p_mensaje text default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_cambios jsonb; v_dest uuid[]; v_lc listas_cliente%rowtype; v_dist text; n int;
begin
  select * into v_lc from listas_cliente where id = p_lista;
  if not found then raise exception 'La lista no existe'; end if;
  if not (es_interno() or coalesce(v_lc.distribuidor_id = mi_distribuidor(), false)) then raise exception 'No autorizado'; end if;
  if not coalesce((select activo from config_avisos where id = 1), false) then
    raise exception 'Los avisos por email están desactivados en la app; pedile a la bodega que los active';
  end if;
  select jsonb_agg(to_jsonb(c)) into v_cambios from cambios_sin_avisar_lista_cliente(p_lista) c;
  if v_cambios is null then raise exception 'No hay cambios de precios sin avisar'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_dest
  from clientes c cross join lateral unnest(destinatarios_cliente(c.id)) x
  where c.lista_cliente_id = p_lista and c.activo;
  if cardinality(v_dest) = 0 then raise exception 'Ningún cliente con esta lista tiene usuario para recibir el aviso'; end if;
  select razon_social into v_dist from distribuidores where id = v_lc.distribuidor_id;
  n := encolar_aviso('lista_cliente_cambio', p_lista, v_dest,
    'Nuevos precios de ' || v_dist, v_dist || ' actualizó tus precios',
    '<p>Estos son los cambios en tus precios (por unidad):</p>'
    || coalesce('<p style="background:#f4f4f5;padding:10px;border-radius:6px">' || html_esc(nullif(btrim(p_mensaje), '')) || '</p>', '')
    || cambios_lista_html(v_cambios),
    '/cliente/catalogo', 'Ver el catálogo');
  update listas_cliente set avisado_hasta = now() where id = p_lista;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Automático: lista asignada
-- ---------------------------------------------------------------------
create or replace function aviso_lista_asignada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.lista_nueva is null then return null; end if;
  if new.entidad = 'distribuidor' then
    if not coalesce((select activo from distribuidores where id = new.distribuidor_id), false) then return null; end if;
    perform encolar_aviso('lista_precios_asignada', new.distribuidor_id, destinatarios_distribuidor(new.distribuidor_id),
      'Tenés una nueva lista de precios', 'Te asignamos una nueva lista de precios',
      '<p>Desde ahora tus compras a la bodega usan la lista <b>' || html_esc(new.nombre_nuevo) || '</b>.</p>'
      || '<p>Podés ver todos los precios en la app.</p>',
      '/listas', 'Ver la lista');
  else
    if not coalesce((select activo from clientes where id = new.cliente_id), false) then return null; end if;
    perform encolar_aviso('lista_cliente_asignada', new.cliente_id, destinatarios_cliente(new.cliente_id),
      'Tenés nuevos precios', 'Actualizamos tus precios',
      '<p>' || html_esc((select razon_social from distribuidores where id = new.distribuidor_id))
      || ' te asignó nuevos precios. Ya los ves en el catálogo y se usan en tus próximos pedidos.</p>',
      '/cliente/catalogo', 'Ver el catálogo');
  end if;
  return null;
end $$;
drop trigger if exists t_aviso_lista_asignada on historial_listas_asignadas;
create trigger t_aviso_lista_asignada after insert on historial_listas_asignadas
  for each row execute function aviso_lista_asignada();

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function cambios_sin_avisar_lista(uuid), cambios_sin_avisar_lista_cliente(uuid), cambios_lista_html(jsonb),
  avisar_cambios_lista(uuid, text), avisar_cambios_lista_cliente(uuid, text), aviso_lista_asignada()
  from public, anon, authenticated;
grant execute on function cambios_sin_avisar_lista(uuid), cambios_sin_avisar_lista_cliente(uuid),
  avisar_cambios_lista(uuid, text), avisar_cambios_lista_cliente(uuid, text) to authenticated;
