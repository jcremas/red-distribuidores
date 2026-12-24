-- =====================================================================
-- 0047 · Informe para el INV (declaración de existencias y movimientos)
--   informe_inv(desde, hasta): borrador de la declaración del período,
--   por establecimiento (con su inscripción INV), color y tenedor (la bodega
--   o el dueño del vino de terceros): existencia al inicio, elaboración,
--   ingresos, traslados entre establecimientos, cambios de dueño,
--   reclasificaciones (cortes entre colores), despachos a granel,
--   fraccionamiento (embotellado), mermas, diferencias de inventario,
--   ajustes y existencia al final. Además el detalle de despachos,
--   fraccionamientos y la uva recibida (cosecha).
--   Solo movimientos confirmados, sin anulados ni contramovimientos.
--   Security invoker: deciden las políticas (ve_bodega()). Aditiva.
-- =====================================================================

create or replace function informe_inv(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v jsonb;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'Indicá un período válido'; end if;
  if p_hasta - p_desde > 400 then raise exception 'El período puede ser de hasta 13 meses'; end if;

  with it as (
    select m.id as mov, m.tipo, m.merma_tipo, m.fecha_efecto as fecha, i.litros,
           m.detalle ? 'inventario_id' as inventario, m.detalle ? 'embotellado_id' as embotellado,
           exists (select 1 from encubados e where e.movimiento_id = m.id) as encubado,
           s.establecimiento_id as est, coalesce(l.color, 'sin_color') as color, l.propietario_id as dueno
    from movimiento_vino_items i
    join movimientos_vino m on m.id = i.movimiento_id
    join lotes_vino l on l.id = i.lote_id
    join vasijas va on va.id = i.vasija_id
    join sectores s on s.id = va.sector_id
    where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo <> 'anulacion'
      and m.fecha_efecto <= p_hasta
  ),
  externos as (
    select est, color, dueno,
           case
             when tipo = 'saldo_inicial' then 'saldo_inicial'
             when tipo = 'ingreso' and encubado then 'elaboracion'
             when tipo = 'ingreso' then 'ingreso'
             when tipo = 'salida' and embotellado then 'fraccionamiento'
             when tipo = 'salida' then 'despacho'
             when tipo = 'merma' then 'merma'
             when tipo = 'ajuste' and inventario then 'inventario'
             when tipo = 'ajuste' then 'ajuste'
           end as cat, litros
    from it
    where fecha >= p_desde and tipo in ('saldo_inicial', 'ingreso', 'salida', 'merma', 'ajuste')
  ),
  -- Movimientos internos (trasiego, corte, división, tratamiento, cambio de dueño):
  -- el total no cambia, pero entre grupos sí (otro establecimiento, otro dueño, otro color)
  internos_mov as (
    select mov, tipo, est, color, dueno, sum(litros) as neto,
           (select count(distinct i2.est) from it i2 where i2.mov = it.mov) as ests
    from it
    where fecha >= p_desde and tipo not in ('saldo_inicial', 'ingreso', 'salida', 'merma', 'ajuste')
    group by mov, tipo, est, color, dueno
  ),
  internos as (
    select est, color, dueno,
           case when tipo = 'cambio_dueno' then 'cambio_dueno' when ests > 1 then 'traslado' else 'reclasificacion' end
             || case when neto > 0 then '_entrada' else '_salida' end as cat,
           neto as litros
    from internos_mov where neto <> 0
  ),
  inicial as (
    select est, color, dueno, sum(litros) as litros from it where fecha < p_desde group by est, color, dueno
  ),
  mov as (
    select est, color, dueno, cat, sum(litros) as litros
    from (select * from externos union all select * from internos) x
    group by est, color, dueno, cat
  ),
  claves as (
    select est, color, dueno from inicial union select est, color, dueno from mov
  ),
  grupos as (
    select c.est, c.color, c.dueno,
           coalesce(i.litros, 0) as inicial,
           coalesce((select jsonb_object_agg(m.cat, round(m.litros, 2)) from mov m
                     where m.est = c.est and m.color = c.color and m.dueno is not distinct from c.dueno), '{}'::jsonb) as conceptos,
           coalesce(i.litros, 0) + coalesce((select sum(m.litros) from mov m
                     where m.est = c.est and m.color = c.color and m.dueno is not distinct from c.dueno), 0) as final
    from claves c
    left join inicial i on i.est = c.est and i.color = c.color and i.dueno is not distinct from c.dueno
  )
  select jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta,
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'establecimiento_id', g.est, 'establecimiento', e.nombre, 'inscripcion_inv', e.inscripcion_inv,
               'tipo_establecimiento', e.tipo, 'color', g.color,
               'tenedor', case when g.dueno is null then 'propio' else 'terceros' end,
               'propietario_id', g.dueno, 'propietario', nombre_propietario(g.dueno),
               'inicial', round(g.inicial, 2), 'conceptos', g.conceptos, 'final', round(g.final, 2))
             order by e.nombre, g.dueno nulls first, g.color)
      from grupos g join establecimientos e on e.id = g.est
      where g.inicial <> 0 or g.final <> 0 or g.conceptos <> '{}'::jsonb), '[]'::jsonb),
    'despachos', coalesce((
      select jsonb_agg(x order by x->>'fecha', (x->>'numero')::bigint) from (
        select jsonb_build_object('numero', m.numero, 'fecha', m.fecha_efecto, 'motivo', m.motivo,
                 'lotes', string_agg(distinct l.codigo, ', '), 'color', min(l.color),
                 'propietario', string_agg(distinct coalesce(nombre_propietario(l.propietario_id), ''), ', '),
                 'establecimiento', string_agg(distinct e.nombre, ', '), 'litros', round(-sum(i.litros), 2)) as x
        from movimientos_vino m
        join movimiento_vino_items i on i.movimiento_id = m.id
        join lotes_vino l on l.id = i.lote_id
        join vasijas va on va.id = i.vasija_id
        join sectores s on s.id = va.sector_id
        join establecimientos e on e.id = s.establecimiento_id
        where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo = 'salida'
          and not m.detalle ? 'embotellado_id' and m.fecha_efecto between p_desde and p_hasta
        group by m.id) d), '[]'::jsonb),
    'fraccionamientos', coalesce((
      select jsonb_agg(jsonb_build_object('codigo', b.codigo, 'fecha', b.fecha, 'lote', b.lote_codigo, 'color', b.color,
               'producto', b.producto_nombre, 'botellas', b.botellas, 'formato_ml', b.formato_ml,
               'litros_envasados', b.litros_envasados, 'litros_usados', b.litros_usados, 'lote_etiqueta', b.lote_etiqueta)
             order by b.fecha, b.codigo)
      from v_embotellados b
      where b.estado = 'embotellado' and b.fecha between p_desde and p_hasta), '[]'::jsonb),
    'cosecha', coalesce((
      select jsonb_agg(jsonb_build_object('campania', c.campania, 'varietal', c.varietal, 'regimen', c.regimen,
               'productor', c.productor, 'pesadas', c.n, 'kg', c.kg, 'brix', c.brix) order by c.campania, c.varietal, c.regimen, c.productor)
      from (
        select r.campania, r.varietal, r.regimen, coalesce(nombre_propietario(r.proveedor_id), 'Propia') as productor,
               count(*) as n, sum(r.neto_kg) as kg, round(avg(r.brix), 1) as brix
        from recepciones_uva r
        where not r.anulada and r.fecha between p_desde and p_hasta
        group by r.campania, r.varietal, r.regimen, r.proveedor_id) c), '[]'::jsonb)
  ) into v;
  return v;
end $$;

revoke execute on function informe_inv(date, date) from public, anon, authenticated;
grant execute on function informe_inv(date, date) to authenticated;
