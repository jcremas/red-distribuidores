-- =====================================================================
-- 0045 · Río del vino
--   El vino de la bodega dibujado como un río a lo largo del tiempo: cada
--   lote es un cauce cuyo ancho son sus litros al inicio de cada período;
--   los afluentes (uva encubada, saldos iniciales, compras de vino, ajustes
--   en más) entran desde arriba, los efluentes (embotellado, salidas a
--   granel, mermas, ajustes en menos) salen hacia abajo, y los cortes,
--   divisiones y cambios de dueño son cauces que se juntan o se abren.
--   rio_vino(desde, hasta, periodo, lote) devuelve todo en un jsonb:
--     periodos  [{i, desde, hasta}]
--     lotes     [{id, codigo, nombre, color, regimen, estado}]
--     saldos    [{lote, b, litros}]  b = borde 0..N (inicio de cada período y fin)
--     flujos    [{p, de, a, litros}] de/a = id de lote, 'f:<afluente>' o 's:<efluente>'
--   Dentro de cada movimiento, lo que sale de unos lotes y entra a otros se
--   reparte proporcionalmente; lo que sobra entra como afluente o sale como
--   efluente. Trasiegos y tratamientos no cambian ningún cauce.
--   Con p_lote: solo la familia del lote (antecesores y descendientes); lo
--   que viene de o va a otros lotes figura como 'otros lotes'.
--   security invoker: decide RLS (ve_bodega()). Aditiva.
-- =====================================================================

create or replace function rio_vino(p_desde date, p_hasta date, p_periodo text default 'mes', p_lote uuid default null)
returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_per text := case when p_periodo in ('semana', 'mes', 'trimestre') then p_periodo else 'mes' end;
  v_paso interval := case p_periodo when 'semana' then interval '1 week' when 'trimestre' then interval '3 months' else interval '1 month' end;
  v_res jsonb;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'Revisá las fechas'; end if;
  if ((p_hasta - p_desde) / (case v_per when 'semana' then 7 when 'trimestre' then 91 else 30 end)) > 60 then
    raise exception 'Demasiados períodos: elegí un rango más corto o un período más largo';
  end if;

  with recursive
  arista as (
    select lp.padre_id as padre, lp.lote_id as hijo from lote_padres lp
    union select lv.lote_padre_id, lv.id from lotes_vino lv where lv.lote_padre_id is not null
  ),
  arriba(id, n) as (select p_lote, 0 where p_lote is not null
                    union select a.padre, x.n + 1 from arriba x join arista a on a.hijo = x.id where x.n < 30),
  abajo(id, n) as (select p_lote, 0 where p_lote is not null
                   union select a.hijo, x.n + 1 from abajo x join arista a on a.padre = x.id where x.n < 30),
  familia as (select id from arriba union select id from abajo),
  bordes as (
    select row_number() over (order by d) - 1 as b, d from (
      select p_desde as d
      union select g::date from generate_series(date_trunc(case v_per when 'semana' then 'week' when 'trimestre' then 'quarter' else 'month' end, p_desde::timestamp) + v_paso, p_hasta, v_paso) g where g::date > p_desde
      union select p_hasta + 1
    ) x
  ),
  periodos as (
    select b as i, d as desde, (lead(d) over (order by b) - 1) as hasta from bordes
  ),
  it as (
    select m.id as mov, m.tipo, m.merma_tipo, m.fecha_efecto, i.lote_id,
           sum(i.litros) as neto,
           bool_or(m.detalle ? 'inventario_id') as inventario,
           bool_or(m.detalle ? 'embotellado_id') as embotellado,
           bool_or(exists (select 1 from encubados e where e.movimiento_id = m.id)) as encubado
    from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
    where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo <> 'anulacion' and m.fecha_efecto <= p_hasta
    group by m.id, m.tipo, m.merma_tipo, m.fecha_efecto, i.lote_id
  ),
  it2 as (
    select it.*, (p_lote is null or it.lote_id in (select id from familia)) as dentro from it
  ),
  saldos as (
    select it2.lote_id, b.b, sum(it2.neto) as litros
    from bordes b join it2 on it2.fecha_efecto < b.d and it2.dentro
    group by it2.lote_id, b.b
    having abs(sum(it2.neto)) > 0.005
  ),
  -- movimientos del rango: los lotes de afuera de la familia cuentan como 'otros lotes'
  mv as (
    select it2.mov, it2.tipo, it2.merma_tipo, it2.inventario, it2.embotellado, it2.encubado,
           (select max(p.i) from periodos p where p.desde <= it2.fecha_efecto) as p,
           case when it2.dentro then it2.lote_id::text else 'otros' end as nodo,
           sum(it2.neto) as neto,
           bool_or((select l.regimen from lotes_vino l where l.id = it2.lote_id) = 'terceros') as terceros
    from it2
    where it2.fecha_efecto >= p_desde and it2.tipo not in ('trasiego', 'tratamiento')
    group by 1, 2, 3, 4, 5, 6, 7, 8
    having abs(sum(it2.neto)) > 0.0005
  ),
  tot as (
    select mov, sum(neto) filter (where neto > 0 and nodo <> 'otros') as ent, -sum(neto) filter (where neto < 0 and nodo <> 'otros') as sal,
           coalesce(sum(neto) filter (where nodo = 'otros'), 0) as otros
    from mv group by mov
  ),
  base as (
    select mv.*, coalesce(t.ent, 0) as ent, coalesce(t.sal, 0) as sal, t.otros,
           case
             when mv.tipo = 'saldo_inicial' then 'saldo_inicial'
             when mv.tipo = 'ingreso' and mv.encubado and mv.terceros then 'uva_terceros'
             when mv.tipo = 'ingreso' and mv.encubado then 'uva'
             when mv.tipo = 'ingreso' then 'ingreso'
             when mv.tipo = 'ajuste' and mv.inventario then 'inventario'
             when mv.tipo = 'ajuste' then 'ajuste'
             when mv.tipo = 'salida' and mv.embotellado then 'embotellado'
             when mv.tipo = 'salida' then 'salida'
             when mv.tipo = 'merma' then 'merma'
             when t.otros <> 0 then 'otros_lotes'
             else 'otro'
           end as cat
    from mv join tot t using (mov)
    where mv.nodo <> 'otros'
  ),
  flujos as (
    -- de lote a lote dentro del mismo movimiento
    select a.p, a.nodo as de, b.nodo as a, (-a.neto / a.sal) * (b.neto / b.ent) * least(a.sal, b.ent) as litros
    from base a join base b on b.mov = a.mov and b.neto > 0 and a.neto < 0
    union all
    -- afluentes: lo que entra de más
    select p, 'f:' || cat, nodo, neto * (ent - sal) / ent from base where neto > 0 and ent > sal
    union all
    -- efluentes: lo que sale de más
    select p, nodo, 's:' || cat, -neto * (sal - ent) / sal from base where neto < 0 and sal > ent
  )
  select jsonb_build_object(
    'periodo', v_per,
    'periodos', (select coalesce(jsonb_agg(jsonb_build_object('i', i, 'desde', desde, 'hasta', hasta) order by i), '[]') from periodos where hasta is not null),
    'lotes', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nombre', l.nombre, 'color', l.color,
                                                           'regimen', l.regimen, 'estado', l.estado) order by l.codigo), '[]')
              from lotes_vino l where l.id in (select lote_id from saldos union select nodo::uuid from base)),
    'saldos', (select coalesce(jsonb_agg(jsonb_build_object('lote', lote_id, 'b', b, 'litros', round(litros, 2))), '[]') from saldos),
    'flujos', (select coalesce(jsonb_agg(jsonb_build_object('p', p, 'de', de, 'a', a, 'litros', round(l, 2))), '[]')
               from (select p, de, a, sum(litros) as l from flujos group by p, de, a having sum(litros) > 0.005) f)
  ) into v_res;
  return v_res;
end $$;

revoke execute on function rio_vino(date, date, text, uuid) from public, anon, authenticated;
grant execute on function rio_vino(date, date, text, uuid) to authenticated;
