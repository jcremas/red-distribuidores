-- =====================================================================
-- 0034 · Bodega: análisis de laboratorio y fichas de cata (cierra la fase 1)
--   parametros_analisis   catálogo configurable (unidad, rango posible y
--                         límites de alerta que ajusta el enólogo)
--   analisis_vino         un análisis = un lote (y opcionalmente una vasija),
--                         fecha de muestra y de resultado, laboratorio
--   analisis_vino_valores un valor por parámetro
--   guardar_analisis_vino(p)  alta atómica (security invoker: respeta RLS),
--                         idempotente por id_cliente (carga sin conexión)
--   catas                 ficha de cata: vista, nariz, boca, defectos,
--                         puntaje y dictamen
--   v_analisis_vino, v_analisis_ultimos, v_catas
--   resumen_bodega()      suma analisis_alertas y lotes_sin_analisis
-- Aditiva: la versión anterior de la app no usa estas tablas.
-- =====================================================================

create table if not exists parametros_analisis (
  id          uuid primary key default gen_random_uuid(),
  codigo      text not null unique check (codigo ~ '^[a-z0-9_]+$'),
  nombre      text not null check (btrim(nombre) <> ''),
  unidad      text,
  decimales   smallint not null default 2 check (decimales between 0 and 4),
  minimo      numeric,                       -- rango posible: fuera de esto es un error de carga
  maximo      numeric,
  alerta_min  numeric,                       -- por debajo: alerta
  alerta_max  numeric,                       -- por encima: alerta
  orden       int not null default 100,
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint parametro_rango check (minimo is null or maximo is null or minimo < maximo)
);

insert into parametros_analisis (codigo, nombre, unidad, decimales, minimo, maximo, alerta_min, alerta_max, orden) values
  ('alcohol',          'Alcohol',                   '% vol',          2, 0,    25,   null, null, 10),
  ('azucar',           'Azúcares reductores',       'g/L',            2, 0,    400,  null, null, 20),
  ('acidez_total',     'Acidez total',              'g/L tartárico',  2, 0,    20,   null, null, 30),
  ('acidez_volatil',   'Acidez volátil',            'g/L acético',    2, 0,    5,    null, 0.9,  40),
  ('ph',               'pH',                        null,             2, 2,    5,    null, 3.9,  50),
  ('so2_libre',        'SO₂ libre',                 'mg/L',           0, 0,    200,  20,   null, 60),
  ('so2_total',        'SO₂ total',                 'mg/L',           0, 0,    500,  null, 150,  70),
  ('malico',           'Ácido málico',              'g/L',            2, 0,    15,   null, null, 80),
  ('lactico',          'Ácido láctico',             'g/L',            2, 0,    10,   null, null, 90),
  ('densidad',         'Densidad',                  'g/mL',           4, 0.95, 1.2,  null, null, 100),
  ('extracto_seco',    'Extracto seco',             'g/L',            1, 0,    100,  null, null, 110),
  ('ipt',              'Polifenoles totales (IPT)', null,             0, 0,    150,  null, null, 120),
  ('intensidad_color', 'Intensidad colorante',      null,             2, 0,    40,   null, null, 130),
  ('turbidez',         'Turbidez',                  'NTU',            1, 0,    1000, null, null, 140),
  ('co2',              'CO₂',                       'mg/L',           0, 0,    3000, null, null, 150)
on conflict (codigo) do nothing;

create table if not exists analisis_vino (
  id              uuid primary key default gen_random_uuid(),
  numero          bigint generated always as identity,
  lote_id         uuid not null references lotes_vino(id),
  vasija_id       uuid references vasijas(id),
  fecha_muestra   date not null default current_date,
  fecha_resultado date,
  laboratorio     text,
  protocolo       text,                      -- número de protocolo / informe del laboratorio
  motivo          text not null default 'rutina'
                  check (motivo in ('rutina','corte','pre_embotellado','libre_circulacion','reclamo','otro')),
  notas           text,
  id_cliente      text unique,
  creado_por      uuid references perfiles(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  constraint analisis_fechas check (fecha_resultado is null or fecha_resultado >= fecha_muestra)
);
create index if not exists analisis_vino_lote on analisis_vino (lote_id, fecha_muestra);

create table if not exists analisis_vino_valores (
  analisis_id  uuid not null references analisis_vino(id) on delete cascade,
  parametro_id uuid not null references parametros_analisis(id),
  valor        numeric not null,
  primary key (analisis_id, parametro_id)
);
create index if not exists analisis_vino_valores_parametro on analisis_vino_valores (parametro_id);

create table if not exists catas (
  id                 uuid primary key default gen_random_uuid(),
  numero             bigint generated always as identity,
  lote_id            uuid not null references lotes_vino(id),
  vasija_id          uuid references vasijas(id),
  fecha              date not null default current_date,
  motivo             text not null default 'seguimiento'
                     check (motivo in ('seguimiento','corte','pre_embotellado','concurso','otro')),
  catadores          text,                   -- otros presentes
  vista_color        text,
  vista_intensidad   smallint check (vista_intensidad between 1 and 5),
  limpidez           text check (limpidez in ('brillante','limpido','velado','turbio')),
  nariz_intensidad   smallint check (nariz_intensidad between 1 and 5),
  nariz_descriptores text,
  boca_acidez        smallint check (boca_acidez between 1 and 5),
  boca_taninos       smallint check (boca_taninos between 1 and 5),
  boca_cuerpo        smallint check (boca_cuerpo between 1 and 5),
  boca_alcohol       smallint check (boca_alcohol between 1 and 5),
  persistencia       smallint check (persistencia between 1 and 5),
  equilibrio         smallint check (equilibrio between 1 and 5),
  boca_descriptores  text,
  defectos           text[] not null default '{}'
                     check (defectos <@ array['corcho_tca','brett','volatil','reduccion','oxidacion','microbiano','otro']),
  puntaje            numeric(4,1) check (puntaje between 0 and 100),
  dictamen           text check (dictamen in ('apto','seguir','corregir','descartar')),
  notas              text,
  id_cliente         text unique,
  catador_id         uuid references perfiles(id) default auth.uid(),
  created_at         timestamptz not null default now(),
  constraint cata_con_dato check (puntaje is not null or dictamen is not null or cardinality(defectos) > 0
                                  or coalesce(btrim(nariz_descriptores), '') <> '' or coalesce(btrim(boca_descriptores), '') <> ''
                                  or coalesce(btrim(notas), '') <> '')
);
create index if not exists catas_lote on catas (lote_id, fecha);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
create or replace function antes_parametro_analisis() returns trigger
language plpgsql set search_path = public as $$
begin
  new.nombre := btrim(new.nombre);
  new.unidad := nullif(btrim(new.unidad), '');
  if tg_op = 'UPDATE' then new.codigo := old.codigo; new.created_at := old.created_at; end if;
  return new;
end $$;
drop trigger if exists t_antes_parametro_analisis on parametros_analisis;
create trigger t_antes_parametro_analisis before insert or update on parametros_analisis
  for each row execute function antes_parametro_analisis();

create or replace function antes_analisis_vino() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(auth.uid(), new.creado_por);
  else
    new.creado_por := old.creado_por; new.created_at := old.created_at;
    new.lote_id := old.lote_id; new.id_cliente := old.id_cliente;
  end if;
  new.laboratorio := nullif(btrim(new.laboratorio), '');
  new.protocolo := nullif(btrim(new.protocolo), '');
  new.notas := nullif(btrim(new.notas), '');
  return new;
end $$;
drop trigger if exists t_antes_analisis_vino on analisis_vino;
create trigger t_antes_analisis_vino before insert or update on analisis_vino
  for each row execute function antes_analisis_vino();

create or replace function antes_valor_analisis() returns trigger
language plpgsql set search_path = public as $$
declare v parametros_analisis;
begin
  select * into v from parametros_analisis where id = new.parametro_id;
  if (v.minimo is not null and new.valor < v.minimo) or (v.maximo is not null and new.valor > v.maximo) then
    raise exception '% = % está fuera del rango posible (% a %)', v.nombre, new.valor,
      coalesce(v.minimo::text, '−'), coalesce(v.maximo::text, '+') using errcode = 'P0B34';
  end if;
  return new;
end $$;
drop trigger if exists t_antes_valor_analisis on analisis_vino_valores;
create trigger t_antes_valor_analisis before insert or update on analisis_vino_valores
  for each row execute function antes_valor_analisis();

create or replace function antes_cata() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.catador_id := coalesce(auth.uid(), new.catador_id);
  else
    new.catador_id := old.catador_id; new.created_at := old.created_at;
    new.lote_id := old.lote_id; new.id_cliente := old.id_cliente;
  end if;
  new.catadores := nullif(btrim(new.catadores), '');
  new.vista_color := nullif(btrim(new.vista_color), '');
  new.nariz_descriptores := nullif(btrim(new.nariz_descriptores), '');
  new.boca_descriptores := nullif(btrim(new.boca_descriptores), '');
  new.notas := nullif(btrim(new.notas), '');
  return new;
end $$;
drop trigger if exists t_antes_cata on catas;
create trigger t_antes_cata before insert or update on catas
  for each row execute function antes_cata();

revoke execute on function antes_parametro_analisis(), antes_analisis_vino(), antes_valor_analisis(), antes_cata()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Seguridad
-- ---------------------------------------------------------------------
alter table parametros_analisis enable row level security;
alter table analisis_vino enable row level security;
alter table analisis_vino_valores enable row level security;
alter table catas enable row level security;

create policy lee on parametros_analisis for select to authenticated using (ve_bodega());
create policy enologo_alta on parametros_analisis for insert to authenticated with check (es_enologo());
create policy enologo_edita on parametros_analisis for update to authenticated using (es_enologo()) with check (es_enologo());

create policy lee on analisis_vino for select to authenticated using (ve_bodega());
create policy opera_alta on analisis_vino for insert to authenticated with check (opera_bodega());
create policy enologo_edita on analisis_vino for update to authenticated using (es_enologo()) with check (es_enologo());
create policy enologo_borra on analisis_vino for delete to authenticated using (es_enologo());

create policy lee on analisis_vino_valores for select to authenticated using (ve_bodega());
create policy opera_alta on analisis_vino_valores for insert to authenticated with check (
  opera_bodega() and (es_enologo() or exists (select 1 from analisis_vino a where a.id = analisis_id and a.creado_por = auth.uid()
                                              and a.created_at > now() - interval '1 hour')));
create policy enologo_edita on analisis_vino_valores for update to authenticated using (es_enologo()) with check (es_enologo());
create policy enologo_borra on analisis_vino_valores for delete to authenticated using (es_enologo());

create policy lee on catas for select to authenticated using (ve_bodega());
create policy opera_alta on catas for insert to authenticated with check (opera_bodega());
create policy edita on catas for update to authenticated
  using (es_enologo() or (opera_bodega() and catador_id = auth.uid()))
  with check (es_enologo() or (opera_bodega() and catador_id = auth.uid()));
create policy enologo_borra on catas for delete to authenticated using (es_enologo());

revoke all on parametros_analisis, analisis_vino, analisis_vino_valores, catas from anon, authenticated;
grant select on parametros_analisis, analisis_vino, analisis_vino_valores, catas to authenticated;
grant insert (codigo, nombre, unidad, decimales, minimo, maximo, alerta_min, alerta_max, orden, activo),
  update (nombre, unidad, decimales, minimo, maximo, alerta_min, alerta_max, orden, activo)
  on parametros_analisis to authenticated;
grant insert (lote_id, vasija_id, fecha_muestra, fecha_resultado, laboratorio, protocolo, motivo, notas, id_cliente),
  update (vasija_id, fecha_muestra, fecha_resultado, laboratorio, protocolo, motivo, notas), delete
  on analisis_vino to authenticated;
grant insert (analisis_id, parametro_id, valor), update (valor), delete on analisis_vino_valores to authenticated;
grant insert (lote_id, vasija_id, fecha, motivo, catadores, vista_color, vista_intensidad, limpidez, nariz_intensidad,
              nariz_descriptores, boca_acidez, boca_taninos, boca_cuerpo, boca_alcohol, persistencia, equilibrio,
              boca_descriptores, defectos, puntaje, dictamen, notas, id_cliente),
  update (vasija_id, fecha, motivo, catadores, vista_color, vista_intensidad, limpidez, nariz_intensidad,
          nariz_descriptores, boca_acidez, boca_taninos, boca_cuerpo, boca_alcohol, persistencia, equilibrio,
          boca_descriptores, defectos, puntaje, dictamen, notas), delete
  on catas to authenticated;

-- ---------------------------------------------------------------------
-- Alta de un análisis con sus valores (todo o nada)
--   p = {lote_id, vasija_id?, fecha_muestra?, fecha_resultado?, laboratorio?,
--        protocolo?, motivo?, notas?, id_cliente?, valores: {parametro_id: valor}}
-- Security invoker: las políticas de RLS deciden quién puede.
-- ---------------------------------------------------------------------
create or replace function guardar_analisis_vino(p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_par record;
  v_n int := 0;
begin
  if not opera_bodega() then raise exception 'Solo el personal de bodega carga análisis'; end if;
  if nullif(p->>'id_cliente', '') is not null then
    select id into v_id from analisis_vino where id_cliente = p->>'id_cliente';
    if v_id is not null then return v_id; end if;
  end if;
  if jsonb_typeof(p->'valores') is distinct from 'object' then raise exception 'Faltan los valores del análisis'; end if;

  insert into analisis_vino (lote_id, vasija_id, fecha_muestra, fecha_resultado, laboratorio, protocolo, motivo, notas, id_cliente)
  values ((p->>'lote_id')::uuid, nullif(p->>'vasija_id', '')::uuid,
          coalesce(nullif(p->>'fecha_muestra', '')::date, current_date), nullif(p->>'fecha_resultado', '')::date,
          p->>'laboratorio', p->>'protocolo', coalesce(nullif(p->>'motivo', ''), 'rutina'), p->>'notas',
          nullif(p->>'id_cliente', ''))
  returning id into v_id;

  for v_par in select key, value from jsonb_each_text(p->'valores') loop
    continue when nullif(btrim(v_par.value), '') is null;
    insert into analisis_vino_valores (analisis_id, parametro_id, valor)
    values (v_id, v_par.key::uuid, replace(btrim(v_par.value), ',', '.')::numeric);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Cargá al menos un valor'; end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------
create or replace view v_analisis_vino with (security_invoker = on) as
select a.id, a.numero, a.lote_id, l.codigo as lote_codigo, l.nombre as lote_nombre,
       a.vasija_id, va.codigo as vasija_codigo, a.fecha_muestra, a.fecha_resultado,
       a.laboratorio, a.protocolo, a.motivo, a.notas, a.creado_por, nombre_perfil(a.creado_por) as creado_por_nombre, a.created_at,
       coalesce((select jsonb_object_agg(pa.codigo, x.valor) from analisis_vino_valores x
                   join parametros_analisis pa on pa.id = x.parametro_id where x.analisis_id = a.id), '{}'::jsonb) as valores,
       (select count(*) from analisis_vino_valores x join parametros_analisis pa on pa.id = x.parametro_id
         where x.analisis_id = a.id and (x.valor < pa.alerta_min or x.valor > pa.alerta_max)) as alertas
from analisis_vino a
join lotes_vino l on l.id = a.lote_id
left join vasijas va on va.id = a.vasija_id;

-- El último valor de cada parámetro por lote (el análisis más reciente que lo midió).
create or replace view v_analisis_ultimos with (security_invoker = on) as
select distinct on (a.lote_id, x.parametro_id)
       a.lote_id, x.parametro_id, pa.codigo, x.valor, a.fecha_muestra, a.id as analisis_id,
       (x.valor < pa.alerta_min or x.valor > pa.alerta_max) is true as alerta
from analisis_vino_valores x
join analisis_vino a on a.id = x.analisis_id
join parametros_analisis pa on pa.id = x.parametro_id
order by a.lote_id, x.parametro_id, a.fecha_muestra desc, a.numero desc;

create or replace view v_catas with (security_invoker = on) as
select c.*, l.codigo as lote_codigo, l.nombre as lote_nombre, va.codigo as vasija_codigo,
       nombre_perfil(c.catador_id) as catador_nombre
from catas c
join lotes_vino l on l.id = c.lote_id
left join vasijas va on va.id = c.vasija_id;

grant select on v_analisis_vino, v_analisis_ultimos, v_catas to authenticated;
revoke all on v_analisis_vino, v_analisis_ultimos, v_catas from anon;

create or replace function resumen_bodega(p_desde date, p_hasta date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'flujo', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from flujo_vino(p_desde, p_hasta) f),
    'meses', (
      select coalesce(jsonb_agg(jsonb_build_object('mes', mes, 'entradas', entradas, 'salidas', salidas,
                                                   'mermas', mermas, 'ajustes', ajustes) order by mes), '[]')
      from (
        select to_char(date_trunc('month', m.fecha_efecto), 'YYYY-MM') as mes,
               coalesce(sum(i.litros) filter (where m.tipo in ('ingreso','saldo_inicial')), 0) as entradas,
               coalesce(-sum(i.litros) filter (where m.tipo = 'salida'), 0) as salidas,
               coalesce(-sum(i.litros) filter (where m.tipo = 'merma'), 0) as mermas,
               coalesce(sum(i.litros) filter (where m.tipo = 'ajuste'), 0) as ajustes
        from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
        where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo <> 'anulacion'
          and m.fecha_efecto between p_desde and p_hasta
        group by 1
      ) z
    ),
    'movimientos', (select count(*) from movimientos_vino m where m.fecha_efecto between p_desde and p_hasta
                      and m.estado = 'confirmado' and m.tipo <> 'anulacion'),
    'pendientes', (select count(*) from movimientos_vino where estado = 'pendiente'),
    'pendientes_viejos', (select count(*) from movimientos_vino where estado = 'pendiente' and created_at < now() - interval '48 hours'),
    'fermentaciones_sin_control', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nombre', l.nombre,
                                                   'ultimo', u.ultimo) order by l.codigo), '[]')
      from v_lotes l
      left join lateral (select max(c.fecha) as ultimo from controles_fermentacion c where c.lote_id = l.id) u on true
      where l.estado in ('mosto','en_fermentacion') and l.litros > 0
        and (u.ultimo is null or u.ultimo < now() - interval '24 hours')
    ),
    'lotes_quietos', (
      select count(*) from v_lotes l where l.litros > 0
        and not exists (select 1 from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
                         where i.lote_id = l.id and m.estado = 'confirmado' and m.fecha_efecto > current_date - 180)
    ),
    'vasijas_no_operativas', (select count(*) from vasijas where activo and estado <> 'operativa'),
    'vasijas_vacias_sucias', (select count(*) from v_vasijas where activo and estado = 'operativa' and litros = 0 and not limpia),
    'inventarios_abiertos', (select count(*) from inventarios_vino where estado = 'abierto'),
    'ultimo_inventario', (
      select to_jsonb(x) from (
        select id, numero, cerrado_en, litros_sistema, litros_medidos, diferencia, vasijas, con_diferencia
        from v_inventarios_vino where estado = 'cerrado' order by cerrado_en desc limit 1
      ) x
    ),
    'ordenes_vencidas', (select count(*) from ordenes_trabajo where estado in ('pendiente','en_curso') and fecha_programada < current_date),
    'ordenes_abiertas', (select count(*) from ordenes_trabajo where estado in ('pendiente','en_curso')),
    'barricas_sin_relleno', (
      select count(*) from v_barricas b
      where b.activo and b.litros > 0 and (b.ultimo_relleno is null or b.ultimo_relleno < current_date - 30)
    ),
    'analisis_alertas', (
      select count(distinct u.lote_id) from v_analisis_ultimos u join v_lotes l on l.id = u.lote_id
      where u.alerta and l.litros > 0
    ),
    'lotes_sin_analisis', (
      select count(*) from v_lotes l where l.litros > 0 and l.estado not in ('mosto','en_fermentacion')
        and not exists (select 1 from analisis_vino a where a.lote_id = l.id and a.fecha_muestra > current_date - 90)
    )
  );
$$;

revoke execute on function guardar_analisis_vino(jsonb), resumen_bodega(date, date) from public, anon, authenticated;
grant execute on function guardar_analisis_vino(jsonb), resumen_bodega(date, date) to authenticated;
