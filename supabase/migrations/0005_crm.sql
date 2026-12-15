-- =====================================================================
-- 0005 — CRM (solo equipo interno)
--  * Cuentas: prospectos de distribuidor, clientes directos y clientes de
--    la red (se pueden vincular a un distribuidor o a un cliente existente).
--  * Contactos de cada cuenta.
--  * Oportunidades por etapas (configurables) con historial de etapas.
--  * Actividades: lo que se hizo (llamada, visita, degustación...) y
--    tareas pendientes con fecha.
-- Migración aditiva: compatible con la versión anterior de la app.
-- =====================================================================

create type tipo_cuenta_crm    as enum ('prospecto_distribuidor','cliente_directo','cliente_red','distribuidor','otro');
create type tipo_etapa_crm     as enum ('abierta','ganada','perdida');
create type tipo_actividad_crm as enum ('llamada','reunion','visita','degustacion','muestra','email','whatsapp','propuesta','nota','otro');

create table crm_cuentas (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  tipo            tipo_cuenta_crm not null default 'cliente_directo',
  canal           canal_cliente,
  cuit            text,
  provincia       text,
  localidad       text,
  direccion       text,
  telefono        text,
  email           text,
  web             text,
  origen          text,                               -- feria, recomendación, web, Instagram...
  responsable_id  uuid references perfiles(id),
  distribuidor_id uuid unique references distribuidores(id),   -- si ya es (o se volvió) distribuidor
  cliente_id      uuid unique references clientes(id),         -- si es un cliente de la red
  notas           text,
  activo          boolean not null default true,
  created_by      uuid,
  created_at      timestamptz not null default now()
);

create table crm_contactos (
  id         uuid primary key default gen_random_uuid(),
  cuenta_id  uuid not null references crm_cuentas(id) on delete cascade,
  nombre     text not null,
  cargo      text,
  telefono   text,
  email      text,
  principal  boolean not null default false,
  notas      text,
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create index on crm_contactos (cuenta_id);

create table crm_etapas (
  id           uuid primary key default gen_random_uuid(),
  nombre       text not null unique,
  orden        int not null,
  tipo         tipo_etapa_crm not null default 'abierta',
  probabilidad int not null default 0 check (probabilidad between 0 and 100),
  activa       boolean not null default true
);
insert into crm_etapas (nombre, orden, tipo, probabilidad) values
  ('Nuevo',                 10, 'abierta', 10),
  ('Contactado',            20, 'abierta', 20),
  ('Degustación / muestra', 30, 'abierta', 40),
  ('Propuesta enviada',     40, 'abierta', 60),
  ('Negociación',           50, 'abierta', 80),
  ('Ganada',                90, 'ganada', 100),
  ('Perdida',               99, 'perdida', 0);

create table crm_oportunidades (
  id                    uuid primary key default gen_random_uuid(),
  numero                int generated always as identity,
  cuenta_id             uuid not null references crm_cuentas(id),
  contacto_id           uuid references crm_contactos(id) on delete set null,
  titulo                text not null,
  etapa_id              uuid not null references crm_etapas(id),
  responsable_id        uuid references perfiles(id),
  monto_estimado        numeric(14,2) check (monto_estimado >= 0),
  unidades_estimadas    int check (unidades_estimadas >= 0),
  fecha_cierre_estimada date,
  probabilidad          int check (probabilidad between 0 and 100),   -- null = la de la etapa
  motivo_perdida        text,
  cerrada_en            date,
  notas                 text,
  fecha_ultima_etapa    timestamptz not null default now(),
  created_by            uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index on crm_oportunidades (cuenta_id);
create index on crm_oportunidades (etapa_id);

create table crm_historial_etapas (
  id             uuid primary key default gen_random_uuid(),
  oportunidad_id uuid not null references crm_oportunidades(id) on delete cascade,
  etapa_id       uuid not null references crm_etapas(id),
  cambiado_por   uuid references perfiles(id),
  created_at     timestamptz not null default now()
);

create table crm_actividades (
  id             uuid primary key default gen_random_uuid(),
  cuenta_id      uuid not null references crm_cuentas(id) on delete cascade,
  oportunidad_id uuid references crm_oportunidades(id) on delete cascade,
  contacto_id    uuid references crm_contactos(id) on delete set null,
  tipo           tipo_actividad_crm not null default 'llamada',
  fecha          date not null default current_date,
  descripcion    text not null,
  pendiente      boolean not null default false,   -- true = tarea a hacer en "fecha"
  completada_en  timestamptz,
  responsable_id uuid references perfiles(id),
  created_by     uuid,
  created_at     timestamptz not null default now()
);
create index on crm_actividades (cuenta_id, fecha);
create index on crm_actividades (oportunidad_id);
create index on crm_actividades (pendiente, fecha) where pendiente;

-- ---------------------------------------------------------------------
-- LÓGICA
-- ---------------------------------------------------------------------
create or replace function antes_crm_cuenta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.responsable_id := coalesce(new.responsable_id, auth.uid());
  end if;
  if new.cliente_id is not null and new.tipo = 'cliente_directo' then new.tipo := 'cliente_red'; end if;
  return new;
end $$;
create trigger t_antes_crm_cuenta before insert or update on crm_cuentas
  for each row execute function antes_crm_cuenta();

-- Un contacto principal por cuenta
create or replace function despues_crm_contacto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.principal then
    update crm_contactos set principal = false where cuenta_id = new.cuenta_id and id <> new.id and principal;
  end if;
  return null;
end $$;
create trigger t_despues_crm_contacto after insert or update of principal on crm_contactos
  for each row execute function despues_crm_contacto();

create or replace function antes_crm_oportunidad() returns trigger
language plpgsql security definer set search_path = public as $$
declare e crm_etapas%rowtype;
begin
  select * into e from crm_etapas where id = new.etapa_id;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.responsable_id := coalesce(new.responsable_id, (select responsable_id from crm_cuentas where id = new.cuenta_id), auth.uid());
  end if;
  if new.contacto_id is not null and not exists (select 1 from crm_contactos where id = new.contacto_id and cuenta_id = new.cuenta_id) then
    raise exception 'El contacto no pertenece a esa cuenta.';
  end if;
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    new.fecha_ultima_etapa := now();
    if e.tipo = 'abierta' then
      new.cerrada_en := null;
      new.motivo_perdida := null;
    else
      new.cerrada_en := coalesce(new.cerrada_en, current_date);
    end if;
  end if;
  if e.tipo = 'perdida' and nullif(trim(new.motivo_perdida), '') is null then
    raise exception 'Indicá el motivo por el que se perdió la oportunidad.';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger t_antes_crm_oportunidad before insert or update on crm_oportunidades
  for each row execute function antes_crm_oportunidad();

create or replace function despues_crm_oportunidad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    insert into crm_historial_etapas (oportunidad_id, etapa_id, cambiado_por) values (new.id, new.etapa_id, auth.uid());
  end if;
  return null;
end $$;
create trigger t_despues_crm_oportunidad after insert or update on crm_oportunidades
  for each row execute function despues_crm_oportunidad();

create or replace function antes_crm_actividad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.responsable_id := coalesce(new.responsable_id, auth.uid());
  end if;
  if new.oportunidad_id is not null then
    select cuenta_id into new.cuenta_id from crm_oportunidades where id = new.oportunidad_id;
  end if;
  if new.pendiente then new.completada_en := null;
  elsif tg_op = 'UPDATE' and old.pendiente then new.completada_en := now();
  end if;
  return new;
end $$;
create trigger t_antes_crm_actividad before insert or update on crm_actividades
  for each row execute function antes_crm_actividad();

-- Crea (o devuelve) la cuenta CRM de un cliente de la red o de un distribuidor
create or replace function crm_cuenta_desde(p_cliente uuid default null, p_distribuidor uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if num_nonnulls(p_cliente, p_distribuidor) <> 1 then raise exception 'Indicá un cliente o un distribuidor.'; end if;
  if p_cliente is not null then
    select id into v_id from crm_cuentas where cliente_id = p_cliente;
    if v_id is null then
      insert into crm_cuentas (nombre, tipo, canal, cuit, provincia, localidad, direccion, telefono, email, origen, cliente_id, notas)
      select coalesce(c.nombre_fantasia, c.razon_social), 'cliente_red', c.canal, c.cuit, c.provincia, c.localidad, c.direccion,
             c.telefono, c.email, 'Cliente de ' || d.razon_social, c.id, c.notas
      from clientes c join distribuidores d on d.id = c.distribuidor_id where c.id = p_cliente
      returning id into v_id;
      if v_id is null then raise exception 'Cliente inexistente'; end if;
      insert into crm_contactos (cuenta_id, nombre, telefono, email, principal)
      select v_id, contacto, telefono, email, true from clientes where id = p_cliente and nullif(trim(contacto), '') is not null;
    end if;
  else
    select id into v_id from crm_cuentas where distribuidor_id = p_distribuidor;
    if v_id is null then
      insert into crm_cuentas (nombre, tipo, distribuidor_id, cuit, provincia, localidad, telefono, email, origen)
      select razon_social, 'distribuidor', id, cuit, provincia, localidad, telefono, email, 'Distribuidor oficial'
      from distribuidores where id = p_distribuidor
      returning id into v_id;
      if v_id is null then raise exception 'Distribuidor inexistente'; end if;
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- VISTAS
-- ---------------------------------------------------------------------
create view v_crm_oportunidades with (security_invoker = on) as
select o.*, c.nombre as cuenta, c.tipo as tipo_cuenta,
       e.nombre as etapa, e.orden as etapa_orden, e.tipo as estado,
       coalesce(o.probabilidad, e.probabilidad) as probabilidad_efectiva,
       round(coalesce(o.monto_estimado, 0) * coalesce(o.probabilidad, e.probabilidad) / 100.0, 2) as monto_ponderado,
       pr.nombre as responsable, ct.nombre as contacto,
       (current_date - o.fecha_ultima_etapa::date) as dias_en_etapa,
       (select max(a.fecha) from crm_actividades a where a.oportunidad_id = o.id and not a.pendiente) as ultima_actividad,
       (select min(a.fecha) from crm_actividades a where a.oportunidad_id = o.id and a.pendiente) as proxima_tarea
from crm_oportunidades o
join crm_cuentas c on c.id = o.cuenta_id
join crm_etapas e on e.id = o.etapa_id
left join perfiles pr on pr.id = o.responsable_id
left join crm_contactos ct on ct.id = o.contacto_id;

create view v_crm_cuentas with (security_invoker = on) as
select c.*, pr.nombre as responsable,
       (select count(*) from crm_contactos x where x.cuenta_id = c.id and x.activo)::int as contactos,
       (select x.nombre from crm_contactos x where x.cuenta_id = c.id and x.activo order by x.principal desc, x.created_at limit 1) as contacto_principal,
       (select count(*) from crm_oportunidades o join crm_etapas e on e.id = o.etapa_id where o.cuenta_id = c.id and e.tipo = 'abierta')::int as oportunidades_abiertas,
       (select coalesce(sum(o.monto_estimado), 0) from crm_oportunidades o join crm_etapas e on e.id = o.etapa_id where o.cuenta_id = c.id and e.tipo = 'abierta') as monto_abierto,
       (select max(a.fecha) from crm_actividades a where a.cuenta_id = c.id and not a.pendiente) as ultima_actividad,
       (select min(a.fecha) from crm_actividades a where a.cuenta_id = c.id and a.pendiente) as proxima_tarea
from crm_cuentas c
left join perfiles pr on pr.id = c.responsable_id;

create view v_crm_tareas with (security_invoker = on) as
select a.*, c.nombre as cuenta, o.titulo as oportunidad, ct.nombre as contacto, pr.nombre as responsable,
       a.fecha < current_date as vencida
from crm_actividades a
join crm_cuentas c on c.id = a.cuenta_id
left join crm_oportunidades o on o.id = a.oportunidad_id
left join crm_contactos ct on ct.id = a.contacto_id
left join perfiles pr on pr.id = a.responsable_id
where a.pendiente;

-- ---------------------------------------------------------------------
-- SEGURIDAD: solo equipo interno
-- ---------------------------------------------------------------------
alter table crm_cuentas          enable row level security;
alter table crm_contactos        enable row level security;
alter table crm_etapas           enable row level security;
alter table crm_oportunidades    enable row level security;
alter table crm_historial_etapas enable row level security;
alter table crm_actividades      enable row level security;

create policy interno_todo on crm_cuentas       for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on crm_contactos     for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on crm_oportunidades for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on crm_actividades   for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_lee  on crm_etapas        for select to authenticated using (es_interno());
create policy admin_edita  on crm_etapas        for all to authenticated using (es_admin()) with check (es_admin());
create policy interno_lee  on crm_historial_etapas for select to authenticated using (es_interno());

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, authenticated, public;
grant execute on function entregar_pedido(uuid, date, text), anular_venta(uuid), aprobar_devolucion(uuid),
  aprobar_conteo(uuid), ajustar_stock(uuid, uuid, modalidad_stock, int, text),
  crear_pedido(uuid, modalidad_stock, date, text, jsonb), registrar_venta(uuid, uuid, date, text, text, jsonb),
  crear_devolucion(uuid, date, text, jsonb), crear_conteo(uuid, date, text, jsonb), aumentar_lista(uuid, numeric, numeric),
  mi_rol(), es_interno(), es_admin(), mi_distribuidor(), puede_operar(), fmt_ars(numeric),
  costo_a_fecha(uuid, date),
  est_facturacion(date, date, text, uuid), est_roi_distribuidores(date, date),
  est_sellout(date, date, text, uuid), est_movimientos(date, date, uuid),
  registrar_comprobante(uuid, tipo_cc, date, text, numeric, date, text), etiqueta_medio(medio_pago),
  mover_deposito(uuid, text, date, jsonb, text, text, uuid), trasladar(uuid, uuid, date, jsonb, text),
  registrar_produccion(uuid, uuid, int, date, jsonb, text), anular_produccion(uuid),
  entregar_pedido_desde(uuid, date, text, uuid),
  registrar_comprobante_proveedor(uuid, tipo_cc_proveedor, date, text, numeric, date, text),
  costo_insumo_a_fecha(uuid, date), aplicar_costo_receta(uuid),
  crm_cuenta_desde(uuid, uuid)
  to authenticated;
