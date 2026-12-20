-- =====================================================================
-- 0035 · Bodega: límites de análisis según el INV y SO₂ molecular
--   - parametros_analisis suma `fuente` (de dónde sale cada límite) y
--     `calculado` (no se carga: lo calcula la base).
--   - parametros_analisis_limites: límites de alerta por color del lote
--     (p. ej. SO₂ total: tinto seco 130 mg/L máx. INV, blanco 180).
--   - SO₂ molecular = SO₂ libre / (1 + 10^(pH − 1,81)); objetivo 0,5 mg/L
--     en tintos y 0,8 en blancos y rosados (parámetro calculado
--     `so2_molecular`, con límite por color). `so2_libre_para(molecular, pH)`
--     da el SO₂ libre necesario.
--   - Ajuste de los límites iniciales de 0034 (solo si nadie los cambió):
--     acidez volátil 0,70 (INV libre circulación 0,80), pH 3,8, SO₂ total
--     120 / 170 según color, SO₂ libre sin número fijo.
--   - Nuevos: cobre, sulfatos, cloruros (máximos INV).
--   - Las vistas devuelven la dirección de cada alerta ('alto' | 'bajo')
--     con el límite del color del lote; el front ya no la calcula.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

alter table parametros_analisis add column if not exists fuente text;
alter table parametros_analisis add column if not exists calculado boolean not null default false;

create table if not exists parametros_analisis_limites (
  parametro_id uuid not null references parametros_analisis(id) on delete cascade,
  color        text not null check (color in ('tinto','blanco','rosado','naranjo')),
  alerta_min   numeric,
  alerta_max   numeric,
  fuente       text,
  primary key (parametro_id, color)
);
alter table parametros_analisis_limites enable row level security;
create policy lee on parametros_analisis_limites for select to authenticated using (ve_bodega());
create policy enologo_alta on parametros_analisis_limites for insert to authenticated with check (es_enologo());
create policy enologo_edita on parametros_analisis_limites for update to authenticated using (es_enologo()) with check (es_enologo());
create policy enologo_borra on parametros_analisis_limites for delete to authenticated using (es_enologo());
revoke all on parametros_analisis_limites from anon, authenticated;
grant select, insert, update, delete on parametros_analisis_limites to authenticated;
grant insert (fuente), update (fuente) on parametros_analisis to authenticated;

-- Un parámetro calculado no se carga a mano.
create or replace function antes_valor_analisis() returns trigger
language plpgsql set search_path = public as $$
declare v parametros_analisis;
begin
  select * into v from parametros_analisis where id = new.parametro_id;
  if v.calculado then
    raise exception '% lo calcula el sistema: no se carga', v.nombre using errcode = 'P0B34';
  end if;
  if (v.minimo is not null and new.valor < v.minimo) or (v.maximo is not null and new.valor > v.maximo) then
    raise exception '% = % está fuera del rango posible (% a %)', v.nombre, new.valor,
      coalesce(v.minimo::text, '−'), coalesce(v.maximo::text, '+') using errcode = 'P0B34';
  end if;
  return new;
end $$;
revoke execute on function antes_valor_analisis() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Datos: límites ajustados (solo donde siguen los valores iniciales)
-- ---------------------------------------------------------------------
update parametros_analisis set alerta_max = 0.70,
  fuente = 'INV Res. 135/2018: máx. 0,80 g/L para libre circulación (1,00 blancos y 1,20 tintos con elaboración especial o 2 años de añejamiento). Alerta con margen.'
  where codigo = 'acidez_volatil' and alerta_max = 0.9;
update parametros_analisis set alerta_max = 3.8,
  fuente = 'Sin límite legal. Estabilidad microbiana: riesgo creciente desde pH 3,6; 3,8 como techo para guarda (UC Davis, Winemaker).'
  where codigo = 'ph' and alerta_max = 3.9;
update parametros_analisis set alerta_min = null,
  fuente = 'Sin número fijo: lo que protege es el SO₂ molecular, que depende del pH (ver SO₂ molecular).'
  where codigo = 'so2_libre' and alerta_min = 20;
update parametros_analisis set alerta_max = 120,
  fuente = 'INV Res. 135/2018: tinto seco 130 mg/L; blanco y rosado seco 180; tinto abocado/dulce 180; blanco y rosado abocado/dulce 210. Sin color: el más estricto.'
  where codigo = 'so2_total' and alerta_max = 150;
update parametros_analisis set fuente = 'Lo fija el INV cada año por zona (tolerancia ±0,3 % vol).' where codigo = 'alcohol' and fuente is null;
update parametros_analisis set fuente = 'El INV no fija límite legal.' where codigo = 'acidez_total' and fuente is null;

insert into parametros_analisis (codigo, nombre, unidad, decimales, minimo, maximo, alerta_min, alerta_max, orden, fuente) values
  ('cobre',     'Cobre',     'mg/L',          2, 0, 20, null, 0.8, 160, 'INV: máx. 1 mg/L. Alerta con margen.'),
  ('sulfatos',  'Sulfatos',  'g/L SO₄K₂',     2, 0, 5,  null, 0.9, 170, 'INV: máx. 1 g/L en secos (1,2 edulcorados; 1,5 con más de 2 años o elaboraciones especiales).'),
  ('cloruros',  'Cloruros',  'g/L NaCl',      2, 0, 5,  null, 0.7, 180, 'INV Res. 135/2018: máx. 0,80 g/L con certificado de análisis; 1,00 sin certificado.')
on conflict (codigo) do nothing;
insert into parametros_analisis (codigo, nombre, unidad, decimales, minimo, maximo, alerta_min, alerta_max, orden, fuente, calculado) values
  ('so2_molecular', 'SO₂ molecular', 'mg/L', 2, 0, 10, 0.8, null, 65,
   'Calculado: SO₂ libre / (1 + 10^(pH − 1,81)). Objetivo habitual 0,5 mg/L en tintos y 0,8 en blancos y rosados (Zoecklein; Iowa State; Oklahoma State).', true)
on conflict (codigo) do nothing;

insert into parametros_analisis_limites (parametro_id, color, alerta_min, alerta_max, fuente)
select p.id, x.color, x.amin, x.amax, x.fuente
from parametros_analisis p
join (values
  ('so2_total', 'tinto',   null::numeric, 120::numeric, 'INV: tinto seco 130 mg/L máx.'),
  ('so2_total', 'blanco',  null, 170, 'INV: blanco seco 180 mg/L máx.'),
  ('so2_total', 'rosado',  null, 170, 'INV: rosado seco 180 mg/L máx.'),
  ('so2_total', 'naranjo', null, 170, 'Se toma como blanco: 180 mg/L máx.'),
  ('so2_molecular', 'tinto',   0.5, null, 'Objetivo 0,5 mg/L en tintos.'),
  ('so2_molecular', 'blanco',  0.8, null, 'Objetivo 0,8 mg/L en blancos.'),
  ('so2_molecular', 'rosado',  0.8, null, 'Objetivo 0,8 mg/L en rosados.'),
  ('so2_molecular', 'naranjo', 0.8, null, 'Objetivo 0,8 mg/L.')
) as x(codigo, color, amin, amax, fuente) on x.codigo = p.codigo
on conflict (parametro_id, color) do nothing;

-- ---------------------------------------------------------------------
-- Cálculos
-- ---------------------------------------------------------------------
create or replace function so2_molecular(p_libre numeric, p_ph numeric) returns numeric
language sql immutable set search_path = public as $$
  select case when p_libre is null or p_ph is null then null
              else round(p_libre / (1 + power(10::numeric, p_ph - 1.81)), 3) end
$$;
create or replace function so2_libre_para(p_molecular numeric, p_ph numeric) returns numeric
language sql immutable set search_path = public as $$
  select case when p_molecular is null or p_ph is null then null
              else round(p_molecular * (1 + power(10::numeric, p_ph - 1.81)), 1) end
$$;
create or replace function sentido_alerta(p_valor numeric, p_min numeric, p_max numeric) returns text
language sql immutable set search_path = public as $$
  select case when p_max is not null and p_valor > p_max then 'alto'
              when p_min is not null and p_valor < p_min then 'bajo' end
$$;

-- Límite efectivo de cada parámetro para cada color (sin color = el general).
create or replace view v_limites_analisis with (security_invoker = on) as
select p.id as parametro_id, p.codigo, c.color,
       case when l.parametro_id is null then p.alerta_min else l.alerta_min end as alerta_min,
       case when l.parametro_id is null then p.alerta_max else l.alerta_max end as alerta_max
from parametros_analisis p
cross join (values ('tinto'), ('blanco'), ('rosado'), ('naranjo'), (null)) as c(color)
left join parametros_analisis_limites l on l.parametro_id = p.id and l.color = c.color;

-- Último valor por lote y parámetro, con su alerta según el color del lote.
create or replace view v_analisis_ultimos with (security_invoker = on) as
select u.lote_id, u.parametro_id, u.codigo, u.valor, u.fecha_muestra, u.analisis_id,
       sentido_alerta(u.valor, lim.alerta_min, lim.alerta_max) is not null as alerta,
       sentido_alerta(u.valor, lim.alerta_min, lim.alerta_max) as sentido
from (
  select distinct on (a.lote_id, x.parametro_id)
         a.lote_id, x.parametro_id, pa.codigo, x.valor, a.fecha_muestra, a.id as analisis_id
  from analisis_vino_valores x
  join analisis_vino a on a.id = x.analisis_id
  join parametros_analisis pa on pa.id = x.parametro_id
  order by a.lote_id, x.parametro_id, a.fecha_muestra desc, a.numero desc
) u
join lotes_vino l on l.id = u.lote_id
join v_limites_analisis lim on lim.parametro_id = u.parametro_id and lim.color is not distinct from l.color;

-- SO₂ de cada lote con los últimos valores de libre y pH.
create or replace view v_so2_lotes with (security_invoker = on) as
select l.id as lote_id, l.color, sl.valor as so2_libre, sl.fecha_muestra as fecha_so2_libre,
       ph.valor as ph, ph.fecha_muestra as fecha_ph,
       so2_molecular(sl.valor, ph.valor) as so2_molecular,
       lim.alerta_min as molecular_objetivo,
       so2_libre_para(lim.alerta_min, ph.valor) as libre_necesario,
       greatest(0, so2_libre_para(lim.alerta_min, ph.valor) - sl.valor) as libre_faltante,
       sentido_alerta(so2_molecular(sl.valor, ph.valor), lim.alerta_min, lim.alerta_max) as sentido
from lotes_vino l
join v_analisis_ultimos sl on sl.lote_id = l.id and sl.codigo = 'so2_libre'
join v_analisis_ultimos ph on ph.lote_id = l.id and ph.codigo = 'ph'
join parametros_analisis pm on pm.codigo = 'so2_molecular'
join v_limites_analisis lim on lim.parametro_id = pm.id and lim.color is not distinct from l.color;

-- Cada análisis con la dirección de sus alertas (incluye el SO₂ molecular si trae libre y pH).
create or replace view v_analisis_vino with (security_invoker = on) as
select a.id, a.numero, a.lote_id, l.codigo as lote_codigo, l.nombre as lote_nombre,
       a.vasija_id, va.codigo as vasija_codigo, a.fecha_muestra, a.fecha_resultado,
       a.laboratorio, a.protocolo, a.motivo, a.notas, a.creado_por, nombre_perfil(a.creado_por) as creado_por_nombre, a.created_at,
       coalesce(v.valores, '{}'::jsonb) as valores,
       coalesce(v.n_alertas, 0) + (m.sentido is not null)::int as alertas,
       coalesce(v.detalle, '{}'::jsonb) || case when m.sentido is not null then jsonb_build_object('so2_molecular', m.sentido) else '{}'::jsonb end as alertas_detalle,
       m.molecular as so2_molecular
from analisis_vino a
join lotes_vino l on l.id = a.lote_id
left join vasijas va on va.id = a.vasija_id
left join lateral (
  select jsonb_object_agg(pa.codigo, x.valor) as valores,
         count(*) filter (where sentido_alerta(x.valor, lim.alerta_min, lim.alerta_max) is not null) as n_alertas,
         jsonb_object_agg(pa.codigo, sentido_alerta(x.valor, lim.alerta_min, lim.alerta_max))
           filter (where sentido_alerta(x.valor, lim.alerta_min, lim.alerta_max) is not null) as detalle
  from analisis_vino_valores x
  join parametros_analisis pa on pa.id = x.parametro_id
  join v_limites_analisis lim on lim.parametro_id = x.parametro_id and lim.color is not distinct from l.color
  where x.analisis_id = a.id
) v on true
left join lateral (
  select so2_molecular(max(x.valor) filter (where pa.codigo = 'so2_libre'), max(x.valor) filter (where pa.codigo = 'ph')) as molecular
  from analisis_vino_valores x join parametros_analisis pa on pa.id = x.parametro_id
  where x.analisis_id = a.id
) mm on true
left join lateral (
  select mm.molecular, sentido_alerta(mm.molecular, lim.alerta_min, lim.alerta_max) as sentido
  from parametros_analisis pm
  join v_limites_analisis lim on lim.parametro_id = pm.id and lim.color is not distinct from l.color
  where pm.codigo = 'so2_molecular'
) m on true;

grant select on v_limites_analisis, v_analisis_ultimos, v_so2_lotes, v_analisis_vino to authenticated;
revoke all on v_limites_analisis, v_analisis_ultimos, v_so2_lotes, v_analisis_vino from anon;
revoke execute on function so2_molecular(numeric, numeric), so2_libre_para(numeric, numeric), sentido_alerta(numeric, numeric, numeric) from public, anon;
grant execute on function so2_molecular(numeric, numeric), so2_libre_para(numeric, numeric), sentido_alerta(numeric, numeric, numeric) to authenticated;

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
      select count(distinct z.lote_id) from (
        select u.lote_id from v_analisis_ultimos u where u.alerta
        union select s.lote_id from v_so2_lotes s where s.sentido is not null
      ) z join v_lotes l on l.id = z.lote_id
      where l.litros > 0
    ),
    'lotes_sin_analisis', (
      select count(*) from v_lotes l where l.litros > 0 and l.estado not in ('mosto','en_fermentacion')
        and not exists (select 1 from analisis_vino a where a.lote_id = l.id and a.fecha_muestra > current_date - 90)
    )
  );
$$;

revoke execute on function resumen_bodega(date, date) from public, anon, authenticated;
grant execute on function resumen_bodega(date, date) to authenticated;
