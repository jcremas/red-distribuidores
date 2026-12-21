-- =====================================================================
-- 0040 · Embotellado: une el lote de vino de la bodega con el producto de la Red
--   Un embotellado se planifica (internos: lote, producto, depósito, botellas,
--   vasijas de origen) y se registra cuando se hizo (enólogo o admin): en una
--   sola transacción saca los litros de las vasijas (movimiento 'salida'
--   confirmado), consume los insumos de la receta del producto y suma las
--   botellas al depósito (una producción, como registrar_produccion()).
--   Cada embotellado tiene su código de lote de botella (E<AA>-NNNN) y desde
--   él se llega al lote, su genealogía, vendimia, análisis y catas.
--   controles_embotellado() lista bloqueos y alertas (análisis
--   pre-embotellado, parámetros fuera de límite, cata, recomendaciones,
--   litros, insumos); con alertas hay que aceptarlas para registrar (P0B40).
--   Los insumos de categoría "vino" de la receta no se descuentan: el vino sale del lote.
--   El enólogo no ve precios ni costos: solo nombres de producto y depósito.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

create sequence if not exists embotellados_nro;

create table if not exists embotellados (
  id               uuid primary key default gen_random_uuid(),
  numero           int generated always as identity,
  codigo           text not null,
  lote_etiqueta    text,                                   -- lo que va impreso en la etiqueta, si difiere del código
  estado           text not null default 'planificado' check (estado in ('planificado','embotellado','anulado')),
  fecha_plan       date not null default current_date,
  fecha            date,                                   -- cuándo se embotelló
  lote_id          uuid not null references lotes_vino(id),
  producto_id      uuid not null references productos(id),
  producto_nombre  text not null,                          -- copiado: el enólogo no lee productos
  formato_ml       int not null check (formato_ml > 0),
  deposito_id      uuid not null references depositos(id),
  deposito_nombre  text not null,
  botellas_plan    int not null check (botellas_plan > 0),
  botellas         int check (botellas is null or botellas > 0),
  litros_usados    numeric(12,2) check (litros_usados is null or litros_usados > 0),
  movimiento_id    uuid references movimientos_vino(id),
  produccion_id    uuid references producciones(id),
  alertas_aceptadas jsonb,                                 -- lo que avisaban los controles al registrar
  notas            text,
  creado_por       uuid references perfiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  registrado_por   uuid references perfiles(id),
  registrado_en    timestamptz,
  anulado_por      uuid references perfiles(id),
  anulado_en       timestamptz,
  motivo_anulacion text,
  check ((estado = 'embotellado') = (fecha is not null and botellas is not null and litros_usados is not null and movimiento_id is not null and produccion_id is not null)
         or estado = 'anulado')
);
create unique index if not exists embotellados_codigo on embotellados (lower(codigo));
create index if not exists embotellados_lote on embotellados (lote_id);
create index if not exists embotellados_produccion on embotellados (produccion_id);

-- Vasijas de donde sale el vino: litros previstos y, al registrar, los usados.
create table if not exists embotellado_vasijas (
  embotellado_id uuid not null references embotellados(id) on delete cascade,
  vasija_id      uuid not null references vasijas(id),
  litros         numeric(12,2) not null check (litros > 0),
  primary key (embotellado_id, vasija_id)
);

alter table embotellados enable row level security;
alter table embotellado_vasijas enable row level security;
create policy lee on embotellados for select to authenticated using (ve_bodega());
create policy lee on embotellado_vasijas for select to authenticated using (ve_bodega());
revoke all on embotellados, embotellado_vasijas from anon, authenticated;
grant select on embotellados, embotellado_vasijas to authenticated;

-- ---------------------------------------------------------------------
-- Vista
-- ---------------------------------------------------------------------
create or replace view v_embotellados with (security_invoker = on) as
  select e.*,
         l.codigo as lote_codigo, l.nombre as lote_nombre, l.color, l.estado as lote_estado,
         round(coalesce(e.botellas, e.botellas_plan) * e.formato_ml / 1000.0, 2) as litros_envasados,
         case when e.estado = 'embotellado' then round(e.litros_usados - e.botellas * e.formato_ml / 1000.0, 2) end as merma_l,
         (select coalesce(sum(ev.litros), 0) from embotellado_vasijas ev where ev.embotellado_id = e.id) as litros_vasijas,
         (select string_agg(v.codigo, ', ' order by v.codigo) from embotellado_vasijas ev join vasijas v on v.id = ev.vasija_id
           where ev.embotellado_id = e.id) as vasijas_codigos,
         (select m.numero from movimientos_vino m where m.id = e.movimiento_id) as movimiento_numero,
         nombre_perfil(e.creado_por) as creado_por_nombre,
         nombre_perfil(e.registrado_por) as registrado_por_nombre
  from embotellados e
  join lotes_vino l on l.id = e.lote_id;
grant select on v_embotellados to authenticated;
revoke all on v_embotellados from anon;

-- ---------------------------------------------------------------------
-- Planificar (y editar mientras está planificado): internos
--   p = { id?, lote_id, producto_id, deposito_id, botellas_plan, fecha_plan?, lote_etiqueta?, notas?,
--         vasijas: [{vasija_id, litros}] }
-- ---------------------------------------------------------------------
create or replace function planificar_embotellado(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_lote lotes_vino%rowtype; v_prod productos%rowtype; v_dep depositos%rowtype;
  v_bot int := nullif(p->>'botellas_plan', '')::int;
  v_fecha date := coalesce(nullif(p->>'fecha_plan', '')::date, current_date);
  it jsonb; v_lit numeric; v_saldo numeric;
begin
  if not es_interno() then raise exception 'El embotellado lo planifica un administrador o vendedor'; end if;
  select * into v_lote from lotes_vino where id = nullif(p->>'lote_id', '')::uuid;
  if not found then raise exception 'Elegí el lote de vino'; end if;
  if v_lote.propietario_id is not null then
    raise exception 'El lote % es de un tercero: no se embotella como producto propio', v_lote.codigo;
  end if;
  select * into v_prod from productos where id = nullif(p->>'producto_id', '')::uuid;
  if not found then raise exception 'Elegí el producto'; end if;
  if not v_prod.activo then raise exception 'El producto % está inactivo', v_prod.nombre; end if;
  select * into v_dep from depositos where id = nullif(p->>'deposito_id', '')::uuid;
  if not found then raise exception 'Elegí el depósito donde entran las botellas'; end if;
  if not v_dep.activo then raise exception 'El depósito % está inactivo', v_dep.nombre; end if;
  if coalesce(v_bot, 0) <= 0 then raise exception 'Indicá cuántas botellas'; end if;
  if jsonb_typeof(p->'vasijas') is distinct from 'array' or jsonb_array_length(p->'vasijas') = 0 then
    raise exception 'Indicá de qué vasijas sale el vino';
  end if;

  if v_id is null then
    insert into embotellados (codigo, lote_etiqueta, fecha_plan, lote_id, producto_id, producto_nombre, formato_ml,
                              deposito_id, deposito_nombre, botellas_plan, notas)
    values ('E' || to_char(v_fecha, 'YY') || '-' || lpad(nextval('embotellados_nro')::text, 4, '0'),
            nullif(btrim(p->>'lote_etiqueta'), ''), v_fecha, v_lote.id, v_prod.id, v_prod.nombre, v_prod.formato_ml,
            v_dep.id, v_dep.nombre, v_bot, nullif(btrim(p->>'notas'), ''))
    returning id into v_id;
  else
    update embotellados set lote_etiqueta = nullif(btrim(p->>'lote_etiqueta'), ''), fecha_plan = v_fecha,
           lote_id = v_lote.id, producto_id = v_prod.id, producto_nombre = v_prod.nombre, formato_ml = v_prod.formato_ml,
           deposito_id = v_dep.id, deposito_nombre = v_dep.nombre, botellas_plan = v_bot, notas = nullif(btrim(p->>'notas'), '')
     where id = v_id and estado = 'planificado';
    if not found then raise exception 'Solo se edita un embotellado planificado'; end if;
    delete from embotellado_vasijas where embotellado_id = v_id;
  end if;

  for it in select * from jsonb_array_elements(p->'vasijas') loop
    v_lit := nullif(it->>'litros', '')::numeric;
    if coalesce(v_lit, 0) = 0 then continue; end if;
    if v_lit < 0 then raise exception 'Los litros de cada vasija son positivos'; end if;
    select coalesce(sum(i.litros), 0) into v_saldo
      from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
     where m.estado = 'confirmado' and i.lote_id = v_lote.id and i.vasija_id = (it->>'vasija_id')::uuid;
    if v_saldo <= 0 then
      raise exception 'La vasija % no tiene vino del lote %',
        coalesce((select codigo from vasijas where id = (it->>'vasija_id')::uuid), '?'), v_lote.codigo;
    end if;
    insert into embotellado_vasijas (embotellado_id, vasija_id, litros)
    values (v_id, (it->>'vasija_id')::uuid, v_lit)
    on conflict (embotellado_id, vasija_id) do update set litros = embotellado_vasijas.litros + excluded.litros;
  end loop;
  if not exists (select 1 from embotellado_vasijas where embotellado_id = v_id) then
    raise exception 'Indicá los litros de al menos una vasija';
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Controles antes de embotellar: nivel bloqueo | alerta | ok
--   p_botellas (opcional) = las botellas que se van a registrar (si no, las planificadas)
-- ---------------------------------------------------------------------
create or replace function controles_embotellado(p_id uuid, p_botellas int default null)
returns table (nivel text, control text, detalle text)
language plpgsql stable security definer set search_path = public as $$
declare
  e embotellados%rowtype; v_lote lotes_vino%rowtype; v_bot int; v_litros numeric; v_disp numeric;
  v_cata record; r record; v_hay boolean := false;
begin
  if not ve_bodega() then raise exception 'Sin permiso'; end if;
  select * into e from embotellados where id = p_id;
  if not found then raise exception 'El embotellado no existe'; end if;
  select * into v_lote from lotes_vino where id = e.lote_id;
  v_bot := coalesce(p_botellas, e.botellas_plan);
  v_litros := round(v_bot * e.formato_ml / 1000.0, 2);

  if v_lote.propietario_id is not null then
    nivel := 'bloqueo'; control := 'Dueño del vino'; detalle := 'El lote es de un tercero: no se embotella como producto propio.';
    v_hay := true; return next;
  end if;

  if e.estado = 'planificado' then
    select coalesce(sum(greatest(x.disponible, 0)), 0) into v_disp
      from embotellado_vasijas ev
      join lateral (
        select coalesce(sum(i.litros) filter (where m.estado = 'confirmado'), 0)
             + coalesce(sum(i.litros) filter (where m.estado = 'pendiente' and i.litros < 0), 0) as disponible
        from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
        where i.lote_id = e.lote_id and i.vasija_id = ev.vasija_id
      ) x on true
     where ev.embotellado_id = e.id;
    if v_disp < v_litros then
      nivel := 'alerta'; control := 'Litros';
      detalle := format('Para %s botellas de %s ml hacen falta %s L y en las vasijas elegidas hay %s L disponibles.',
                        v_bot, e.formato_ml, trim_scale(v_litros), trim_scale(v_disp));
      v_hay := true; return next;
    end if;
  end if;

  if v_lote.estado not in ('estabilizado','listo') then
    nivel := 'alerta'; control := 'Estado del lote';
    detalle := format('El lote está en estado "%s" (lo habitual es embotellar un vino estabilizado o listo).', replace(v_lote.estado, '_', ' '));
    v_hay := true; return next;
  end if;

  if not exists (select 1 from analisis_vino a where a.lote_id = e.lote_id and a.motivo = 'pre_embotellado'
                   and a.fecha_muestra >= coalesce(e.fecha, e.fecha_plan) - 30) then
    nivel := 'alerta'; control := 'Análisis pre-embotellado';
    detalle := 'No hay un análisis con motivo "pre-embotellado" de los últimos 30 días.';
    v_hay := true; return next;
  end if;

  for r in
    select u.codigo, p.nombre, u.valor, u.sentido, p.unidad
    from v_analisis_ultimos u join parametros_analisis p on p.id = u.parametro_id
    where u.lote_id = e.lote_id and u.sentido is not null
    order by p.orden
  loop
    nivel := 'alerta'; control := 'Análisis fuera de límite';
    detalle := format('%s %s: %s %s', r.nombre, case r.sentido when 'alto' then 'alto' else 'bajo' end,
                      trim_scale(r.valor), coalesce(r.unidad, ''));
    v_hay := true; return next;
  end loop;

  select c.dictamen, c.fecha, c.defectos into v_cata from catas c
   where c.lote_id = e.lote_id order by c.fecha desc, c.numero desc limit 1;
  if not found then
    nivel := 'alerta'; control := 'Cata'; detalle := 'El lote no tiene catas.';
    v_hay := true; return next;
  elsif v_cata.dictamen is distinct from 'apto' then
    nivel := 'alerta'; control := 'Cata';
    detalle := format('La última cata (%s) no dio "apto": %s%s.', to_char(v_cata.fecha, 'DD/MM/YYYY'),
                      coalesce(v_cata.dictamen, 'sin dictamen'),
                      case when cardinality(v_cata.defectos) > 0 then ', defectos: ' || array_to_string(v_cata.defectos, ', ') else '' end);
    v_hay := true; return next;
  end if;

  for r in
    select rc.nombre, rc.prioridad from v_recomendaciones rc
    where rc.lote_id = e.lote_id and rc.vigente and rc.orden_id is null
    order by case rc.prioridad when 'alta' then 0 when 'normal' then 1 else 2 end, rc.nombre
  loop
    nivel := 'alerta'; control := 'Recomendación pendiente';
    detalle := r.nombre || ' (prioridad ' || r.prioridad || ')';
    v_hay := true; return next;
  end loop;

  if not exists (select 1 from recetas rc join insumos i on i.id = rc.insumo_id
                 where rc.producto_id = e.producto_id and i.categoria <> 'vino') then
    nivel := 'alerta'; control := 'Insumos';
    detalle := 'El producto no tiene receta: no se van a descontar botellas, tapones ni etiquetas.';
    v_hay := true; return next;
  elsif e.estado = 'planificado' then
    for r in
      select i.nombre, i.unidad, round(rc.cantidad * v_bot, 3) as hace_falta,
             stock_deposito(e.deposito_id, null, i.id) as hay
      from recetas rc join insumos i on i.id = rc.insumo_id
      where rc.producto_id = e.producto_id and i.categoria <> 'vino'
        and stock_deposito(e.deposito_id, null, i.id) < round(rc.cantidad * v_bot, 3)
      order by i.nombre
    loop
      nivel := 'alerta'; control := 'Insumos';
      detalle := format('%s: hacen falta %s %s y en %s hay %s.', r.nombre, trim_scale(r.hace_falta), r.unidad,
                        e.deposito_nombre, trim_scale(r.hay));
      v_hay := true; return next;
    end loop;
  end if;

  if not v_hay then
    nivel := 'ok'; control := 'Todo en orden'; detalle := 'No hay alertas para este embotellado.';
    return next;
  end if;
end $$;

-- Insumos que va a consumir (receta × botellas) y lo que hay en el depósito. Sin costos.
create or replace function insumos_embotellado(p_id uuid, p_botellas int default null)
returns table (insumo text, unidad text, por_botella numeric, total numeric, stock numeric)
language sql stable security definer set search_path = public as $$
  select i.nombre, i.unidad, rc.cantidad, round(rc.cantidad * coalesce(p_botellas, e.botellas, e.botellas_plan), 3),
         stock_deposito(e.deposito_id, null, i.id)
  from embotellados e
  join recetas rc on rc.producto_id = e.producto_id
  join insumos i on i.id = rc.insumo_id
  where e.id = p_id and i.categoria <> 'vino' and ve_bodega()
  order by i.categoria, i.nombre
$$;

-- ---------------------------------------------------------------------
-- Registrar lo embotellado (enólogo o admin)
--   p = { fecha, botellas, vasijas: [{vasija_id, litros}] (usados, con la merma), notas?, aceptar_alertas? }
-- ---------------------------------------------------------------------
create or replace function registrar_embotellado(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e embotellados%rowtype;
  v_fecha date := coalesce(nullif(p->>'fecha', '')::date, current_date);
  v_bot int := nullif(p->>'botellas', '')::int;
  v_envasado numeric; v_usados numeric; v_alertas jsonb;
  v_mov jsonb; v_prod uuid; v_prod_nro int; it jsonb;
begin
  if not es_enologo() then raise exception 'El embotellado lo registra el enólogo'; end if;
  select * into e from embotellados where id = p_id for update;
  if not found then raise exception 'El embotellado no existe'; end if;
  if e.estado <> 'planificado' then raise exception 'El embotellado ya está %', e.estado; end if;
  if coalesce(v_bot, 0) <= 0 then raise exception 'Indicá cuántas botellas se llenaron'; end if;
  if v_fecha > current_date then raise exception 'La fecha del embotellado no puede ser futura'; end if;
  if jsonb_typeof(p->'vasijas') is distinct from 'array' then raise exception 'Indicá los litros usados de cada vasija'; end if;

  -- litros usados por vasija (reemplazan a los planificados)
  delete from embotellado_vasijas where embotellado_id = p_id;
  for it in select * from jsonb_array_elements(p->'vasijas') loop
    if coalesce(nullif(it->>'litros', '')::numeric, 0) = 0 then continue; end if;
    if (it->>'litros')::numeric < 0 then raise exception 'Los litros de cada vasija son positivos'; end if;
    insert into embotellado_vasijas (embotellado_id, vasija_id, litros)
    values (p_id, (it->>'vasija_id')::uuid, (it->>'litros')::numeric)
    on conflict (embotellado_id, vasija_id) do update set litros = embotellado_vasijas.litros + excluded.litros;
  end loop;
  select coalesce(sum(litros), 0) into v_usados from embotellado_vasijas where embotellado_id = p_id;
  if v_usados = 0 then raise exception 'Indicá los litros usados de al menos una vasija'; end if;
  v_envasado := round(v_bot * e.formato_ml / 1000.0, 2);
  if v_usados < v_envasado then
    raise exception 'Se usaron % L y % botellas de % ml son % L: no puede haber más vino en botellas que el que salió de las vasijas',
      trim_scale(v_usados), v_bot, e.formato_ml, trim_scale(v_envasado);
  end if;
  if v_usados > v_envasado * 1.10 then
    raise exception 'La merma sería de % L (más del 10 %%): revisá los litros y las botellas', trim_scale(v_usados - v_envasado);
  end if;

  -- controles: los bloqueos frenan; las alertas hay que aceptarlas
  if exists (select 1 from controles_embotellado(p_id, v_bot) c where c.nivel = 'bloqueo') then
    raise exception '%', (select string_agg(c.detalle, ' ') from controles_embotellado(p_id, v_bot) c where c.nivel = 'bloqueo');
  end if;
  select jsonb_agg(jsonb_build_object('control', c.control, 'detalle', c.detalle)) into v_alertas
    from controles_embotellado(p_id, v_bot) c where c.nivel = 'alerta' and c.control not in ('Litros', 'Insumos');
  if v_alertas is not null and not coalesce((p->>'aceptar_alertas')::boolean, false) then
    raise exception using errcode = 'P0B40',
      message = 'Hay alertas de calidad para este embotellado: revisalas y marcá que las aceptás para registrarlo';
  end if;

  -- 1) sale el vino de las vasijas (confirmado: lo registra el enólogo)
  v_mov := registrar_movimiento_vino(jsonb_build_object(
    'tipo', 'salida', 'fecha_efecto', v_fecha,
    'motivo', 'Embotellado ' || e.codigo || ' · ' || v_bot || ' × ' || e.producto_nombre,
    'detalle', jsonb_build_object('embotellado_id', p_id, 'botellas', v_bot, 'litros_envasados', v_envasado),
    'items', (select jsonb_agg(jsonb_build_object('lote_id', e.lote_id, 'vasija_id', vasija_id, 'litros', -litros))
              from embotellado_vasijas where embotellado_id = p_id)), true);

  -- 2) entran las botellas y salen los insumos de la receta (igual que registrar_produccion)
  insert into producciones (fecha, deposito_id, producto_id, cantidad, notas, created_by)
  values (v_fecha, e.deposito_id, e.producto_id, v_bot, 'Embotellado ' || e.codigo || ' · lote ' ||
          (select codigo from lotes_vino where id = e.lote_id), auth.uid())
  returning id, numero into v_prod, v_prod_nro;
  insert into produccion_insumos (produccion_id, insumo_id, cantidad)
  select v_prod, rc.insumo_id, round(rc.cantidad * v_bot, 3)
  from recetas rc join insumos i on i.id = rc.insumo_id
  where rc.producto_id = e.producto_id and i.categoria <> 'vino';   -- el vino sale del lote, no del depósito
  insert into movimientos_deposito (deposito_id, fecha, insumo_id, cantidad, tipo, produccion_id, nota, created_by)
  select e.deposito_id, v_fecha, insumo_id, -cantidad, 'consumo', v_prod, 'Embotellado ' || e.codigo, auth.uid()
  from produccion_insumos where produccion_id = v_prod;
  insert into movimientos_deposito (deposito_id, fecha, producto_id, cantidad, tipo, produccion_id, nota, created_by)
  values (e.deposito_id, v_fecha, e.producto_id, v_bot, 'produccion', v_prod, 'Embotellado ' || e.codigo, auth.uid());
  perform verificar_stock_deposito(e.deposito_id);

  update embotellados set estado = 'embotellado', fecha = v_fecha, botellas = v_bot, litros_usados = v_usados,
         movimiento_id = (v_mov->>'id')::uuid, produccion_id = v_prod, alertas_aceptadas = v_alertas,
         notas = coalesce(nullif(btrim(p->>'notas'), ''), notas), registrado_por = auth.uid(), registrado_en = now()
   where id = p_id;

  -- si el lote quedó sin vino, pasa a agotado
  if not exists (
    select 1 from movimiento_vino_items i join movimientos_vino m on m.id = i.movimiento_id
    where i.lote_id = e.lote_id and m.estado = 'confirmado' group by i.vasija_id having sum(i.litros) > 0
  ) then
    update lotes_vino set estado = 'agotado' where id = e.lote_id and estado <> 'agotado';
  end if;

  return jsonb_build_object('movimiento_numero', (v_mov->>'numero')::int, 'produccion_numero', v_prod_nro,
                            'merma_l', v_usados - v_envasado);
end $$;

-- ---------------------------------------------------------------------
-- Anular: planificado (internos o enólogo) | embotellado (solo admin: devuelve el vino,
-- saca las botellas y devuelve los insumos)
-- ---------------------------------------------------------------------
create or replace function anular_embotellado(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare e embotellados%rowtype;
begin
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indicá el motivo de la anulación'; end if;
  select * into e from embotellados where id = p_id for update;
  if not found then raise exception 'El embotellado no existe'; end if;
  if e.estado = 'anulado' then raise exception 'El embotellado ya está anulado'; end if;
  if e.estado = 'planificado' then
    if not (es_interno() or es_enologo()) then raise exception 'Sin permiso'; end if;
  else
    if not es_admin() then raise exception 'Un embotellado registrado lo anula un administrador'; end if;
    perform anular_movimiento_vino(e.movimiento_id, 'Anulación del embotellado ' || e.codigo || ': ' || btrim(p_motivo));
    perform set_config('bodega.anulando_embotellado', 'si', true);
    perform anular_produccion(e.produccion_id);
    perform set_config('bodega.anulando_embotellado', '', true);
    update lotes_vino set estado = 'listo' where id = e.lote_id and estado = 'agotado';
  end if;
  update embotellados set estado = 'anulado', anulado_por = auth.uid(), anulado_en = now(),
         motivo_anulacion = btrim(p_motivo) where id = p_id;
end $$;

-- La producción de un embotellado se anula desde el embotellado (que también devuelve el vino).
create or replace function anular_produccion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pr producciones%rowtype;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into pr from producciones where id = p_id for update;
  if not found then raise exception 'Producción inexistente'; end if;
  if pr.anulada then raise exception 'La producción ya está anulada.'; end if;
  if exists (select 1 from embotellados where produccion_id = p_id and estado = 'embotellado')
     and coalesce(current_setting('bodega.anulando_embotellado', true), '') <> 'si' then
    raise exception 'Esta producción es el embotellado %: anulalo desde Bodega → Embotellado (así también vuelve el vino a las vasijas).',
      (select codigo from embotellados where produccion_id = p_id and estado = 'embotellado');
  end if;
  update producciones set anulada = true where id = p_id;
  insert into movimientos_deposito (deposito_id, fecha, producto_id, insumo_id, cantidad, tipo, produccion_id, nota, created_by)
  select deposito_id, current_date, producto_id, insumo_id, -cantidad, 'anulacion', p_id, 'Anulación producción #' || pr.numero, auth.uid()
  from movimientos_deposito where produccion_id = p_id and tipo in ('produccion', 'consumo');
  perform verificar_stock_deposito(pr.deposito_id);
end $$;

-- ---------------------------------------------------------------------
-- Trazabilidad hacia atrás: el lote y todos sus antecesores (cortes, divisiones, cambios de dueño)
-- ---------------------------------------------------------------------
create or replace function trazabilidad_lote(p_lote uuid)
returns table (lote_id uuid, nivel int, hijo_id uuid, litros_aportados numeric)
language sql stable security invoker set search_path = public as $$
  with recursive arbol(lote_id, nivel, hijo_id, litros_aportados, camino) as (
    select l.id, 0, null::uuid, null::numeric, array[l.id] from lotes_vino l where l.id = p_lote
    union all
    select x.padre, a.nivel + 1, a.lote_id, x.litros, a.camino || x.padre
    from arbol a
    join lateral (
      select lp.padre_id as padre, lp.litros from lote_padres lp where lp.lote_id = a.lote_id
      union
      select l.lote_padre_id, null::numeric from lotes_vino l
       where l.id = a.lote_id and l.lote_padre_id is not null
         and not exists (select 1 from lote_padres lp where lp.lote_id = a.lote_id and lp.padre_id = l.lote_padre_id)
    ) x on true
    where not x.padre = any (a.camino) and a.nivel < 20
  )
  select distinct on (lote_id) lote_id, nivel, hijo_id, litros_aportados from arbol order by lote_id, nivel
$$;

-- ---------------------------------------------------------------------
-- Flujo del vino: lo embotellado sale aparte de las otras salidas
-- ---------------------------------------------------------------------
create or replace function flujo_vino(p_desde date, p_hasta date)
returns table (origen text, destino text, litros numeric)
language sql stable security invoker set search_path = public as $$
  with it as (
    select m.tipo, m.merma_tipo, m.fecha_efecto, i.litros, m.detalle ? 'inventario_id' as inventario,
           m.detalle ? 'embotellado_id' as embotellado,
           (select l.regimen from lotes_vino l where l.id = i.lote_id) as regimen,
           exists (select 1 from encubados e where e.movimiento_id = m.id) as encubado
    from movimiento_vino_items i
    join movimientos_vino m on m.id = i.movimiento_id
    where m.estado = 'confirmado' and m.anulado_por_mov is null and m.tipo <> 'anulacion'
      and m.fecha_efecto <= p_hasta
  ), cat as (
    select case
             when fecha_efecto < p_desde then 'inicial'
             when tipo = 'saldo_inicial' then 'saldo_inicial'
             when tipo = 'ingreso' and encubado and regimen = 'terceros' then 'uva_terceros'
             when tipo = 'ingreso' and encubado then 'uva'
             when tipo = 'ingreso' then 'ingreso'
             when tipo = 'salida' and embotellado then 'embotellado'
             when tipo = 'salida' then 'salida'
             when tipo = 'merma' then 'merma:' || coalesce(merma_tipo, 'otro')
             when tipo = 'ajuste' and inventario then case when litros > 0 then 'inventario_mas' else 'inventario_menos' end
             when tipo = 'ajuste' then case when litros > 0 then 'ajuste_mas' else 'ajuste_menos' end
             else 'interno'
           end as cod, litros
    from it
  ), suma as (
    select cod, sum(litros) as l from cat where cod <> 'interno' group by cod
  )
  select x.origen, x.destino, x.litros from (
    select cod as origen, 'bodega' as destino, l as litros from suma where l > 0 and cod not in ('salida','embotellado','ajuste_menos','inventario_menos') and cod not like 'merma:%'
    union all
    select 'bodega', cod, -l from suma where l < 0
    union all
    select 'bodega', 'final', coalesce((select sum(l) from suma), 0) + coalesce((select sum(litros) from cat where cod = 'interno'), 0)
  ) x
  where x.litros > 0
  order by x.litros desc;
$$;

revoke execute on function planificar_embotellado(jsonb), controles_embotellado(uuid, int), insumos_embotellado(uuid, int),
  registrar_embotellado(uuid, jsonb), anular_embotellado(uuid, text), trazabilidad_lote(uuid)
  from public, anon, authenticated;
grant execute on function planificar_embotellado(jsonb), controles_embotellado(uuid, int), insumos_embotellado(uuid, int),
  registrar_embotellado(uuid, jsonb), anular_embotellado(uuid, text), trazabilidad_lote(uuid)
  to authenticated;
