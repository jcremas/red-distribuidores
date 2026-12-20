-- =====================================================================
-- 0029 · Bodega: vendimia, recepción de uva y elaboración (fase 1B, parte 1)
--   acuerdos_uva          qué uva esperamos de cada productor en la campaña
--                         (compra = la uva pasa a ser nuestra; elaboracion = le
--                         elaboramos y el vino queda a su nombre). Sin precios:
--                         las liquidaciones son la parte 2.
--   recepciones_uva       cada pesada en báscula (bruto − tara = neto) con su
--                         muestra de recepción (°Brix, acidez, pH, sanidad).
--   encubar_uva()         uva → mosto → lote en una o varias vasijas: un
--                         movimiento 'ingreso' de siempre (mismos controles), con
--                         el lote propio o a nombre del productor. Se puede crear
--                         el lote o sumar a uno que está encubándose.
--   controles_fermentacion densidad, temperatura y labores (remontaje, delestage…)
--   resumen_vendimia()    el tablero de la campaña.
--   Estado de cada recepción: recibida → encubada (si el movimiento del encubado
--   se anula, vuelve a recibida) o anulada.
-- Aditiva: la versión anterior de la app no usa estas tablas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Acuerdos con productores
-- ---------------------------------------------------------------------
create table if not exists acuerdos_uva (
  id           uuid primary key default gen_random_uuid(),
  proveedor_id uuid not null references proveedores(id),
  campania     int not null check (campania between 2000 and 2100),
  tipo         text not null check (tipo in ('compra','elaboracion')),
  varietal     text,
  origen       text,
  kg_estimados numeric(12,1) check (kg_estimados is null or kg_estimados > 0),
  notas        text,
  activo       boolean not null default true,
  creado_por   uuid references perfiles(id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists acuerdos_uva_proveedor on acuerdos_uva (proveedor_id, campania);

-- ---------------------------------------------------------------------
-- Recepciones (pesadas)
-- ---------------------------------------------------------------------
create table if not exists recepciones_uva (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity,
  fecha            date not null default current_date,
  hora             time,
  campania         int not null,
  regimen          text not null check (regimen in ('propio','compra','terceros')),
  proveedor_id     uuid references proveedores(id),
  acuerdo_id       uuid references acuerdos_uva(id),
  varietal         text not null check (btrim(varietal) <> ''),
  origen           text,                                 -- zona / finca / cuartel (texto)
  comprobante      text,                                 -- ticket de báscula, remito, CIU
  transporte       text,                                 -- patente / transportista
  bruto_kg         numeric(12,1) not null check (bruto_kg > 0),
  tara_kg          numeric(12,1) not null default 0 check (tara_kg >= 0),
  neto_kg          numeric(12,1) generated always as (bruto_kg - tara_kg) stored,
  brix             numeric(5,2) check (brix is null or brix between 0 and 40),
  acidez           numeric(5,2) check (acidez is null or acidez between 0 and 30),   -- g/L (tartárico)
  ph               numeric(4,2) check (ph is null or ph between 2 and 5),
  sanidad          text check (sanidad is null or sanidad in ('buena','regular','mala')),
  temperatura      numeric(4,1) check (temperatura is null or temperatura between -5 and 50),
  observaciones    text,
  anulada          boolean not null default false,
  motivo_anulacion text,
  anulada_por      uuid references perfiles(id),
  anulada_en       timestamptz,
  creado_por       uuid references perfiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  constraint recepcion_neto_positivo check (bruto_kg > tara_kg),
  constraint recepcion_productor check ((regimen = 'propio') = (proveedor_id is null))
);
create unique index if not exists recepciones_uva_numero on recepciones_uva (numero);
create index if not exists recepciones_uva_campania on recepciones_uva (campania, fecha);
create index if not exists recepciones_uva_proveedor on recepciones_uva (proveedor_id);
create index if not exists recepciones_uva_acuerdo on recepciones_uva (acuerdo_id);

-- ---------------------------------------------------------------------
-- Encubados: qué recepciones fueron a qué lote
-- ---------------------------------------------------------------------
create table if not exists encubados (
  id            uuid primary key default gen_random_uuid(),
  numero        bigint generated always as identity,
  fecha         date not null default current_date,
  lote_id       uuid not null references lotes_vino(id),
  movimiento_id uuid not null references movimientos_vino(id),
  kg            numeric(12,1) not null check (kg > 0),
  litros        numeric(12,2) not null check (litros > 0),
  notas         text,
  creado_por    uuid references perfiles(id) default auth.uid(),
  created_at    timestamptz not null default now()
);
create unique index if not exists encubados_movimiento on encubados (movimiento_id);
create index if not exists encubados_lote on encubados (lote_id);

create table if not exists encubado_recepciones (
  encubado_id  uuid not null references encubados(id) on delete cascade,
  recepcion_id uuid not null references recepciones_uva(id),
  primary key (encubado_id, recepcion_id)
);
create index if not exists encubado_recepciones_recepcion on encubado_recepciones (recepcion_id);

-- ---------------------------------------------------------------------
-- Seguimiento de la fermentación
-- ---------------------------------------------------------------------
create table if not exists controles_fermentacion (
  id          uuid primary key default gen_random_uuid(),
  lote_id     uuid not null references lotes_vino(id),
  vasija_id   uuid references vasijas(id),
  fecha       timestamptz not null default now(),
  densidad    numeric(6,4) check (densidad is null or densidad between 0.95 and 1.2),
  temperatura numeric(4,1) check (temperatura is null or temperatura between -5 and 50),
  brix        numeric(5,2) check (brix is null or brix between -5 and 40),
  labor       text check (labor is null or labor in ('remontaje','delestage','bazuqueo','pigeage','inoculacion',
                                                     'agregado','descube','prensado','otro')),
  producto    text,
  dosis       text,
  notas       text,
  creado_por  uuid references perfiles(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  constraint control_con_dato check (densidad is not null or temperatura is not null or brix is not null
                                     or labor is not null or coalesce(btrim(notas), '') <> '')
);
create index if not exists controles_fermentacion_lote on controles_fermentacion (lote_id, fecha);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
create or replace function antes_acuerdo_uva() returns trigger
language plpgsql set search_path = public as $$
begin
  new.varietal := nullif(btrim(new.varietal), '');
  new.origen := nullif(btrim(new.origen), '');
  if tg_op = 'UPDATE' then
    new.creado_por := old.creado_por; new.created_at := old.created_at;
    if (new.proveedor_id, new.tipo, new.campania) is distinct from (old.proveedor_id, old.tipo, old.campania)
       and exists (select 1 from recepciones_uva where acuerdo_id = new.id and not anulada) then
      raise exception 'El acuerdo ya tiene uva recibida: no se cambia el productor, el tipo ni la campaña';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists t_antes_acuerdo_uva on acuerdos_uva;
create trigger t_antes_acuerdo_uva before insert or update on acuerdos_uva
  for each row execute function antes_acuerdo_uva();

create or replace function antes_recepcion_uva() returns trigger
language plpgsql set search_path = public as $$
declare a acuerdos_uva%rowtype;
begin
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(auth.uid(), new.creado_por);
    new.anulada := false; new.motivo_anulacion := null; new.anulada_por := null; new.anulada_en := null;
    new.campania := extract(year from new.fecha)::int;
    new.varietal := btrim(new.varietal);
    new.origen := nullif(btrim(new.origen), '');
    if new.acuerdo_id is not null then
      select * into a from acuerdos_uva where id = new.acuerdo_id;
      if not found then raise exception 'El acuerdo no existe'; end if;
      if a.proveedor_id is distinct from new.proveedor_id then
        raise exception 'El acuerdo es de otro productor';
      end if;
      if (a.tipo = 'compra' and new.regimen <> 'compra') or (a.tipo = 'elaboracion' and new.regimen <> 'terceros') then
        raise exception 'El acuerdo es de %: no coincide con el régimen de la recepción', a.tipo;
      end if;
      if a.campania <> new.campania then raise exception 'El acuerdo es de la campaña %', a.campania; end if;
    end if;
  else
    -- después de cargada solo cambian la muestra y las observaciones (o la anula anular_recepcion_uva)
    new.numero := old.numero; new.fecha := old.fecha; new.hora := old.hora; new.campania := old.campania;
    new.regimen := old.regimen; new.proveedor_id := old.proveedor_id; new.acuerdo_id := old.acuerdo_id;
    new.varietal := old.varietal; new.origen := old.origen; new.bruto_kg := old.bruto_kg; new.tara_kg := old.tara_kg;
    new.creado_por := old.creado_por; new.created_at := old.created_at;
    if coalesce(current_setting('bodega.anulando_recepcion', true), '') <> 'si' then
      new.anulada := old.anulada; new.motivo_anulacion := old.motivo_anulacion;
      new.anulada_por := old.anulada_por; new.anulada_en := old.anulada_en;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists t_antes_recepcion_uva on recepciones_uva;
create trigger t_antes_recepcion_uva before insert or update on recepciones_uva
  for each row execute function antes_recepcion_uva();

create or replace function antes_control_fermentacion() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.creado_por := coalesce(auth.uid(), new.creado_por); end if;
  new.producto := nullif(btrim(new.producto), '');
  new.dosis := nullif(btrim(new.dosis), '');
  new.notas := nullif(btrim(new.notas), '');
  return new;
end $$;
drop trigger if exists t_antes_control_fermentacion on controles_fermentacion;
create trigger t_antes_control_fermentacion before insert on controles_fermentacion
  for each row execute function antes_control_fermentacion();

-- El régimen de un lote lo cambia solo el encubado (propio + uva comprada = compra).
create or replace function antes_lote_vino() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.codigo is null or btrim(new.codigo) = '' then
      new.codigo := 'L' || to_char(current_date, 'YY') || '-' || lpad(nextval('lotes_vino_nro')::text, 4, '0');
    end if;
    new.genealogia_id := coalesce(new.genealogia_id, new.id);
  else
    if coalesce(current_setting('bodega.importando', true), '') <> 'si' then new.codigo := old.codigo; end if;
    new.tipo := old.tipo; new.genealogia_id := old.genealogia_id;
    new.lote_padre_id := old.lote_padre_id; new.propietario_id := old.propietario_id;
    if coalesce(current_setting('bodega.encubando', true), '') <> 'si'
       or old.regimen not in ('propio','compra') or new.regimen not in ('propio','compra') then
      new.regimen := old.regimen;
    end if;
    new.creado_por := old.creado_por; new.created_at := old.created_at;
  end if;
  new.codigo := upper(btrim(new.codigo));
  new.nombre := nullif(btrim(new.nombre), '');
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Seguridad
-- ---------------------------------------------------------------------
alter table acuerdos_uva enable row level security;
alter table recepciones_uva enable row level security;
alter table encubados enable row level security;
alter table encubado_recepciones enable row level security;
alter table controles_fermentacion enable row level security;

create policy lee on acuerdos_uva for select to authenticated using (ve_bodega());
create policy enologo_alta on acuerdos_uva for insert to authenticated with check (es_enologo());
create policy enologo_edita on acuerdos_uva for update to authenticated using (es_enologo()) with check (es_enologo());

create policy lee on recepciones_uva for select to authenticated using (ve_bodega());
create policy opera_alta on recepciones_uva for insert to authenticated with check (opera_bodega());
create policy opera_edita on recepciones_uva for update to authenticated using (opera_bodega()) with check (opera_bodega());

create policy lee on encubados for select to authenticated using (ve_bodega());
create policy lee on encubado_recepciones for select to authenticated using (ve_bodega());

create policy lee on controles_fermentacion for select to authenticated using (ve_bodega());
create policy opera_alta on controles_fermentacion for insert to authenticated with check (opera_bodega());
create policy enologo_borra on controles_fermentacion for delete to authenticated using (es_enologo());

revoke all on acuerdos_uva, recepciones_uva, encubados, encubado_recepciones, controles_fermentacion
  from anon, authenticated;
grant select, insert, update on acuerdos_uva to authenticated;
grant select on recepciones_uva, encubados, encubado_recepciones to authenticated;
grant insert (fecha, hora, regimen, proveedor_id, acuerdo_id, varietal, origen, comprobante, transporte,
              bruto_kg, tara_kg, brix, acidez, ph, sanidad, temperatura, observaciones) on recepciones_uva to authenticated;
grant update (brix, acidez, ph, sanidad, temperatura, observaciones) on recepciones_uva to authenticated;
grant select, delete on controles_fermentacion to authenticated;
grant insert (lote_id, vasija_id, fecha, densidad, temperatura, brix, labor, producto, dosis, notas)
  on controles_fermentacion to authenticated;

-- ---------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------
-- Un encubado vale mientras su movimiento no esté anulado.
create or replace view v_encubados with (security_invoker = on) as
select e.id, e.numero, e.fecha, e.lote_id, e.movimiento_id, e.kg, e.litros, e.notas, e.created_at,
       round(e.litros * 100 / e.kg, 1) as rendimiento,          -- litros cada 100 kg
       m.estado as movimiento_estado, m.numero as movimiento_numero,
       (m.estado in ('pendiente','confirmado') and m.anulado_por_mov is null) as vigente,
       l.codigo as lote_codigo, l.nombre as lote_nombre, l.regimen, l.color, l.estado as lote_estado,
       nombre_propietario(l.propietario_id) as propietario,
       nombre_perfil(e.creado_por) as creado_por_nombre,
       (select count(*) from encubado_recepciones er where er.encubado_id = e.id) as recepciones,
       (select string_agg('#' || r.numero, ', ' order by r.numero)
          from encubado_recepciones er join recepciones_uva r on r.id = er.recepcion_id
         where er.encubado_id = e.id) as recepciones_numeros
from encubados e
join movimientos_vino m on m.id = e.movimiento_id
join lotes_vino l on l.id = e.lote_id;

create or replace view v_recepciones with (security_invoker = on) as
select r.id, r.numero, r.fecha, r.hora, r.campania, r.regimen, r.proveedor_id, r.acuerdo_id,
       nombre_propietario(r.proveedor_id) as productor,
       r.varietal, r.origen, r.comprobante, r.transporte, r.bruto_kg, r.tara_kg, r.neto_kg,
       r.brix, r.acidez, r.ph, r.sanidad, r.temperatura, r.observaciones,
       r.anulada, r.motivo_anulacion, r.anulada_en, r.created_at,
       r.creado_por, nombre_perfil(r.creado_por) as creado_por_nombre,
       case when r.anulada then 'anulada' when e.id is not null then 'encubada' else 'recibida' end as estado,
       e.id as encubado_id, e.lote_id, e.lote_codigo, e.movimiento_estado
from recepciones_uva r
left join lateral (
  select ve.id, ve.lote_id, ve.lote_codigo, ve.movimiento_estado
  from encubado_recepciones er join v_encubados ve on ve.id = er.encubado_id
  where er.recepcion_id = r.id and ve.vigente
  limit 1
) e on true;

create or replace view v_acuerdos_uva with (security_invoker = on) as
select a.id, a.proveedor_id, nombre_propietario(a.proveedor_id) as productor, a.campania, a.tipo,
       a.varietal, a.origen, a.kg_estimados, a.notas, a.activo, a.created_at,
       coalesce(x.kg, 0) as kg_recibidos, coalesce(x.recepciones, 0) as recepciones
from acuerdos_uva a
left join lateral (
  select sum(r.neto_kg) as kg, count(*) as recepciones
  from recepciones_uva r where r.acuerdo_id = a.id and not r.anulada
) x on true;

-- Lotes que se están elaborando (mosto o en fermentación) con su último control.
create or replace view v_fermentaciones with (security_invoker = on) as
select l.id as lote_id, l.codigo, l.nombre, l.estado, l.color, l.regimen,
       nombre_propietario(l.propietario_id) as propietario,
       vl.litros, vl.vasijas_codigos, vl.composicion,
       enc.inicio, enc.kg,
       c.fecha as ultimo_control, c.densidad, c.temperatura, c.brix,
       (select count(*) from controles_fermentacion cc where cc.lote_id = l.id) as controles
from lotes_vino l
join v_lotes vl on vl.id = l.id
left join lateral (
  select min(e.fecha) as inicio, sum(e.kg) as kg from v_encubados e where e.lote_id = l.id and e.vigente
) enc on true
left join lateral (
  select cf.fecha, cf.densidad, cf.temperatura, cf.brix from controles_fermentacion cf
  where cf.lote_id = l.id and (cf.densidad is not null or cf.temperatura is not null or cf.brix is not null)
  order by cf.fecha desc limit 1
) c on true
where l.estado in ('mosto','en_fermentacion');

grant select on v_encubados, v_recepciones, v_acuerdos_uva, v_fermentaciones to authenticated;
revoke all on v_encubados, v_recepciones, v_acuerdos_uva, v_fermentaciones from anon;

-- ---------------------------------------------------------------------
-- Composición de un lote de vendimia = kg de cada varietal / origen / añada
-- en sus encubados vigentes.
-- ---------------------------------------------------------------------
create or replace function _composicion_vendimia(p_lote uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_total numeric;
begin
  select sum(r.neto_kg) into v_total
  from encubados e
  join movimientos_vino m on m.id = e.movimiento_id
  join encubado_recepciones er on er.encubado_id = e.id
  join recepciones_uva r on r.id = er.recepcion_id
  where e.lote_id = p_lote and m.estado in ('pendiente','confirmado') and m.anulado_por_mov is null;
  if coalesce(v_total, 0) = 0 then return; end if;

  delete from lote_composicion where lote_id = p_lote;
  insert into lote_composicion (lote_id, varietal, anada, origen, pct)
  select p_lote, r.varietal, r.campania, r.origen, round(sum(r.neto_kg) * 100 / v_total, 3)
  from encubados e
  join movimientos_vino m on m.id = e.movimiento_id
  join encubado_recepciones er on er.encubado_id = e.id
  join recepciones_uva r on r.id = er.recepcion_id
  where e.lote_id = p_lote and m.estado in ('pendiente','confirmado') and m.anulado_por_mov is null
  group by r.varietal, r.campania, r.origen;
end $$;

-- Si se anula el movimiento de un encubado, la composición del lote se recalcula
-- (sus recepciones vuelven a quedar "recibidas" solas, por la vista).
create or replace function despues_anular_encubado() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lote uuid;
begin
  if (new.estado = 'anulado' and old.estado <> 'anulado')
     or (new.anulado_por_mov is not null and old.anulado_por_mov is null) then
    select lote_id into v_lote from encubados where movimiento_id = new.id;
    if found then perform _composicion_vendimia(v_lote); end if;
  end if;
  return null;
end $$;
drop trigger if exists t_despues_anular_encubado on movimientos_vino;
create trigger t_despues_anular_encubado after update of estado, anulado_por_mov on movimientos_vino
  for each row execute function despues_anular_encubado();

-- ---------------------------------------------------------------------
-- Encubar
--   p = { recepciones: [uuid], fecha?, id_cliente?, notas?,
--         lote_id?            (sumar a un lote que se está encubando)
--         nombre?, color?, estado? ('mosto' | 'en_fermentacion')   (lote nuevo)
--         items: [{vasija_id, litros}] }
--   Uva de terceros: un solo productor, el lote queda a su nombre.
--   Propia y comprada se pueden juntar: el lote es 'propio' si toda la uva es
--   propia, si no 'compra'.
-- ---------------------------------------------------------------------
create or replace function encubar_uva(p jsonb, p_confirmar boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[]; v_n int; v_kg numeric; v_litros numeric;
  v_terceros int; v_duenos int; v_dueno uuid; v_regimen text; v_compra boolean;
  v_lote lotes_vino%rowtype; v_res jsonb; v_enc uuid; v_items jsonb; v_numeros text;
begin
  if not opera_bodega() then raise exception 'Sin permiso para encubar'; end if;
  if jsonb_typeof(p->'recepciones') is distinct from 'array' or jsonb_array_length(p->'recepciones') = 0 then
    raise exception 'Elegí las recepciones que se encuban';
  end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then
    raise exception 'Indicá en qué vasijas entra el mosto';
  end if;
  select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(p->'recepciones') x;

  -- reintento del mismo encubado (mismo id_cliente): devuelve lo ya hecho
  if nullif(p->>'id_cliente', '') is not null then
    select e.id into v_enc from encubados e join movimientos_vino m on m.id = e.movimiento_id
     where m.id_cliente = p->>'id_cliente' and m.creado_por = auth.uid();
    if found then
      return (select jsonb_build_object('encubado_id', e.id, 'lote_id', e.lote_id, 'movimiento_id', e.movimiento_id,
                                        'estado', m.estado, 'repetido', true)
              from encubados e join movimientos_vino m on m.id = e.movimiento_id where e.id = v_enc);
    end if;
  end if;

  -- las recepciones: que existan, no anuladas y sin encubar (con bloqueo: dos encubados a la vez no las toman)
  perform 1 from recepciones_uva where id = any(v_ids) order by id for update;
  select count(*), sum(neto_kg), count(*) filter (where regimen = 'terceros'),
         count(distinct coalesce(proveedor_id::text, 'bodega')) filter (where regimen = 'terceros'),
         min(proveedor_id::text) filter (where regimen = 'terceros'),
         bool_or(regimen = 'compra'),
         string_agg('#' || numero, ', ' order by numero)
    into v_n, v_kg, v_terceros, v_duenos, v_dueno, v_compra, v_numeros
    from recepciones_uva where id = any(v_ids);
  if v_n <> cardinality(v_ids) then raise exception 'Alguna de las recepciones no existe'; end if;
  if exists (select 1 from recepciones_uva where id = any(v_ids) and anulada) then
    raise exception 'Hay recepciones anuladas en la selección';
  end if;
  if exists (select 1 from v_recepciones where id = any(v_ids) and estado = 'encubada') then
    raise exception 'Alguna de las recepciones ya está encubada';
  end if;
  if v_terceros > 0 and (v_terceros <> v_n or v_duenos > 1) then
    raise exception 'La uva de un productor que elaboramos a su nombre va sola: no se junta con otra uva ni con la de otro productor';
  end if;
  v_regimen := case when v_terceros > 0 then 'terceros' when v_compra then 'compra' else 'propio' end;

  select coalesce(sum((x->>'litros')::numeric), 0) into v_litros from jsonb_array_elements(p->'items') x;
  if v_litros <= 0 then raise exception 'Indicá los litros de mosto'; end if;
  if exists (select 1 from jsonb_array_elements(p->'items') x where coalesce((x->>'litros')::numeric, 0) <= 0) then
    raise exception 'Hay una vasija sin litros';
  end if;
  if v_litros > v_kg * 0.9 then
    raise exception 'Entran % L de mosto con % kg de uva: el rendimiento parece imposible (revisá los litros)', v_litros, v_kg;
  end if;

  if nullif(p->>'lote_id', '') is not null then
    -- sumar a un lote que se está encubando
    select * into v_lote from lotes_vino where id = (p->>'lote_id')::uuid for update;
    if not found then raise exception 'El lote no existe'; end if;
    if v_lote.estado not in ('mosto','en_fermentacion') then
      raise exception 'Solo se suma uva a un lote en mosto o en fermentación (el % está %)', v_lote.codigo, v_lote.estado;
    end if;
    if not exists (select 1 from v_encubados where lote_id = v_lote.id and vigente) then
      raise exception 'El lote % no viene de un encubado', v_lote.codigo;
    end if;
    if (v_regimen = 'terceros') <> (v_lote.regimen = 'terceros')
       or (v_regimen = 'terceros' and v_lote.propietario_id is distinct from v_dueno::uuid) then
      raise exception 'El lote % es de otro dueño: la uva no se mezcla', v_lote.codigo;
    end if;
    select jsonb_agg(jsonb_build_object('lote_id', v_lote.id, 'vasija_id', x->>'vasija_id', 'litros', x->'litros'))
      into v_items from jsonb_array_elements(p->'items') x;
    v_res := registrar_movimiento_vino(jsonb_build_object(
      'tipo', 'ingreso', 'fecha_efecto', coalesce(nullif(p->>'fecha', ''), current_date::text),
      'id_cliente', p->>'id_cliente', 'motivo', 'Encubado de uva (' || v_numeros || ')',
      'notas', p->>'notas', 'detalle', jsonb_build_object('encubado', true, 'kg', v_kg),
      'items', v_items), p_confirmar);
    if v_lote.regimen = 'propio' and v_regimen = 'compra' then
      perform set_config('bodega.encubando', 'si', true);
      update lotes_vino set regimen = 'compra' where id = v_lote.id;
      perform set_config('bodega.encubando', '', true);
    end if;
  else
    if coalesce(p->>'estado', 'mosto') not in ('mosto','en_fermentacion') then
      raise exception 'El lote nuevo arranca como mosto o en fermentación';
    end if;
    select jsonb_agg(jsonb_build_object('lote', 'nuevo', 'vasija_id', x->>'vasija_id', 'litros', x->'litros'))
      into v_items from jsonb_array_elements(p->'items') x;
    v_res := registrar_movimiento_vino(jsonb_build_object(
      'tipo', 'ingreso', 'fecha_efecto', coalesce(nullif(p->>'fecha', ''), current_date::text),
      'id_cliente', p->>'id_cliente', 'motivo', 'Encubado de uva (' || v_numeros || ')',
      'notas', p->>'notas', 'detalle', jsonb_build_object('encubado', true, 'kg', v_kg),
      'nuevo_lote', jsonb_build_object('nombre', p->>'nombre', 'regimen', v_regimen,
                                       'propietario_id', case when v_regimen = 'terceros' then v_dueno end,
                                       'color', nullif(p->>'color', ''),
                                       'estado', coalesce(nullif(p->>'estado', ''), 'mosto')),
      'items', v_items), p_confirmar);
    select * into v_lote from lotes_vino where id = (v_res->>'lote_id')::uuid;
  end if;

  insert into encubados (fecha, lote_id, movimiento_id, kg, litros, notas)
  values (coalesce(nullif(p->>'fecha', '')::date, current_date), v_lote.id, (v_res->>'id')::uuid, v_kg, v_litros,
          nullif(btrim(p->>'notas'), ''))
  returning id into v_enc;
  insert into encubado_recepciones (encubado_id, recepcion_id) select v_enc, unnest(v_ids);
  perform _composicion_vendimia(v_lote.id);

  return jsonb_build_object('encubado_id', v_enc, 'lote_id', v_lote.id, 'lote_codigo', v_lote.codigo,
                            'movimiento_id', v_res->>'id', 'numero', v_res->'numero', 'estado', v_res->>'estado');
end $$;

-- Anular una pesada mal cargada (solo si no está encubada).
create or replace function anular_recepcion_uva(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare r recepciones_uva%rowtype;
begin
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indicá el motivo de la anulación'; end if;
  select * into r from recepciones_uva where id = p_id for update;
  if not found then raise exception 'La recepción no existe'; end if;
  if not (es_enologo() or (opera_bodega() and r.creado_por = auth.uid())) then
    raise exception 'Sin permiso para anular esta recepción';
  end if;
  if r.anulada then raise exception 'La recepción ya está anulada'; end if;
  if exists (select 1 from v_recepciones where id = p_id and estado = 'encubada') then
    raise exception 'La recepción ya está encubada: anulá primero el movimiento del encubado';
  end if;
  perform set_config('bodega.anulando_recepcion', 'si', true);
  update recepciones_uva set anulada = true, motivo_anulacion = btrim(p_motivo),
         anulada_por = auth.uid(), anulada_en = now() where id = p_id;
  perform set_config('bodega.anulando_recepcion', '', true);
end $$;

-- ---------------------------------------------------------------------
-- Tablero de la vendimia (security invoker: respeta RLS)
-- ---------------------------------------------------------------------
create or replace function resumen_vendimia(p_campania int)
returns jsonb language sql stable security invoker set search_path = public as $$
  with r as (select * from v_recepciones where campania = p_campania and not anulada),
       e as (select ve.* from v_encubados ve where ve.vigente
               and exists (select 1 from encubado_recepciones er join recepciones_uva rr on rr.id = er.recepcion_id
                            where er.encubado_id = ve.id and rr.campania = p_campania))
  select jsonb_build_object(
    'kg', coalesce((select sum(neto_kg) from r), 0),
    'recepciones', (select count(*) from r),
    'kg_sin_encubar', coalesce((select sum(neto_kg) from r where estado = 'recibida'), 0),
    'recepciones_sin_encubar', (select count(*) from r where estado = 'recibida'),
    'brix_promedio', (select round(sum(brix * neto_kg) / nullif(sum(neto_kg) filter (where brix is not null), 0), 1)
                        from r where brix is not null),
    'litros', coalesce((select sum(litros) from e), 0),
    'kg_encubados', coalesce((select sum(kg) from e), 0),
    'rendimiento', (select round(sum(litros) * 100 / nullif(sum(kg), 0), 1) from e),
    'lotes', (select count(distinct lote_id) from e),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('fecha', fecha, 'kg', kg, 'recepciones', n) order by fecha)
                           from (select fecha, sum(neto_kg) as kg, count(*) as n from r group by fecha) d), '[]'::jsonb),
    'por_varietal', coalesce((select jsonb_agg(jsonb_build_object('varietal', varietal, 'kg', kg, 'recepciones', n,
                                                                  'brix', brix) order by kg desc)
                                from (select varietal, sum(neto_kg) as kg, count(*) as n,
                                             round(avg(brix), 1) as brix
                                      from r group by varietal) d), '[]'::jsonb),
    'por_regimen', coalesce((select jsonb_agg(jsonb_build_object('regimen', regimen, 'kg', kg) order by kg desc)
                               from (select regimen, sum(neto_kg) as kg from r group by regimen) d), '[]'::jsonb),
    'por_productor', coalesce((select jsonb_agg(jsonb_build_object('productor', productor, 'regimen', regimen,
                                                                   'kg', kg, 'recepciones', n) order by kg desc)
                                 from (select coalesce(productor, 'Bodega') as productor, regimen,
                                              sum(neto_kg) as kg, count(*) as n
                                       from r group by productor, regimen) d), '[]'::jsonb)
  )
$$;

revoke execute on function antes_acuerdo_uva(), antes_recepcion_uva(), antes_control_fermentacion(), antes_lote_vino(),
  _composicion_vendimia(uuid), despues_anular_encubado(), encubar_uva(jsonb, boolean),
  anular_recepcion_uva(uuid, text), resumen_vendimia(int) from public, anon, authenticated;
grant execute on function encubar_uva(jsonb, boolean), anular_recepcion_uva(uuid, text), resumen_vendimia(int)
  to authenticated;
