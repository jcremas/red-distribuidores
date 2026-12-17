-- 0018 · Solicitudes de acceso desde el login
-- Quien no tiene usuario completa un formulario público en /login/solicitar. La solicitud queda en
-- solicitudes_registro y se avisa a todos los administradores (en Usuarios y por email).
-- Seguridad: anon NO tiene ningún permiso (regla de 0017). El formulario llama a
-- registrar_solicitud_registro() desde el servidor con la clave secreta (service_role);
-- authenticated tampoco puede ejecutarla. Solo los admin leen y resuelven las solicitudes.

create table if not exists solicitudes_registro (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (length(nombre) between 2 and 120),
  email           text not null check (length(email) <= 160),
  telefono        text check (length(telefono) <= 40),
  empresa         text check (length(empresa) <= 160),
  cuit            text check (length(cuit) <= 20),
  localidad       text check (length(localidad) <= 120),
  tipo            text not null default 'otro' check (tipo in ('distribuidor','cliente','otro')),
  distribuidor_mencionado text check (length(distribuidor_mencionado) <= 160),
  mensaje         text check (length(mensaje) <= 1000),
  estado          text not null default 'pendiente' check (estado in ('pendiente','aprobada','descartada')),
  motivo          text,
  perfil_id       uuid references perfiles(id) on delete set null,
  resuelto_por    uuid references perfiles(id) on delete set null,
  resuelto_en     timestamptz,
  created_at      timestamptz not null default now()
);
create unique index if not exists solicitudes_registro_pendiente_email
  on solicitudes_registro (lower(email)) where estado = 'pendiente';
create index if not exists solicitudes_registro_creada on solicitudes_registro (created_at);

alter table solicitudes_registro enable row level security;
revoke all on solicitudes_registro from public, anon, authenticated;
grant select, update on solicitudes_registro to authenticated;
drop policy if exists solicitudes_registro_admin_lee on solicitudes_registro;
create policy solicitudes_registro_admin_lee on solicitudes_registro for select using (es_admin());
drop policy if exists solicitudes_registro_admin_resuelve on solicitudes_registro;
create policy solicitudes_registro_admin_resuelve on solicitudes_registro for update using (es_admin()) with check (es_admin());

-- Al resolver se sella quién y cuándo; los datos que mandó la persona no se cambian.
create or replace function antes_solicitud_registro() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.nombre is distinct from old.nombre or new.email is distinct from old.email or new.telefono is distinct from old.telefono
     or new.empresa is distinct from old.empresa or new.cuit is distinct from old.cuit or new.localidad is distinct from old.localidad
     or new.tipo is distinct from old.tipo or new.distribuidor_mencionado is distinct from old.distribuidor_mencionado
     or new.mensaje is distinct from old.mensaje or new.created_at is distinct from old.created_at then
    raise exception 'Los datos de la solicitud no se modifican';
  end if;
  if old.estado <> 'pendiente' and new.estado is distinct from old.estado then
    raise exception 'La solicitud ya fue resuelta';
  end if;
  if new.estado = 'descartada' and old.estado = 'pendiente' and coalesce(trim(new.motivo), '') = '' then
    raise exception 'Indicá el motivo para descartar la solicitud';
  end if;
  if new.estado <> old.estado then
    new.resuelto_por := auth.uid();
    new.resuelto_en := now();
  end if;
  return new;
end $$;
drop trigger if exists t_antes_solicitud_registro on solicitudes_registro;
create trigger t_antes_solicitud_registro before update on solicitudes_registro
  for each row execute function antes_solicitud_registro();

-- Alta desde el formulario público. Devuelve siempre lo mismo (no revela si el email ya
-- tiene usuario o ya pidió acceso: evita que se use para averiguar cuentas).
create or replace function registrar_solicitud_registro(
  p_nombre text, p_email text, p_telefono text, p_empresa text, p_cuit text, p_localidad text,
  p_tipo text, p_distribuidor text, p_mensaje text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email));
begin
  if coalesce(length(trim(p_nombre)), 0) < 2 then raise exception 'Indicá tu nombre'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 160 then raise exception 'El email no es válido'; end if;
  -- Freno general ante envíos masivos
  if (select count(*) from solicitudes_registro where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Recibimos muchas solicitudes en este momento. Probá de nuevo en un rato.';
  end if;
  if exists (select 1 from perfiles where lower(email) = v_email)
     or exists (select 1 from auth.users where lower(email) = v_email)
     or exists (select 1 from solicitudes_registro where lower(email) = v_email and estado = 'pendiente') then
    return true;
  end if;
  insert into solicitudes_registro (nombre, email, telefono, empresa, cuit, localidad, tipo, distribuidor_mencionado, mensaje)
  values (left(trim(p_nombre), 120), v_email, left(nullif(trim(p_telefono), ''), 40), left(nullif(trim(p_empresa), ''), 160),
          left(nullif(trim(p_cuit), ''), 20), left(nullif(trim(p_localidad), ''), 120),
          case when p_tipo in ('distribuidor','cliente') then p_tipo else 'otro' end,
          left(nullif(trim(p_distribuidor), ''), 160), left(nullif(trim(p_mensaje), ''), 1000));
  return true;
end $$;

-- Aviso por email a todos los administradores
create or replace function aviso_solicitud_registro() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tipo text := case new.tipo when 'distribuidor' then 'Quiere ser distribuidor'
                                    when 'cliente' then 'Es cliente de un distribuidor' else 'Otro' end;
begin
  perform encolar_aviso('registro_solicitado', new.id, (select coalesce(array_agg(id), '{}') from perfiles where activo and rol = 'admin'),
    'Solicitud de acceso · ' || new.nombre, new.nombre || ' pidió acceso a la app',
    '<p><b>' || html_esc(new.nombre) || '</b> (' || html_esc(new.email) || ')'
      || coalesce(' · ' || html_esc(new.telefono), '') || '</p>'
      || '<p>' || v_tipo || coalesce(' · ' || html_esc(new.empresa), '') || coalesce(' · CUIT ' || html_esc(new.cuit), '')
      || coalesce(' · ' || html_esc(new.localidad), '') || '</p>'
      || coalesce('<p>Distribuidor que mencionó: ' || html_esc(new.distribuidor_mencionado) || '</p>', '')
      || coalesce('<p><b>Mensaje:</b> ' || html_esc(new.mensaje) || '</p>', '')
      || '<p>Aprobala (creando el usuario) o descartala desde Usuarios.</p>',
    '/usuarios', 'Ir a Usuarios');
  return null;
end $$;
drop trigger if exists t_aviso_solicitud_registro on solicitudes_registro;
create constraint trigger t_aviso_solicitud_registro after insert on solicitudes_registro
  deferrable initially deferred for each row execute function aviso_solicitud_registro();

revoke execute on function antes_solicitud_registro(), aviso_solicitud_registro(),
  registrar_solicitud_registro(text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function registrar_solicitud_registro(text, text, text, text, text, text, text, text, text) to service_role;
  end if;
end $$;
