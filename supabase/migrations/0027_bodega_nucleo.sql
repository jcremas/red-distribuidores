-- =====================================================================
-- 0027 · Bodega: núcleo (fase 1 del plan)
--   Roles nuevos: enologo (carga y confirma) y operario_bodega (registra, queda
--   pendiente). Establecimientos > sectores > vasijas; lotes de vino con
--   composición y genealogía; movimientos de vino con ítems firmados (litros
--   que salen < 0, que entran > 0). El saldo de cada lote en cada vasija es la
--   suma de los ítems de movimientos confirmados: no hay saldos guardados que
--   se puedan desincronizar.
--   Los movimientos se escriben SOLO con registrar_movimiento_vino(),
--   confirmar_movimiento_vino() y anular_movimiento_vino(). Un confirmado no se
--   borra: se anula con un contramovimiento.
--   Vino de terceros (elaboración para un productor): el lote queda a nombre del
--   productor (propietario_id → proveedores). Nunca se mezclan dueños.
-- Aditiva: la versión anterior de la app sigue funcionando (no ve estas tablas).
-- En producción los valores del enum se agregan antes, en un paso aparte.
-- =====================================================================

alter type rol_usuario add value if not exists 'enologo';
alter type rol_usuario add value if not exists 'operario_bodega';

-- ---------------------------------------------------------------------
-- Quién ve y quién opera
-- ---------------------------------------------------------------------
create or replace function ve_bodega() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol::text in ('admin','vendedor','enologo','operario_bodega')
                   from perfiles where id = auth.uid() and activo), false)
$$;

create or replace function opera_bodega() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol::text in ('admin','enologo','operario_bodega')
                   from perfiles where id = auth.uid() and activo), false)
$$;

create or replace function es_enologo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol::text in ('admin','enologo')
                   from perfiles where id = auth.uid() and activo), false)
$$;

-- El enólogo no lee proveedores ni perfiles: estas funciones le dan solo el nombre.
create or replace function nombre_propietario(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when p is null then 'Bodega'
              when ve_bodega() then (select razon_social from proveedores where id = p)
         end
$$;

create or replace function nombre_perfil(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when ve_bodega() then (select nombre from perfiles where id = p) end
$$;

create or replace function propietarios_bodega()
returns table (id uuid, nombre text)
language sql stable security definer set search_path = public as $$
  select p.id, p.razon_social from proveedores p
  where p.activo and ve_bodega()
  order by p.razon_social
$$;

-- ---------------------------------------------------------------------
-- Dónde está el vino
-- ---------------------------------------------------------------------
create table if not exists establecimientos (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (btrim(nombre) <> ''),
  tipo            text not null default 'propio' check (tipo in ('propio','tercero')),
  inscripcion_inv text,
  domicilio       text,
  localidad       text,
  provincia       text,
  proveedor_id    uuid references proveedores(id),   -- si es de un tercero (bodega donde guardamos vino)
  notas           text,
  activo          boolean not null default true,
  created_at      timestamptz not null default now()
);
create unique index if not exists establecimientos_nombre on establecimientos (lower(btrim(nombre)));

create table if not exists sectores (
  id                uuid primary key default gen_random_uuid(),
  establecimiento_id uuid not null references establecimientos(id),
  nombre            text not null check (btrim(nombre) <> ''),
  orden             int not null default 0,
  activo            boolean not null default true,
  created_at        timestamptz not null default now()
);
create unique index if not exists sectores_nombre on sectores (establecimiento_id, lower(btrim(nombre)));

create table if not exists vasijas (
  id                  uuid primary key default gen_random_uuid(),
  codigo              text not null check (btrim(codigo) <> ''),
  sector_id           uuid not null references sectores(id),
  tipo                text not null default 'tanque'
                        check (tipo in ('pileta','tanque','barrica','huevo','bin','cisterna','otro')),
  material            text,          -- acero, hormigón, epoxi, roble...
  revestimiento       text,
  capacidad_l         numeric(12,2) not null check (capacidad_l > 0),
  control_temperatura boolean not null default false,
  tabla_aforo         jsonb,         -- [{cm, litros}] para piletas sin caudalímetro
  estado              text not null default 'operativa'
                        check (estado in ('operativa','en_limpieza','en_reparacion','fuera_servicio')),
  limpia              boolean not null default true,
  grupo               text,          -- p. ej. "Barricas francesas 2024"
  tonelero            text,
  roble_origen        text,
  tostado             text,
  anio                int check (anio is null or anio between 1900 and 2100),
  usos                int not null default 0 check (usos >= 0),
  orden               int not null default 0,
  qr                  uuid not null default gen_random_uuid(),
  notas               text,
  activo              boolean not null default true,
  created_at          timestamptz not null default now()
);
create unique index if not exists vasijas_codigo on vasijas (lower(btrim(codigo)));
create unique index if not exists vasijas_qr on vasijas (qr);
create index if not exists vasijas_sector on vasijas (sector_id);

-- ---------------------------------------------------------------------
-- Qué vino es
-- ---------------------------------------------------------------------
create sequence if not exists lotes_vino_nro;

create table if not exists lotes_vino (
  id             uuid primary key default gen_random_uuid(),
  codigo         text not null,
  nombre         text,
  tipo           text not null default 'origen' check (tipo in ('origen','sublote','corte')),
  genealogia_id  uuid,                                  -- raíz común de la familia (para trazar)
  lote_padre_id  uuid references lotes_vino(id),        -- en sublotes
  propietario_id uuid references proveedores(id),       -- null = de la bodega
  regimen        text not null default 'propio' check (regimen in ('propio','compra','terceros','granel')),
  estado         text not null default 'vino_nuevo'
                   check (estado in ('mosto','en_fermentacion','vino_nuevo','en_crianza','estabilizado','listo','agotado')),
  color          text check (color is null or color in ('tinto','blanco','rosado','naranjo')),
  tipificacion   text,
  notas          text,
  creado_por     uuid references perfiles(id) default auth.uid(),
  created_at     timestamptz not null default now(),
  constraint lote_terceros_tiene_dueno check ((regimen = 'terceros') = (propietario_id is not null))
);
create unique index if not exists lotes_vino_codigo on lotes_vino (lower(codigo));
create index if not exists lotes_vino_genealogia on lotes_vino (genealogia_id);

create table if not exists lote_composicion (
  id       uuid primary key default gen_random_uuid(),
  lote_id  uuid not null references lotes_vino(id) on delete cascade,
  varietal text not null check (btrim(varietal) <> ''),
  anada    int check (anada is null or anada between 1900 and 2100),
  origen   text,                                         -- zona / IG / finca (texto)
  pct      numeric(7,3) not null check (pct > 0 and pct <= 100)
);
create index if not exists lote_composicion_lote on lote_composicion (lote_id);

create table if not exists lote_padres (
  lote_id  uuid not null references lotes_vino(id) on delete cascade,
  padre_id uuid not null references lotes_vino(id),
  litros   numeric(12,2) not null check (litros > 0),
  primary key (lote_id, padre_id)
);

-- ---------------------------------------------------------------------
-- Qué le pasó al vino
-- ---------------------------------------------------------------------
create table if not exists movimientos_vino (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity,
  tipo             text not null check (tipo in ('saldo_inicial','ingreso','trasiego','corte','division',
                                                 'tratamiento','merma','ajuste','salida','anulacion')),
  estado           text not null default 'pendiente' check (estado in ('pendiente','confirmado','anulado')),
  fecha_efecto     date not null default current_date,
  id_cliente       text,                 -- para reintentos sin duplicar (carga desde el celular)
  merma_tipo       text check (merma_tipo is null or merma_tipo in ('evaporacion','borras','derrame','analisis','filtrado','otro')),
  motivo           text,
  notas            text,
  detalle          jsonb not null default '{}'::jsonb,   -- tratamiento: producto, dosis, etc.
  permite_mezcla   boolean not null default false,
  anula_a          uuid references movimientos_vino(id),
  anulado_por_mov  uuid references movimientos_vino(id),
  creado_por       uuid references perfiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  confirmado_por   uuid references perfiles(id),
  confirmado_en    timestamptz,
  anulado_por      uuid references perfiles(id),
  anulado_en       timestamptz,
  motivo_anulacion text
);
create unique index if not exists movimientos_vino_id_cliente on movimientos_vino (id_cliente) where id_cliente is not null;
create unique index if not exists movimientos_vino_numero on movimientos_vino (numero);
create index if not exists movimientos_vino_estado on movimientos_vino (estado);

create table if not exists movimiento_vino_items (
  id            uuid primary key default gen_random_uuid(),
  movimiento_id uuid not null references movimientos_vino(id) on delete cascade,
  lote_id       uuid not null references lotes_vino(id),
  vasija_id     uuid not null references vasijas(id),
  litros        numeric(12,2) not null
);
create index if not exists mov_vino_items_mov on movimiento_vino_items (movimiento_id);
create index if not exists mov_vino_items_lote_vasija on movimiento_vino_items (lote_id, vasija_id);
create index if not exists mov_vino_items_vasija on movimiento_vino_items (vasija_id);

-- ---------------------------------------------------------------------
-- Normalización
-- ---------------------------------------------------------------------
create or replace function antes_bodega_nombre() returns trigger
language plpgsql set search_path = public as $$
begin
  new.nombre := btrim(new.nombre);
  return new;
end $$;
drop trigger if exists t_antes_establecimiento on establecimientos;
create trigger t_antes_establecimiento before insert or update on establecimientos
  for each row execute function antes_bodega_nombre();
drop trigger if exists t_antes_sector on sectores;
create trigger t_antes_sector before insert or update on sectores
  for each row execute function antes_bodega_nombre();

create or replace function antes_vasija() returns trigger
language plpgsql set search_path = public as $$
begin
  new.codigo := upper(btrim(new.codigo));
  if tg_op = 'UPDATE' and new.qr is distinct from old.qr then new.qr := old.qr; end if;
  if tg_op = 'UPDATE' and new.capacidad_l < old.capacidad_l then
    if coalesce((select sum(i.litros) from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
                 where i.vasija_id = new.id and m.estado = 'confirmado'), 0) > new.capacidad_l then
      raise exception 'La vasija % tiene más vino que la nueva capacidad', new.codigo;
    end if;
  end if;
  if tg_op = 'UPDATE' and not new.activo and old.activo then
    if coalesce((select sum(i.litros) from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
                 where i.vasija_id = new.id and m.estado = 'confirmado'), 0) <> 0 then
      raise exception 'No se puede dar de baja la vasija % con vino adentro', new.codigo;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists t_antes_vasija on vasijas;
create trigger t_antes_vasija before insert or update on vasijas
  for each row execute function antes_vasija();

create or replace function antes_lote_vino() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.codigo is null or btrim(new.codigo) = '' then
      new.codigo := 'L' || to_char(current_date, 'YY') || '-' || lpad(nextval('lotes_vino_nro')::text, 4, '0');
    end if;
    new.genealogia_id := coalesce(new.genealogia_id, new.id);
  else
    -- lo que define al vino no se cambia a mano (lo cambia un movimiento o la fase 1B)
    new.codigo := old.codigo; new.tipo := old.tipo; new.genealogia_id := old.genealogia_id;
    new.lote_padre_id := old.lote_padre_id; new.propietario_id := old.propietario_id;
    new.regimen := old.regimen; new.creado_por := old.creado_por; new.created_at := old.created_at;
  end if;
  new.codigo := upper(btrim(new.codigo));
  new.nombre := nullif(btrim(new.nombre), '');
  return new;
end $$;
drop trigger if exists t_antes_lote_vino on lotes_vino;
create trigger t_antes_lote_vino before insert or update on lotes_vino
  for each row execute function antes_lote_vino();

-- ---------------------------------------------------------------------
-- Seguridad
-- ---------------------------------------------------------------------
alter table establecimientos enable row level security;
alter table sectores enable row level security;
alter table vasijas enable row level security;
alter table lotes_vino enable row level security;
alter table lote_composicion enable row level security;
alter table lote_padres enable row level security;
alter table movimientos_vino enable row level security;
alter table movimiento_vino_items enable row level security;

create policy lee on establecimientos for select to authenticated using (ve_bodega());
create policy enologo_alta on establecimientos for insert to authenticated with check (es_enologo());
create policy enologo_edita on establecimientos for update to authenticated using (es_enologo()) with check (es_enologo());

create policy lee on sectores for select to authenticated using (ve_bodega());
create policy enologo_alta on sectores for insert to authenticated with check (es_enologo());
create policy enologo_edita on sectores for update to authenticated using (es_enologo()) with check (es_enologo());

create policy lee on vasijas for select to authenticated using (ve_bodega());
create policy enologo_alta on vasijas for insert to authenticated with check (es_enologo());
create policy enologo_edita on vasijas for update to authenticated using (es_enologo()) with check (es_enologo());

create policy lee on lotes_vino for select to authenticated using (ve_bodega());
create policy enologo_edita on lotes_vino for update to authenticated using (es_enologo()) with check (es_enologo());

create policy lee on lote_composicion for select to authenticated using (ve_bodega());
create policy enologo_alta on lote_composicion for insert to authenticated with check (es_enologo());
create policy enologo_edita on lote_composicion for update to authenticated using (es_enologo()) with check (es_enologo());
create policy enologo_borra on lote_composicion for delete to authenticated using (es_enologo());

create policy lee on lote_padres for select to authenticated using (ve_bodega());
create policy lee on movimientos_vino for select to authenticated using (ve_bodega());
create policy lee on movimiento_vino_items for select to authenticated using (ve_bodega());

revoke all on establecimientos, sectores, vasijas, lotes_vino, lote_composicion, lote_padres,
  movimientos_vino, movimiento_vino_items from anon, authenticated;
revoke all on sequence lotes_vino_nro from anon, authenticated;
grant select, insert, update on establecimientos, sectores, vasijas to authenticated;
grant select on lotes_vino, lote_padres, movimientos_vino, movimiento_vino_items to authenticated;
grant update (nombre, estado, tipificacion, notas, color) on lotes_vino to authenticated;
grant select, insert, update, delete on lote_composicion to authenticated;

-- ---------------------------------------------------------------------
-- Saldos
--   saldo      = litros confirmados del lote en la vasija
--   reservado  = litros que salen en movimientos pendientes
--   disponible = saldo − reservado
-- ---------------------------------------------------------------------
create or replace view v_existencias with (security_invoker = on) as
select i.lote_id, i.vasija_id,
       coalesce(sum(i.litros) filter (where m.estado = 'confirmado'), 0) as saldo,
       coalesce(-sum(i.litros) filter (where m.estado = 'pendiente' and i.litros < 0), 0) as reservado,
       coalesce(sum(i.litros) filter (where m.estado = 'confirmado'), 0)
         - coalesce(-sum(i.litros) filter (where m.estado = 'pendiente' and i.litros < 0), 0) as disponible
from movimiento_vino_items i
join movimientos_vino m on m.id = i.movimiento_id
where m.estado in ('confirmado','pendiente')
group by i.lote_id, i.vasija_id
having coalesce(sum(i.litros) filter (where m.estado = 'confirmado'), 0) <> 0
    or coalesce(sum(i.litros) filter (where m.estado = 'pendiente' and i.litros < 0), 0) <> 0;

create or replace view v_vasijas with (security_invoker = on) as
select v.id, v.codigo, v.tipo, v.material, v.capacidad_l, v.estado, v.limpia, v.grupo, v.orden,
       v.control_temperatura, v.activo, v.qr, v.anio, v.usos, v.tonelero, v.tostado, v.notas,
       v.sector_id, s.nombre as sector, s.orden as sector_orden,
       e.id as establecimiento_id, e.nombre as establecimiento,
       coalesce(x.litros, 0) as litros,
       round(coalesce(x.litros, 0) * 100 / v.capacidad_l, 1) as ocupacion_pct,
       coalesce(x.reservado, 0) as reservado,
       x.lotes, x.lote_id, x.lote_codigo, x.lote_nombre, x.lote_estado, x.lote_color, x.propietario
from vasijas v
join sectores s on s.id = v.sector_id
join establecimientos e on e.id = s.establecimiento_id
left join lateral (
  select sum(ex.saldo) as litros, sum(ex.reservado) as reservado,
         count(*) filter (where ex.saldo > 0) as lotes,
         (array_agg(l.id order by ex.saldo desc))[1] as lote_id,
         string_agg(l.codigo, ' + ' order by ex.saldo desc) filter (where ex.saldo > 0) as lote_codigo,
         (array_agg(l.nombre order by ex.saldo desc))[1] as lote_nombre,
         (array_agg(l.estado order by ex.saldo desc))[1] as lote_estado,
         (array_agg(l.color order by ex.saldo desc))[1] as lote_color,
         nombre_propietario((array_agg(l.propietario_id order by ex.saldo desc))[1]) as propietario
  from v_existencias ex join lotes_vino l on l.id = ex.lote_id
  where ex.vasija_id = v.id
) x on true;

create or replace view v_lotes with (security_invoker = on) as
select l.id, l.codigo, l.nombre, l.tipo, l.regimen, l.estado, l.color, l.tipificacion, l.notas,
       l.genealogia_id, l.lote_padre_id, l.propietario_id, nombre_propietario(l.propietario_id) as propietario,
       l.created_at,
       coalesce(x.litros, 0) as litros, coalesce(x.reservado, 0) as reservado, coalesce(x.vasijas, 0) as vasijas,
       x.vasijas_codigos,
       (select string_agg(c.varietal || coalesce(' ' || c.anada, '') || ' ' || trim(to_char(c.pct, 'FM990.0')) || '%',
                          ' · ' order by c.pct desc)
          from lote_composicion c where c.lote_id = l.id) as composicion
from lotes_vino l
left join lateral (
  select sum(ex.saldo) as litros, sum(ex.reservado) as reservado, count(*) filter (where ex.saldo > 0) as vasijas,
         string_agg(v.codigo, ', ' order by v.codigo) filter (where ex.saldo > 0) as vasijas_codigos
  from v_existencias ex join vasijas v on v.id = ex.vasija_id
  where ex.lote_id = l.id
) x on true;

create or replace view v_movimientos_vino with (security_invoker = on) as
select m.id, m.numero, m.tipo, m.estado, m.fecha_efecto, m.merma_tipo, m.motivo, m.notas, m.detalle,
       m.permite_mezcla, m.anula_a, m.anulado_por_mov, m.created_at, m.confirmado_en, m.anulado_en, m.motivo_anulacion,
       m.creado_por, nombre_perfil(m.creado_por) as creado_por_nombre,
       nombre_perfil(m.confirmado_por) as confirmado_por_nombre,
       (select sum(i.litros) from movimiento_vino_items i where i.movimiento_id = m.id and i.litros > 0) as litros_entran,
       (select -sum(i.litros) from movimiento_vino_items i where i.movimiento_id = m.id and i.litros < 0) as litros_salen,
       (select string_agg(distinct l.codigo, ', ') from movimiento_vino_items i join lotes_vino l on l.id = i.lote_id
         where i.movimiento_id = m.id) as lotes,
       (select string_agg(v.codigo || ' ' || case when i.litros > 0 then '+' else '' end || trim(to_char(i.litros, 'FM999999990.##')),
                          ', ' order by i.litros, v.codigo)
          from movimiento_vino_items i join vasijas v on v.id = i.vasija_id where i.movimiento_id = m.id) as resumen
from movimientos_vino m;

grant select on v_existencias, v_vasijas, v_lotes, v_movimientos_vino to authenticated;
revoke all on v_existencias, v_vasijas, v_lotes, v_movimientos_vino from anon;

-- ---------------------------------------------------------------------
-- Controles al confirmar: saldo, capacidad, estado, mezcla y dueños
-- ---------------------------------------------------------------------
create or replace function _controlar_movimiento_vino(p_mov uuid, p_confirmar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare m movimientos_vino%rowtype; r record;
begin
  select * into m from movimientos_vino where id = p_mov;

  -- 1) bloqueo de las vasijas involucradas (orden fijo, sin deadlocks)
  perform 1 from vasijas where id in (select vasija_id from movimiento_vino_items where movimiento_id = p_mov)
   order by id for update;

  -- 2) lo que sale tiene que estar disponible (saldo − reservado por otros pendientes)
  for r in
    select i.lote_id, i.vasija_id, -sum(i.litros) as sale, l.codigo, v.codigo as vasija
    from movimiento_vino_items i join lotes_vino l on l.id = i.lote_id join vasijas v on v.id = i.vasija_id
    where i.movimiento_id = p_mov group by i.lote_id, i.vasija_id, l.codigo, v.codigo having sum(i.litros) < 0
  loop
    if r.sale > (
      select coalesce(sum(i.litros) filter (where mm.estado = 'confirmado'), 0)
           + coalesce(sum(i.litros) filter (where mm.estado = 'pendiente' and i.litros < 0 and mm.id <> p_mov), 0)
      from movimiento_vino_items i join movimientos_vino mm on mm.id = i.movimiento_id
      where i.lote_id = r.lote_id and i.vasija_id = r.vasija_id and mm.id <> p_mov
    ) then
      raise exception 'No hay % L disponibles del lote % en la vasija % (revisá saldo y pendientes)', r.sale, r.codigo, r.vasija;
    end if;
  end loop;

  -- 3) a dónde entra vino: vasija activa y operativa
  for r in
    select distinct v.codigo, v.estado, v.activo from movimiento_vino_items i join vasijas v on v.id = i.vasija_id
    where i.movimiento_id = p_mov and i.litros > 0
  loop
    if not r.activo or r.estado <> 'operativa' then
      raise exception 'La vasija % no está operativa (%)', r.codigo, r.estado;
    end if;
  end loop;

  if not p_confirmar then
    -- pendiente: que entre en la vasija contando lo que ya viene en camino
    for r in
      select v.id, v.codigo, v.capacidad_l from vasijas v
      where v.id in (select vasija_id from movimiento_vino_items where movimiento_id = p_mov and litros > 0)
    loop
      if (select coalesce(sum(i.litros) filter (where mm.estado = 'confirmado'), 0)
               + coalesce(sum(i.litros) filter (where mm.estado = 'pendiente' and i.litros > 0), 0)
          from movimiento_vino_items i join movimientos_vino mm on mm.id = i.movimiento_id
          where i.vasija_id = r.id) > r.capacidad_l then
        raise exception 'La vasija % no tiene lugar (capacidad % L, contando pendientes)', r.codigo, r.capacidad_l;
      end if;
    end loop;
    return;
  end if;

  -- 4) se aplica y se mira cómo quedan las vasijas
  update movimientos_vino set estado = 'confirmado', confirmado_por = auth.uid(), confirmado_en = now() where id = p_mov;

  for r in
    select v.id, v.codigo, v.capacidad_l,
           sum(ex.saldo) as litros,
           count(*) filter (where ex.saldo > 0) as lotes,
           count(distinct coalesce(l.propietario_id::text, 'bodega')) filter (where ex.saldo > 0) as duenos,
           bool_or(ex.saldo < 0) as negativo
    from vasijas v
    join lateral (
      select i.lote_id, sum(i.litros) as saldo
      from movimiento_vino_items i join movimientos_vino mm on mm.id = i.movimiento_id
      where i.vasija_id = v.id and mm.estado = 'confirmado' group by i.lote_id
    ) ex on true
    join lotes_vino l on l.id = ex.lote_id
    where v.id in (select vasija_id from movimiento_vino_items where movimiento_id = p_mov)
    group by v.id, v.codigo, v.capacidad_l
  loop
    if r.negativo then
      raise exception 'La vasija % quedaría con saldo negativo', r.codigo;
    end if;
    if r.litros > r.capacidad_l then
      raise exception 'La vasija % no tiene lugar: quedaría con % L y su capacidad es % L', r.codigo, r.litros, r.capacidad_l;
    end if;
    if r.duenos > 1 then
      raise exception 'En la vasija % quedaría vino de dueños distintos: eso nunca se mezcla', r.codigo;
    end if;
    if r.lotes > 1 and not m.permite_mezcla then
      raise exception 'En la vasija % quedarían dos lotes juntos. Si es a propósito, hacé un corte (o que el enólogo marque "permite mezcla")', r.codigo;
    end if;
  end loop;

  -- 5) al recibir vino la vasija deja de estar "limpia"
  update vasijas set limpia = false
   where limpia and id in (select vasija_id from movimiento_vino_items where movimiento_id = p_mov and litros > 0);
end $$;

-- ---------------------------------------------------------------------
-- Registrar un movimiento
--   p = { tipo, fecha_efecto?, id_cliente?, merma_tipo?, motivo?, notas?, detalle?,
--         permite_mezcla?, nuevo_lote?: {nombre, regimen, propietario_id, color, estado,
--         composicion: [{varietal, anada, origen, pct}]},
--         items: [{lote_id | lote:"nuevo", vasija_id, litros}] }
--   El operario registra y queda pendiente; el enólogo puede confirmar en el acto.
-- ---------------------------------------------------------------------
create or replace function registrar_movimiento_vino(p jsonb, p_confirmar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_tipo text := p->>'tipo';
  v_mov movimientos_vino%rowtype;
  v_nuevo uuid; v_nl jsonb := p->'nuevo_lote';
  v_regimen text; v_dueno uuid; v_dueno_txt text; v_padre uuid; v_gen uuid;
  it jsonb; v_lote uuid; v_litros numeric; v_n int;
  v_sale numeric; v_entra numeric; v_fuentes int; v_suma_pct numeric;
begin
  if not opera_bodega() then raise exception 'Sin permiso para registrar movimientos de vino'; end if;
  if v_tipo is null or v_tipo not in ('saldo_inicial','ingreso','trasiego','corte','division','tratamiento','merma','ajuste','salida') then
    raise exception 'Tipo de movimiento inválido';
  end if;
  if v_tipo in ('saldo_inicial','ajuste') and not es_enologo() then
    raise exception 'Solo el enólogo carga saldos iniciales y ajustes';
  end if;
  if p_confirmar and not es_enologo() then p_confirmar := false; end if;
  if v_tipo = 'merma' and coalesce(p->>'merma_tipo', '') = '' then raise exception 'Indicá el tipo de merma'; end if;
  if v_tipo in ('ajuste','salida') and coalesce(btrim(p->>'motivo'), '') = '' then raise exception 'Indicá el motivo'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then
    raise exception 'El movimiento no tiene renglones';
  end if;

  -- reintento del mismo movimiento (p. ej. el celular volvió a mandar)
  if nullif(p->>'id_cliente', '') is not null then
    select * into v_mov from movimientos_vino where id_cliente = p->>'id_cliente';
    if found then
      if v_mov.creado_por is distinct from auth.uid() then raise exception 'Identificador de carga repetido'; end if;
      return jsonb_build_object('id', v_mov.id, 'numero', v_mov.numero, 'estado', v_mov.estado, 'repetido', true);
    end if;
  end if;

  insert into movimientos_vino (tipo, fecha_efecto, id_cliente, merma_tipo, motivo, notas, detalle, permite_mezcla)
  values (v_tipo, coalesce((p->>'fecha_efecto')::date, current_date), nullif(p->>'id_cliente', ''),
          nullif(p->>'merma_tipo', ''), nullif(btrim(p->>'motivo'), ''), nullif(btrim(p->>'notas'), ''),
          coalesce(p->'detalle', '{}'::jsonb),
          coalesce((p->>'permite_mezcla')::boolean, false) and es_enologo())
  returning * into v_mov;

  -- ítems de lotes existentes
  for it in select * from jsonb_array_elements(p->'items') loop
    v_litros := (it->>'litros')::numeric;
    if v_litros is null then raise exception 'Falta la cantidad de litros'; end if;
    if it->>'vasija_id' is null then raise exception 'Falta la vasija'; end if;
    if v_tipo = 'tratamiento' and v_litros <> 0 then raise exception 'Un tratamiento no mueve litros (cargá 0)'; end if;
    if v_tipo <> 'tratamiento' and v_litros = 0 then raise exception 'Hay un renglón con 0 litros'; end if;
    if v_tipo in ('saldo_inicial','ingreso') and v_litros < 0 then raise exception 'En un ingreso los litros son positivos'; end if;
    if v_tipo in ('merma','salida') and v_litros > 0 then raise exception 'En una % los litros salen (negativos)', v_tipo; end if;
    if not exists (select 1 from vasijas where id = (it->>'vasija_id')::uuid) then raise exception 'La vasija no existe'; end if;
    if it->>'lote' = 'nuevo' then continue; end if;
    v_lote := (it->>'lote_id')::uuid;
    if v_lote is null or not exists (select 1 from lotes_vino where id = v_lote) then raise exception 'El lote no existe'; end if;
    insert into movimiento_vino_items (movimiento_id, lote_id, vasija_id, litros)
    values (v_mov.id, v_lote, (it->>'vasija_id')::uuid, v_litros);
  end loop;

  -- reglas por tipo (sobre lotes existentes)
  select coalesce(-sum(litros) filter (where litros < 0), 0), count(distinct lote_id) filter (where litros < 0)
    into v_sale, v_fuentes from movimiento_vino_items where movimiento_id = v_mov.id;

  if v_tipo = 'trasiego' then
    if exists (select 1 from movimiento_vino_items where movimiento_id = v_mov.id group by lote_id having sum(litros) <> 0) then
      raise exception 'En un trasiego cada lote sale y entra por los mismos litros (las pérdidas van como merma)';
    end if;
    if v_sale = 0 then raise exception 'El trasiego no mueve vino'; end if;
  end if;
  if v_tipo in ('corte','division') then
    if exists (select 1 from movimiento_vino_items where movimiento_id = v_mov.id and litros > 0) then
      raise exception 'En un % el vino entra solo al lote nuevo', v_tipo;
    end if;
    if v_tipo = 'corte' and v_fuentes < 2 then raise exception 'Un corte necesita al menos dos lotes de origen'; end if;
    if v_tipo = 'division' and v_fuentes <> 1 then raise exception 'Una división parte de un solo lote'; end if;
    select count(distinct coalesce(l.propietario_id::text, 'bodega')), min(l.propietario_id::text), min(l.regimen)
      into v_n, v_dueno_txt, v_regimen
      from movimiento_vino_items i join lotes_vino l on l.id = i.lote_id where i.movimiento_id = v_mov.id;
    if v_n > 1 then raise exception 'No se pueden cortar vinos de dueños distintos'; end if;
    v_dueno := v_dueno_txt::uuid;
  end if;

  -- lote nuevo (ingreso, saldo inicial, corte, división)
  if exists (select 1 from jsonb_array_elements(p->'items') e where e->>'lote' = 'nuevo') then
    if v_tipo not in ('saldo_inicial','ingreso','corte','division') then
      raise exception 'Un % no crea lotes', v_tipo;
    end if;
    if v_tipo in ('saldo_inicial','ingreso') then
      v_regimen := coalesce(nullif(v_nl->>'regimen', ''), 'propio');
      v_dueno := nullif(v_nl->>'propietario_id', '')::uuid;
      if v_dueno is not null and not exists (select 1 from proveedores where id = v_dueno) then
        raise exception 'El productor no existe';
      end if;
    elsif v_tipo = 'division' then
      select i.lote_id into v_padre from movimiento_vino_items i where i.movimiento_id = v_mov.id limit 1;
      select genealogia_id into v_gen from lotes_vino where id = v_padre;
    end if;

    insert into lotes_vino (nombre, tipo, genealogia_id, lote_padre_id, propietario_id, regimen, estado, color, tipificacion)
    values (nullif(v_nl->>'nombre', ''),
            case v_tipo when 'corte' then 'corte' when 'division' then 'sublote' else 'origen' end,
            v_gen, v_padre, v_dueno, v_regimen,
            coalesce(nullif(v_nl->>'estado', ''),
                     (select l.estado from lotes_vino l where l.id = v_padre), 'vino_nuevo'),
            coalesce(nullif(v_nl->>'color', ''), (select l.color from lotes_vino l where l.id = v_padre)),
            nullif(v_nl->>'tipificacion', ''))
    returning id into v_nuevo;

    for it in select * from jsonb_array_elements(p->'items') e where e->>'lote' = 'nuevo' loop
      v_litros := (it->>'litros')::numeric;
      if v_litros <= 0 then raise exception 'Al lote nuevo el vino entra (litros positivos)'; end if;
      insert into movimiento_vino_items (movimiento_id, lote_id, vasija_id, litros)
      values (v_mov.id, v_nuevo, (it->>'vasija_id')::uuid, v_litros);
    end loop;

    if v_tipo in ('corte','division') then
      select coalesce(sum(litros), 0) into v_entra from movimiento_vino_items where movimiento_id = v_mov.id and lote_id = v_nuevo;
      if v_entra <> v_sale then
        raise exception 'Entran % L al lote nuevo y salen % L de los orígenes: tienen que coincidir (las pérdidas van como merma)', v_entra, v_sale;
      end if;
      insert into lote_padres (lote_id, padre_id, litros)
      select v_nuevo, lote_id, -sum(litros) from movimiento_vino_items
      where movimiento_id = v_mov.id and litros < 0 group by lote_id;
      -- composición ponderada por litros
      insert into lote_composicion (lote_id, varietal, anada, origen, pct)
      select v_nuevo, c.varietal, c.anada, c.origen, round(sum(c.pct * lp.litros) / v_sale, 3)
      from lote_padres lp join lote_composicion c on c.lote_id = lp.padre_id
      where lp.lote_id = v_nuevo
      group by c.varietal, c.anada, c.origen;
    else
      for it in select * from jsonb_array_elements(coalesce(v_nl->'composicion', '[]'::jsonb)) loop
        if coalesce(btrim(it->>'varietal'), '') = '' then continue; end if;
        insert into lote_composicion (lote_id, varietal, anada, origen, pct)
        values (v_nuevo, btrim(it->>'varietal'), nullif(it->>'anada', '')::int, nullif(btrim(it->>'origen'), ''),
                (it->>'pct')::numeric);
      end loop;
      select sum(pct) into v_suma_pct from lote_composicion where lote_id = v_nuevo;
      if v_suma_pct is not null and abs(v_suma_pct - 100) > 0.5 then
        raise exception 'La composición suma % %%: tiene que sumar 100', v_suma_pct;
      end if;
    end if;
  elsif v_tipo in ('corte','division') then
    raise exception 'Un % tiene que crear el lote nuevo', v_tipo;
  elsif v_tipo in ('saldo_inicial','ingreso') and not exists (select 1 from movimiento_vino_items where movimiento_id = v_mov.id) then
    raise exception 'El ingreso no tiene renglones';
  end if;

  perform _controlar_movimiento_vino(v_mov.id, p_confirmar);
  select * into v_mov from movimientos_vino where id = v_mov.id;
  return jsonb_build_object('id', v_mov.id, 'numero', v_mov.numero, 'estado', v_mov.estado, 'lote_id', v_nuevo);
end $$;

create or replace function confirmar_movimiento_vino(p_mov uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m movimientos_vino%rowtype;
begin
  if not es_enologo() then raise exception 'Solo el enólogo confirma movimientos'; end if;
  select * into m from movimientos_vino where id = p_mov for update;
  if not found then raise exception 'El movimiento no existe'; end if;
  if m.estado <> 'pendiente' then raise exception 'El movimiento ya está %', m.estado; end if;
  perform _controlar_movimiento_vino(p_mov, true);
end $$;

-- Pendiente: pasa a 'anulado' (no cuenta). Confirmado: queda confirmado con anulado_por_mov y se
-- registra un contramovimiento 'anulacion' que lo compensa (si nada posterior tocó esos lotes).
create or replace function anular_movimiento_vino(p_mov uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = public as $$
declare m movimientos_vino%rowtype; v_contra uuid;
begin
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indicá el motivo de la anulación'; end if;
  select * into m from movimientos_vino where id = p_mov for update;
  if not found then raise exception 'El movimiento no existe'; end if;
  if not (es_enologo() or (opera_bodega() and m.estado = 'pendiente' and m.creado_por = auth.uid())) then
    raise exception 'Sin permiso para anular este movimiento';
  end if;
  if m.estado = 'anulado' or m.anulado_por_mov is not null then raise exception 'El movimiento ya está anulado'; end if;
  if m.tipo = 'anulacion' then raise exception 'Una anulación no se anula: registrá el movimiento de nuevo'; end if;

  if m.estado = 'pendiente' then
    update movimientos_vino set estado = 'anulado', anulado_por = auth.uid(), anulado_en = now(),
           motivo_anulacion = btrim(p_motivo) where id = p_mov;
    return null;
  end if;

  if exists (
    select 1 from movimiento_vino_items i join movimientos_vino mm on mm.id = i.movimiento_id
    where mm.numero > m.numero and mm.estado in ('confirmado','pendiente')
      and mm.anulado_por_mov is null and mm.anula_a is null      -- un par anulado + contramovimiento se compensa
      and i.lote_id in (select lote_id from movimiento_vino_items where movimiento_id = p_mov)
  ) then
    raise exception 'Hay movimientos posteriores sobre esos lotes: anulá primero los más nuevos';
  end if;

  insert into movimientos_vino (tipo, fecha_efecto, motivo, permite_mezcla, anula_a)
  values ('anulacion', current_date, btrim(p_motivo), true, p_mov) returning id into v_contra;
  insert into movimiento_vino_items (movimiento_id, lote_id, vasija_id, litros)
  select v_contra, lote_id, vasija_id, -litros from movimiento_vino_items where movimiento_id = p_mov and litros <> 0;
  if not exists (select 1 from movimiento_vino_items where movimiento_id = v_contra) then
    -- tratamiento: no hay litros que devolver
    update movimientos_vino set estado = 'confirmado', confirmado_por = auth.uid(), confirmado_en = now() where id = v_contra;
  else
    perform _controlar_movimiento_vino(v_contra, true);
  end if;
  -- el original sigue confirmado (sus litros cuentan) y el contramovimiento los devuelve
  update movimientos_vino set anulado_por = auth.uid(), anulado_en = now(),
         motivo_anulacion = btrim(p_motivo), anulado_por_mov = v_contra where id = p_mov;
  return v_contra;
end $$;

revoke execute on function ve_bodega(), opera_bodega(), es_enologo(), nombre_propietario(uuid), nombre_perfil(uuid),
  propietarios_bodega(), antes_bodega_nombre(), antes_vasija(), antes_lote_vino(),
  _controlar_movimiento_vino(uuid, boolean), registrar_movimiento_vino(jsonb, boolean),
  confirmar_movimiento_vino(uuid), anular_movimiento_vino(uuid, text) from public, anon, authenticated;
grant execute on function ve_bodega(), opera_bodega(), es_enologo(), nombre_propietario(uuid), nombre_perfil(uuid),
  propietarios_bodega(), registrar_movimiento_vino(jsonb, boolean),
  confirmar_movimiento_vino(uuid), anular_movimiento_vino(uuid, text) to authenticated;
