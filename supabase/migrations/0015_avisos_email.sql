-- 0015: avisos por email (pedidos de clientes, apoyo comercial, accesos, pedidos y pagos de distribuidores)
--
-- Diseño:
--  * Los triggers (diferidos al commit, para ver los renglones ya cargados) arman el mensaje y lo encolan en `avisos`.
--  * `enviar_avisos()` (pg_cron, cada minuto) los manda con la API de Resend vía pg_net y revisa las respuestas.
--  * La API key vive en Supabase Vault (`resend_api_key`); la carga el admin desde la app con `configurar_avisos()`.
--  * Cada usuario puede dejar de recibirlos (`perfiles.recibe_avisos`). Nunca se avisa al que hizo la acción.
--  * Si los avisos están desactivados no se encola nada (al activarlos no sale una tanda vieja).

alter table perfiles add column if not exists recibe_avisos boolean not null default true;

create table if not exists config_avisos (
  id          int primary key default 1 check (id = 1),
  activo      boolean not null default false,
  remitente   text not null default 'Descomunal <onboarding@resend.dev>',
  responder_a text,
  url_app     text not null default 'https://red-distribuidores-descomunal.vercel.app',
  updated_at  timestamptz not null default now()
);
insert into config_avisos (id) values (1) on conflict (id) do nothing;

create table if not exists avisos (
  id            bigint generated always as identity primary key,
  tipo          text not null,
  referencia_id uuid,
  perfil_id     uuid references perfiles(id) on delete set null,
  email         text not null,
  asunto        text not null,
  html          text not null,
  estado        text not null default 'pendiente' check (estado in ('pendiente','enviando','enviado','error')),
  intentos      int not null default 0,
  intento_en    timestamptz,
  request_id    bigint,
  error         text,
  created_at    timestamptz not null default now(),
  enviado_en    timestamptz
);
create index if not exists avisos_cola_idx on avisos (estado, id) where estado in ('pendiente','enviando');
create index if not exists avisos_ref_idx on avisos (tipo, referencia_id);
create index if not exists avisos_perfil_idx on avisos (perfil_id);
create index if not exists avisos_fecha_idx on avisos (created_at desc);

alter table config_avisos enable row level security;
alter table avisos enable row level security;
create policy admin_lee on config_avisos for select to authenticated using (es_admin());
create policy admin_lee on avisos for select to authenticated using (es_admin());
revoke all on config_avisos, avisos from anon, authenticated;
grant select on config_avisos, avisos to authenticated;

-- ---------------------------------------------------------------------
-- Armado del mensaje
-- ---------------------------------------------------------------------
create or replace function html_esc(t text) returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- p_cuerpo es HTML ya armado (todo texto de usuario pasa por html_esc)
create or replace function plantilla_aviso(p_nombre text, p_titulo text, p_cuerpo text, p_url text, p_boton text)
returns text language sql immutable as $$
  select '<!doctype html><html><body style="margin:0;padding:0;background:#f4f4f5;font-family:Helvetica,Arial,sans-serif;color:#16161a">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0"><tr><td align="center">'
    || '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden">'
    || '<tr><td style="background:#16161a;padding:16px 24px;color:#ffffff;font-size:15px;font-weight:bold;letter-spacing:.5px">DESCOMUNAL <span style="font-weight:normal;color:#c9c9cf">· Red de distribuidores</span></td></tr>'
    || '<tr><td style="padding:24px">'
    || '<p style="margin:0 0 8px;font-size:14px;color:#55555c">Hola ' || html_esc(split_part(coalesce(p_nombre, ''), ' ', 1)) || ',</p>'
    || '<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#6b1f2a">' || html_esc(p_titulo) || '</h1>'
    || '<div style="font-size:14px;line-height:1.5">' || p_cuerpo || '</div>'
    || '<p style="margin:24px 0 0"><a href="' || html_esc(p_url) || '" style="display:inline-block;background:#6b1f2a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:bold">' || html_esc(p_boton) || '</a></p>'
    || '</td></tr>'
    || '<tr><td style="padding:16px 24px;border-top:1px solid #eeeeef;font-size:12px;color:#8a8a91">Aviso automático de la app de la red de Descomunal. Podés dejar de recibirlos desde "Mi usuario".</td></tr>'
    || '</table></td></tr></table></body></html>'
$$;

-- Destinatarios
create or replace function destinatarios_internos(p_dist uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select id as x from perfiles where activo and rol = 'admin'
    union
    select p.id from distribuidores d join perfiles p on p.id = d.vendedor_id
    where d.id = p_dist and p.activo and p.rol in ('admin','vendedor')
  ) s
$$;
create or replace function destinatarios_distribuidor(p_dist uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from perfiles where activo and rol = 'distribuidor' and distribuidor_id = p_dist
$$;
create or replace function destinatarios_cliente(p_cli uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from perfiles where activo and rol = 'cliente' and cliente_id = p_cli
$$;

-- Encola un aviso por destinatario (sin repetir, sin el autor de la acción, respetando recibe_avisos).
-- p_forzar: ignora "activo" e incluye al autor (envío de prueba).
create or replace function encolar_aviso(p_tipo text, p_ref uuid, p_perfiles uuid[], p_asunto text, p_titulo text,
                                         p_cuerpo text, p_ruta text, p_boton text default 'Ver en la app', p_forzar boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare c config_avisos%rowtype; n int;
begin
  select * into c from config_avisos where id = 1;
  if not found or (not c.activo and not p_forzar) or coalesce(cardinality(p_perfiles), 0) = 0 then return 0; end if;
  insert into avisos (tipo, referencia_id, perfil_id, email, asunto, html)
  select p_tipo, p_ref, p.id, e.email, left(p_asunto, 200),
         plantilla_aviso(p.nombre, p_titulo, p_cuerpo, rtrim(c.url_app, '/') || coalesce(p_ruta, '/'), p_boton)
  from perfiles p
  left join auth.users u on u.id = p.id
  cross join lateral (select lower(trim(coalesce(nullif(u.email, ''), p.email))) as email) e
  where p.id = any(p_perfiles) and p.activo and p.recibe_avisos
    and e.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    and (p_forzar or p.id is distinct from auth.uid());
  get diagnostics n = row_count;
  return n;
end $$;

-- Renglones de un pedido de cliente como tabla HTML
create or replace function detalle_pedido_cliente_html(p_pedido uuid, p_con_precio boolean default false)
returns text language sql stable security definer set search_path = public as $$
  select '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:13px;margin:8px 0">'
      || string_agg('<tr><td style="border-bottom:1px solid #eeeeef">' || html_esc(producto) || '</td>'
                    || '<td align="right" style="border-bottom:1px solid #eeeeef">' || cantidad || ' u.</td>'
                    || case when p_con_precio then '<td align="right" style="border-bottom:1px solid #eeeeef">'
                              || coalesce(fmt_ars(precio_final * cantidad), '') || '</td>' else '' end
                    || '</tr>', '' order by producto)
      || case when p_con_precio then '<tr><td><b>Total</b></td><td></td><td align="right"><b>'
                || coalesce(fmt_ars(sum(precio_final * cantidad)), '') || '</b></td></tr>' else '' end
      || '</table>'
  from pedido_cliente_items where pedido_id = p_pedido
$$;

-- ---------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------
create or replace function aviso_pedido_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cli text; v_dist text; v_n text := '#' || new.numero; v_det text; v_ruta_int text := '/pedidos-clientes/' || new.id;
        v_ruta_cli text := '/cliente/pedidos/' || new.id;
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  select razon_social into v_cli from clientes where id = new.cliente_id;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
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
    perform encolar_aviso('pedido_cliente_derivado', new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Pedido de cliente ' || v_n || ' para confirmar · ' || v_cli, 'Te derivamos el pedido ' || v_n || ' de ' || v_cli,
      '<p>La bodega te derivó este pedido de tu cliente ' || html_esc(v_cli) || ':</p>' || v_det
      || coalesce('<p><b>Nota de la bodega:</b> ' || html_esc(new.nota_bodega) || '</p>', '')
      || coalesce('<p><b>Observaciones del cliente:</b> ' || html_esc(new.observaciones) || '</p>', '')
      || '<p>Confirmalo con el precio final (o rechazalo con el motivo) dentro de las 48 horas.</p>', v_ruta_int, 'Confirmar el pedido');
    perform encolar_aviso('pedido_cliente_derivado', new.id, destinatarios_cliente(new.cliente_id),
      'Tu pedido ' || v_n || ' está en manos de ' || v_dist, 'Tu pedido ' || v_n || ' ya está con tu distribuidor',
      '<p>Revisamos tu pedido y se lo pasamos a ' || html_esc(v_dist) || ', que te lo va a confirmar con el precio final.</p>' || v_det
      || coalesce('<p><b>Nota:</b> ' || html_esc(new.nota_bodega) || '</p>', ''), v_ruta_cli, 'Ver mi pedido');
  when 'confirmado' then
    perform encolar_aviso('pedido_cliente_confirmado', new.id, destinatarios_cliente(new.cliente_id),
      'Tu pedido ' || v_n || ' fue confirmado', 'Tu pedido ' || v_n || ' fue confirmado',
      '<p>' || html_esc(v_dist) || ' confirmó tu pedido:</p>' || coalesce(detalle_pedido_cliente_html(new.id, true), ''),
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
drop trigger if exists t_aviso_pedido_cliente on pedidos_cliente;
create constraint trigger t_aviso_pedido_cliente after insert or update of estado on pedidos_cliente
  deferrable initially deferred for each row execute function aviso_pedido_cliente();

-- Recordatorio: derivado hace más de 48 h y sin confirmar (una sola vez por pedido; pg_cron cada hora)
create or replace function recordar_pedidos_cliente() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in
    select pc.id, pc.numero, pc.distribuidor_id, c.razon_social as cliente, d.razon_social as dist
    from pedidos_cliente pc join clientes c on c.id = pc.cliente_id join distribuidores d on d.id = pc.distribuidor_id
    where pc.estado = 'derivado' and pc.derivado_en < now() - interval '48 hours'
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

create or replace function aviso_solicitud_apoyo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist text; v_cli text; v_tipo text := replace(new.tipo::text, '_', ' '); v_autor uuid;
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  select razon_social into v_cli from clientes where id = new.cliente_id;
  if tg_op = 'INSERT' then
    if new.solicitado_por <> 'bodega' then
      perform encolar_aviso('apoyo_nuevo', new.id, destinatarios_internos(new.distribuidor_id),
        'Solicitud de apoyo #' || new.numero || ' (' || v_tipo || ') · ' || coalesce(v_cli, v_dist),
        'Nueva solicitud de apoyo: ' || v_tipo,
        '<p>' || html_esc(coalesce(v_cli || ' (cliente de ' || v_dist || ')', v_dist)) || ' pidió:</p>'
        || '<p style="padding:8px 12px;background:#f6ecee;border-radius:6px">' || html_esc(new.descripcion) || '</p>'
        || coalesce('<p><b>Para el:</b> ' || to_char(new.fecha_deseada, 'DD/MM/YYYY') || '</p>', ''),
        '/apoyo/' || new.id, 'Atender la solicitud');
    end if;
    return null;
  end if;
  if new.estado in ('resuelta','rechazada') and new.solicitado_por <> 'bodega' then
    select p.id into v_autor from perfiles p where p.id = new.creado_por and p.rol in ('cliente','distribuidor');
    if v_autor is not null then
      perform encolar_aviso('apoyo_' || new.estado::text, new.id, array[v_autor],
        'Tu solicitud de apoyo #' || new.numero || ' fue ' || new.estado::text,
        'Tu solicitud de ' || v_tipo || ' fue ' || new.estado::text,
        coalesce('<p><b>Respuesta de la bodega:</b> ' || html_esc(new.respuesta) || '</p>', '')
        || '<p style="color:#55555c">Lo que pediste: ' || html_esc(new.descripcion) || '</p>',
        case when new.solicitado_por = 'cliente' then '/cliente/apoyo/' else '/apoyo/' end || new.id, 'Ver la solicitud');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists t_aviso_solicitud_apoyo on solicitudes_apoyo;
create constraint trigger t_aviso_solicitud_apoyo after insert or update of estado on solicitudes_apoyo
  deferrable initially deferred for each row execute function aviso_solicitud_apoyo();

create or replace function aviso_solicitud_acceso() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist text; v_cli text;
begin
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  select razon_social into v_cli from clientes where id = new.cliente_id;
  perform encolar_aviso('acceso_solicitado', new.id, (select coalesce(array_agg(id), '{}') from perfiles where activo and rol = 'admin'),
    'Pedido de acceso al portal · ' || v_cli, v_dist || ' pidió acceso al portal para ' || v_cli,
    '<p>Usuario pedido: <b>' || html_esc(new.nombre) || '</b> (' || html_esc(new.email) || ').</p><p>Aprobalo o rechazalo desde Usuarios.</p>',
    '/usuarios', 'Ir a Usuarios');
  return null;
end $$;
drop trigger if exists t_aviso_solicitud_acceso on solicitudes_acceso;
create constraint trigger t_aviso_solicitud_acceso after insert on solicitudes_acceso
  deferrable initially deferred for each row execute function aviso_solicitud_acceso();

-- Pedidos de distribuidores a la bodega
create or replace function aviso_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist text; v_n text := '#' || new.numero;
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  if new.estado = 'solicitado' then
    perform encolar_aviso('pedido_solicitado', new.id, destinatarios_internos(new.distribuidor_id),
      'Pedido ' || v_n || ' de ' || v_dist, v_dist || ' hizo el pedido ' || v_n,
      '<p>Modalidad: ' || new.modalidad::text || '.</p>' || coalesce('<p><b>Observaciones:</b> ' || html_esc(new.observaciones) || '</p>', '')
      || '<p>Revisalo y confirmalo.</p>', '/pedidos/' || new.id, 'Ver el pedido');
  elsif new.estado in ('confirmado','entregado') and tg_op = 'UPDATE' then
    perform encolar_aviso('pedido_' || new.estado::text, new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Tu pedido ' || v_n || ' fue ' || new.estado::text, 'Tu pedido ' || v_n || ' fue ' || new.estado::text,
      case when new.estado = 'confirmado' then '<p>La bodega confirmó tu pedido' || coalesce(' para entregar el ' || to_char(new.fecha_entrega, 'DD/MM/YYYY'), '') || '.</p>'
           else '<p>La bodega registró la entrega de tu pedido; ya está sumado a tu stock.</p>' end,
      '/pedidos/' || new.id, 'Ver el pedido');
  end if;
  return null;
end $$;
drop trigger if exists t_aviso_pedido on pedidos;
create constraint trigger t_aviso_pedido after insert or update of estado on pedidos
  deferrable initially deferred for each row execute function aviso_pedido();

-- Pagos informados por distribuidores
create or replace function aviso_pago() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist text;
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  select razon_social into v_dist from distribuidores where id = new.distribuidor_id;
  if tg_op = 'INSERT' and new.estado = 'informado' then
    perform encolar_aviso('pago_informado', new.id, destinatarios_internos(new.distribuidor_id),
      'Pago informado por ' || v_dist || ': ' || fmt_ars(new.importe), v_dist || ' informó un pago de ' || fmt_ars(new.importe),
      '<p>' || replace(new.medio::text, '_', ' ') || coalesce(' Nº ' || html_esc(new.numero), '') || coalesce(' · ' || html_esc(new.banco), '')
      || ' del ' || to_char(new.fecha, 'DD/MM/YYYY') || '.</p><p>Confirmalo cuando esté acreditado para que impacte en la cuenta.</p>',
      '/cuenta-corriente', 'Ir a cuenta corriente');
  elsif tg_op = 'UPDATE' and new.estado in ('confirmado','rechazado') then
    perform encolar_aviso('pago_' || new.estado::text, new.id, destinatarios_distribuidor(new.distribuidor_id),
      'Tu pago de ' || fmt_ars(new.importe) || ' fue ' || new.estado::text, 'Tu pago de ' || fmt_ars(new.importe) || ' fue ' || new.estado::text,
      case when new.estado = 'confirmado' then '<p>Ya está imputado en tu cuenta corriente.</p>'
           else '<p>Comunicate con la bodega para revisarlo.</p>' end || coalesce('<p>' || html_esc(new.notas) || '</p>', ''),
      '/cuenta-corriente', 'Ver mi cuenta');
  end if;
  return null;
end $$;
drop trigger if exists t_aviso_pago on pagos;
create constraint trigger t_aviso_pago after insert or update of estado on pagos
  deferrable initially deferred for each row execute function aviso_pago();

-- ---------------------------------------------------------------------
-- Envío (Resend por pg_net). Lotes de hasta 100 con /emails/batch; lo que falló 2 veces sale de a uno
-- (así un email inválido no traba al resto). Hasta 5 intentos.
-- ---------------------------------------------------------------------
create or replace function enviar_avisos() returns int
language plpgsql security definer set search_path = public as $$
declare c config_avisos%rowtype; v_key text; r record; v_ids bigint[]; v_body jsonb; v_req bigint; n int := 0;
begin
  if to_regnamespace('net') is null then return 0; end if;

  -- 1) respuestas de los envíos anteriores
  for r in
    select a.request_id, max(a.intento_en) as intento_en, x.status_code, x.content, x.error_msg, x.timed_out
    from avisos a
    left join lateral (select status_code, content::text as content, error_msg, timed_out
                       from net._http_response h where h.id = a.request_id) x on true
    where a.estado = 'enviando'
    group by a.request_id, x.status_code, x.content, x.error_msg, x.timed_out
  loop
    if r.status_code between 200 and 299 then
      update avisos set estado = 'enviado', enviado_en = now(), error = null where request_id = r.request_id and estado = 'enviando';
    elsif r.status_code is not null or r.error_msg is not null or r.timed_out or r.intento_en < now() - interval '10 minutes' then
      update avisos set estado = case when intentos >= 5 then 'error' else 'pendiente' end,
                        error = left(coalesce(r.status_code::text || ': ', '') || coalesce(r.content, r.error_msg, 'Sin respuesta del servicio de email'), 500)
      where request_id = r.request_id and estado = 'enviando';
    end if;
  end loop;

  -- 2) nuevos envíos
  select * into c from config_avisos where id = 1;
  if to_regclass('vault.decrypted_secrets') is null then return 0; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = ''resend_api_key'' limit 1' into v_key;
  if v_key is null or v_key = '' then return 0; end if;

  -- lote
  select array_agg(id), jsonb_agg(jsonb_strip_nulls(jsonb_build_object('from', c.remitente, 'to', jsonb_build_array(email),
           'subject', asunto, 'html', html, 'reply_to', c.responder_a)) order by id)
  into v_ids, v_body
  from (select * from avisos where estado = 'pendiente' and intentos < 2 order by id limit 100 for update skip locked) s;
  if v_ids is not null then
    v_req := net.http_post(url := 'https://api.resend.com/emails/batch', body := v_body,
               headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
               timeout_milliseconds := 20000);
    update avisos set estado = 'enviando', request_id = v_req, intentos = intentos + 1, intento_en = now() where id = any(v_ids);
    n := n + cardinality(v_ids);
  end if;

  -- uno de los que fallaron en lote
  for r in select * from avisos where estado = 'pendiente' and intentos >= 2 order by id limit 1 for update skip locked loop
    v_req := net.http_post(url := 'https://api.resend.com/emails',
               body := jsonb_strip_nulls(jsonb_build_object('from', c.remitente, 'to', jsonb_build_array(r.email),
                         'subject', r.asunto, 'html', r.html, 'reply_to', c.responder_a)),
               headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
               timeout_milliseconds := 20000);
    update avisos set estado = 'enviando', request_id = v_req, intentos = intentos + 1, intento_en = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Para la app
-- ---------------------------------------------------------------------
create or replace function estado_avisos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c config_avisos%rowtype; v_clave boolean := false;
begin
  if not es_admin() then raise exception 'Solo el administrador'; end if;
  select * into c from config_avisos where id = 1;
  if to_regclass('vault.secrets') is not null then
    execute 'select exists (select 1 from vault.secrets where name = ''resend_api_key'')' into v_clave;
  end if;
  return jsonb_build_object('activo', c.activo, 'remitente', c.remitente, 'responder_a', c.responder_a, 'url_app', c.url_app,
    'clave_cargada', v_clave, 'envio_programado', to_regnamespace('cron') is not null and to_regnamespace('net') is not null,
    'pendientes', (select count(*) from avisos where estado in ('pendiente','enviando')),
    'enviados_7d', (select count(*) from avisos where estado = 'enviado' and enviado_en > now() - interval '7 days'),
    'errores', (select count(*) from avisos where estado = 'error'));
end $$;

create or replace function configurar_avisos(p_activo boolean, p_remitente text, p_responder_a text, p_url_app text, p_api_key text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_clave boolean := false;
begin
  if not es_admin() then raise exception 'Solo el administrador configura los avisos'; end if;
  p_remitente := trim(p_remitente); p_responder_a := nullif(lower(trim(coalesce(p_responder_a, ''))), '');
  p_url_app := rtrim(trim(p_url_app), '/'); p_api_key := nullif(trim(coalesce(p_api_key, '')), '');
  if p_remitente !~ '[^@\s<]+@[^@\s>]+\.[^@\s>]+' then raise exception 'El remitente tiene que tener un email, por ejemplo: Descomunal <avisos@tudominio.com>'; end if;
  if p_responder_a is not null and p_responder_a !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'El email para respuestas no es válido'; end if;
  if p_url_app !~* '^https?://[^\s]+$' then raise exception 'La dirección de la app tiene que empezar con https://'; end if;
  if p_api_key is not null then
    if p_api_key !~ '^re_[A-Za-z0-9_]+$' then raise exception 'La API key de Resend empieza con re_'; end if;
    if to_regclass('vault.secrets') is null then raise exception 'Vault no está disponible en esta base'; end if;
    execute 'select id from vault.secrets where name = ''resend_api_key''' into v_id;
    if v_id is null then
      execute 'select vault.create_secret($1, ''resend_api_key'', ''API key de Resend para los avisos por email'')' using p_api_key;
    else
      execute 'select vault.update_secret($1, $2)' using v_id, p_api_key;
    end if;
  end if;
  if to_regclass('vault.secrets') is not null then
    execute 'select exists (select 1 from vault.secrets where name = ''resend_api_key'')' into v_clave;
  end if;
  if p_activo and not v_clave then raise exception 'Cargá la API key de Resend antes de activar los avisos'; end if;
  update config_avisos set activo = p_activo, remitente = p_remitente, responder_a = p_responder_a, url_app = p_url_app, updated_at = now()
  where id = 1;
end $$;

create or replace function probar_avisos() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo el administrador'; end if;
  return encolar_aviso('prueba', null, array[auth.uid()], 'Prueba de avisos por email', 'Los avisos por email funcionan',
    '<p>Si estás leyendo esto, la configuración está bien. Los avisos salen solos, en menos de un minuto.</p>',
    '/avisos', 'Ir a la app', true);
end $$;

create or replace function reintentar_avisos() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not es_admin() then raise exception 'Solo el administrador'; end if;
  update avisos set estado = 'pendiente', intentos = 0, error = null where estado = 'error';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function cambiar_recibe_avisos(p_recibe boolean) returns void
language sql security definer set search_path = public as $$
  update perfiles set recibe_avisos = coalesce(p_recibe, true) where id = auth.uid()
$$;

-- ---------------------------------------------------------------------
-- Envío programado (solo en Supabase; la base de pruebas local no tiene pg_cron ni pg_net)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('enviar-avisos', '* * * * *', 'select public.enviar_avisos()');
    perform cron.schedule('recordar-pedidos-cliente', '17 * * * *', 'select public.recordar_pedidos_cliente()');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function html_esc(text), plantilla_aviso(text, text, text, text, text),
  destinatarios_internos(uuid), destinatarios_distribuidor(uuid), destinatarios_cliente(uuid),
  encolar_aviso(text, uuid, uuid[], text, text, text, text, text, boolean), detalle_pedido_cliente_html(uuid, boolean),
  aviso_pedido_cliente(), recordar_pedidos_cliente(), aviso_solicitud_apoyo(), aviso_solicitud_acceso(), aviso_pedido(), aviso_pago(),
  enviar_avisos(), estado_avisos(), configurar_avisos(boolean, text, text, text, text), probar_avisos(), reintentar_avisos(),
  cambiar_recibe_avisos(boolean)
  from public, anon, authenticated;
grant execute on function estado_avisos(), configurar_avisos(boolean, text, text, text, text), probar_avisos(), reintentar_avisos(),
  cambiar_recibe_avisos(boolean) to authenticated;
