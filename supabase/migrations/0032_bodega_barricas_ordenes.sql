-- =====================================================================
-- 0032 · Bodega: barricas en grupo, rellenos y órdenes de trabajo
--   rellenos              relleno (ouillage) de barricas con vino del mismo lote
--                         desde una vasija de origen. En el saldo equivale a una
--                         merma por evaporación en el origen (las barricas
--                         vuelven a estar llenas): se registra como UN movimiento
--                         'merma' (evaporación) con los controles de siempre, y
--                         el detalle por barrica queda en relleno_barricas para
--                         seguir la evaporación de cada una.
--   v_barricas            barricas con su grupo, último relleno y evaporación.
--   ordenes_trabajo       tareas que el enólogo programa y asigna (trasiego,
--                         relleno, limpieza, análisis…); el operario las marca en
--                         curso y hechas (y puede vincular el movimiento).
--                         Aviso por email al asignado.
--   resumen_bodega()      suma órdenes vencidas y grupos de barricas sin relleno.
-- Aditiva.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rellenos de barricas
-- ---------------------------------------------------------------------
create table if not exists rellenos (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity,
  fecha            date not null default current_date,
  origen_vasija_id uuid not null references vasijas(id),
  lote_id          uuid not null references lotes_vino(id),
  litros           numeric(14,2) not null check (litros > 0),
  movimiento_id    uuid references movimientos_vino(id),
  id_cliente       text unique,
  notas            text,
  creado_por       uuid references perfiles(id) default auth.uid(),
  created_at       timestamptz not null default now()
);
create unique index if not exists rellenos_numero on rellenos (numero);

create table if not exists relleno_barricas (
  relleno_id uuid not null references rellenos(id) on delete cascade,
  vasija_id  uuid not null references vasijas(id),
  litros     numeric(10,2) not null check (litros > 0),
  primary key (relleno_id, vasija_id)
);
create index if not exists relleno_barricas_vasija on relleno_barricas (vasija_id);

alter table rellenos enable row level security;
alter table relleno_barricas enable row level security;
create policy lee on rellenos for select to authenticated using (ve_bodega());
create policy lee on relleno_barricas for select to authenticated using (ve_bodega());
revoke all on rellenos, relleno_barricas from anon, authenticated;
grant select on rellenos, relleno_barricas to authenticated;

--   p = { origen_vasija_id, fecha?, notas?, id_cliente?, barricas: [{vasija_id, litros}] }
create or replace function rellenar_barricas(p jsonb, p_confirmar boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_origen uuid := (p->>'origen_vasija_id')::uuid; v_lote uuid; v_n int; v_total numeric := 0;
  q rellenos%rowtype; it jsonb; v_vas uuid; v_l numeric; v_cod text; v_mov jsonb; v_barricas int := 0;
begin
  if not opera_bodega() then raise exception 'Sin permiso para registrar rellenos'; end if;
  if jsonb_typeof(p->'barricas') is distinct from 'array' or jsonb_array_length(p->'barricas') = 0 then
    raise exception 'Indicá las barricas que se rellenan';
  end if;
  if nullif(p->>'id_cliente', '') is not null then
    select * into q from rellenos where id_cliente = p->>'id_cliente';
    if found then
      if q.creado_por is distinct from auth.uid() then raise exception 'Identificador de carga repetido'; end if;
      return jsonb_build_object('id', q.id, 'numero', q.numero, 'litros', q.litros, 'repetido', true);
    end if;
  end if;

  select min(lote_id::text)::uuid, count(*) into v_lote, v_n from v_existencias where vasija_id = v_origen and saldo > 0;
  if v_n = 0 then raise exception 'La vasija de origen está vacía'; end if;
  if v_n > 1 then raise exception 'La vasija de origen tiene más de un lote'; end if;

  insert into rellenos (fecha, origen_vasija_id, lote_id, litros, id_cliente, notas)
  values (coalesce((p->>'fecha')::date, current_date), v_origen, v_lote, 1, nullif(p->>'id_cliente', ''), nullif(btrim(p->>'notas'), ''))
  returning * into q;

  for it in select * from jsonb_array_elements(p->'barricas') loop
    v_vas := (it->>'vasija_id')::uuid; v_l := (it->>'litros')::numeric;
    continue when v_l is null or v_l = 0;
    if v_l < 0 then raise exception 'Los litros del relleno son positivos'; end if;
    if v_vas = v_origen then raise exception 'La vasija de origen no puede estar entre las rellenadas'; end if;
    select codigo into v_cod from vasijas where id = v_vas;
    if not found then raise exception 'La vasija no existe'; end if;
    if exists (select 1 from v_existencias where vasija_id = v_vas and saldo > 0 and lote_id <> v_lote)
       or not exists (select 1 from v_existencias where vasija_id = v_vas and saldo > 0 and lote_id = v_lote) then
      raise exception 'La barrica % no tiene el mismo vino que el origen (el relleno es con el mismo lote)', v_cod;
    end if;
    insert into relleno_barricas (relleno_id, vasija_id, litros) values (q.id, v_vas, v_l);
    v_total := v_total + v_l; v_barricas := v_barricas + 1;
  end loop;
  if v_total = 0 then raise exception 'Indicá cuántos litros lleva cada barrica'; end if;

  v_mov := registrar_movimiento_vino(jsonb_build_object(
    'tipo', 'merma', 'merma_tipo', 'evaporacion', 'fecha_efecto', q.fecha,
    'motivo', 'Relleno de barricas #' || q.numero,
    'notas', q.notas,
    'detalle', jsonb_build_object('relleno_id', q.id, 'barricas', v_barricas),
    'id_cliente', case when q.id_cliente is not null then 'relleno:' || q.id_cliente end,
    'items', jsonb_build_array(jsonb_build_object('lote_id', v_lote, 'vasija_id', v_origen, 'litros', -v_total))), p_confirmar);
  update rellenos set litros = v_total, movimiento_id = (v_mov->>'id')::uuid where id = q.id;
  return jsonb_build_object('id', q.id, 'numero', q.numero, 'litros', v_total, 'barricas', v_barricas,
                            'estado', v_mov->>'estado', 'movimiento', (v_mov->>'numero')::bigint);
end $$;

create or replace view v_rellenos with (security_invoker = on) as
select r.id, r.numero, r.fecha, r.litros, r.notas, r.created_at, r.origen_vasija_id, r.lote_id, r.movimiento_id,
       vo.codigo as origen, l.codigo as lote_codigo, l.nombre as lote_nombre,
       m.numero as movimiento_numero,
       case when m.estado = 'anulado' or m.anulado_por_mov is not null then 'anulado' else m.estado end as estado,
       (select count(*) from relleno_barricas b where b.relleno_id = r.id) as barricas,
       (select string_agg(distinct v.grupo, ', ') from relleno_barricas b join vasijas v on v.id = b.vasija_id
         where b.relleno_id = r.id) as grupos,
       nombre_perfil(r.creado_por) as creado_por_nombre
from rellenos r
join vasijas vo on vo.id = r.origen_vasija_id
join lotes_vino l on l.id = r.lote_id
left join movimientos_vino m on m.id = r.movimiento_id;

-- Barricas: último relleno y litros rellenados en los últimos 365 días (evaporación anual aproximada).
create or replace view v_barricas with (security_invoker = on) as
select v.id, v.codigo, v.grupo, v.capacidad_l, v.litros, v.ocupacion_pct, v.estado, v.limpia, v.activo,
       v.anio, v.usos, v.tonelero, v.tostado, v.sector, v.sector_id, v.establecimiento, v.establecimiento_id,
       v.lote_id, v.lote_codigo, v.lote_nombre, v.lote_color, v.lotes, v.orden,
       x.ultimo_relleno, coalesce(x.litros_12m, 0) as litros_12m, coalesce(x.rellenos_12m, 0) as rellenos_12m,
       case when v.capacidad_l > 0 then round(coalesce(x.litros_12m, 0) * 100 / v.capacidad_l, 2) end as evaporacion_pct
from v_vasijas v
left join lateral (
  select max(r.fecha) as ultimo_relleno,
         sum(b.litros) filter (where r.fecha > current_date - 365) as litros_12m,
         count(*) filter (where r.fecha > current_date - 365) as rellenos_12m
  from relleno_barricas b
  join rellenos r on r.id = b.relleno_id
  join movimientos_vino m on m.id = r.movimiento_id
  where b.vasija_id = v.id and m.estado <> 'anulado' and m.anulado_por_mov is null
) x on true
where v.tipo = 'barrica';

grant select on v_rellenos, v_barricas to authenticated;
revoke all on v_rellenos, v_barricas from anon;

-- ---------------------------------------------------------------------
-- Órdenes de trabajo
-- ---------------------------------------------------------------------
create table if not exists ordenes_trabajo (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity,
  titulo           text not null check (btrim(titulo) <> ''),
  tipo             text not null default 'otro'
                     check (tipo in ('trasiego','relleno','limpieza','analisis','tratamiento','control',
                                     'embotellado','mantenimiento','otro')),
  descripcion      text,
  lote_id          uuid references lotes_vino(id),
  fecha_programada date,
  prioridad        text not null default 'normal' check (prioridad in ('baja','normal','alta')),
  asignado_a       uuid references perfiles(id),
  estado           text not null default 'pendiente' check (estado in ('pendiente','en_curso','hecha','cancelada')),
  movimiento_id    uuid references movimientos_vino(id),
  nota_cierre      text,
  hecha_por        uuid references perfiles(id),
  hecha_en         timestamptz,
  creado_por       uuid references perfiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists ordenes_trabajo_numero on ordenes_trabajo (numero);
create index if not exists ordenes_trabajo_estado on ordenes_trabajo (estado, fecha_programada);

create table if not exists orden_trabajo_vasijas (
  orden_id  uuid not null references ordenes_trabajo(id) on delete cascade,
  vasija_id uuid not null references vasijas(id),
  primary key (orden_id, vasija_id)
);

alter table ordenes_trabajo enable row level security;
alter table orden_trabajo_vasijas enable row level security;
create policy lee on ordenes_trabajo for select to authenticated using (ve_bodega());
create policy lee on orden_trabajo_vasijas for select to authenticated using (ve_bodega());
revoke all on ordenes_trabajo, orden_trabajo_vasijas from anon, authenticated;
grant select on ordenes_trabajo, orden_trabajo_vasijas to authenticated;

-- Personal de bodega para asignar tareas (el enólogo no lee perfiles).
create or replace function personal_bodega()
returns table (id uuid, nombre text, rol text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.rol::text from perfiles p
  where p.activo and p.rol::text in ('admin','enologo','operario_bodega') and ve_bodega()
  order by p.nombre
$$;

--   p = { id?, titulo, tipo, descripcion?, lote_id?, fecha_programada?, prioridad?, asignado_a?, vasijas: [uuid] }
create or replace function guardar_orden_trabajo(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o ordenes_trabajo%rowtype; v_id uuid := nullif(p->>'id', '')::uuid;
  v_asig uuid := nullif(p->>'asignado_a', '')::uuid; v_antes uuid; v_vas text;
begin
  if not es_enologo() then raise exception 'Las órdenes de trabajo las carga el enólogo'; end if;
  if coalesce(btrim(p->>'titulo'), '') = '' then raise exception 'Indicá qué hay que hacer'; end if;
  if v_asig is not null and not exists (select 1 from perfiles where id = v_asig and activo
                                         and rol::text in ('admin','enologo','operario_bodega')) then
    raise exception 'La persona asignada no es del equipo de bodega';
  end if;
  if v_id is null then
    insert into ordenes_trabajo (titulo, tipo, descripcion, lote_id, fecha_programada, prioridad, asignado_a)
    values (btrim(p->>'titulo'), coalesce(nullif(p->>'tipo', ''), 'otro'), nullif(btrim(p->>'descripcion'), ''),
            nullif(p->>'lote_id', '')::uuid, nullif(p->>'fecha_programada', '')::date,
            coalesce(nullif(p->>'prioridad', ''), 'normal'), v_asig)
    returning * into o;
  else
    select asignado_a into v_antes from ordenes_trabajo where id = v_id for update;
    if not found then raise exception 'La orden no existe'; end if;
    update ordenes_trabajo
       set titulo = btrim(p->>'titulo'), tipo = coalesce(nullif(p->>'tipo', ''), 'otro'),
           descripcion = nullif(btrim(p->>'descripcion'), ''), lote_id = nullif(p->>'lote_id', '')::uuid,
           fecha_programada = nullif(p->>'fecha_programada', '')::date,
           prioridad = coalesce(nullif(p->>'prioridad', ''), 'normal'), asignado_a = v_asig, updated_at = now()
     where id = v_id and estado in ('pendiente','en_curso')
    returning * into o;
    if not found then raise exception 'Solo se edita una orden pendiente o en curso'; end if;
    delete from orden_trabajo_vasijas where orden_id = o.id;
  end if;
  if jsonb_typeof(p->'vasijas') = 'array' then
    insert into orden_trabajo_vasijas (orden_id, vasija_id)
    select distinct o.id, x::uuid from jsonb_array_elements_text(p->'vasijas') x where x <> '';
  end if;

  -- aviso al asignado (si cambió y no es quien la carga)
  if o.asignado_a is not null and o.asignado_a is distinct from v_antes then
    select string_agg(v.codigo, ', ' order by v.codigo) into v_vas
      from orden_trabajo_vasijas ov join vasijas v on v.id = ov.vasija_id where ov.orden_id = o.id;
    perform encolar_aviso('orden_trabajo', o.id, array[o.asignado_a],
      'Tenés una tarea en la bodega: ' || o.titulo, 'Nueva orden de trabajo Nº ' || o.numero,
      '<p><b>' || html_esc(o.titulo) || '</b></p>'
      || case when o.descripcion is not null then '<p>' || html_esc(o.descripcion) || '</p>' else '' end
      || case when v_vas is not null then '<p>Vasijas: ' || html_esc(v_vas) || '</p>' else '' end
      || case when o.fecha_programada is not null then '<p>Para el ' || to_char(o.fecha_programada, 'DD/MM/YYYY') || '</p>' else '' end
      || case when o.prioridad = 'alta' then '<p><b>Prioridad alta</b></p>' else '' end,
      '/bodega/ordenes', 'Ver la tarea');
  end if;
  return jsonb_build_object('id', o.id, 'numero', o.numero);
end $$;

-- pendiente → en_curso → hecha; el enólogo además cancela o reabre.
create or replace function avanzar_orden_trabajo(p_id uuid, p_estado text, p_nota text default null,
  p_movimiento_numero bigint default null)
returns void language plpgsql security definer set search_path = public as $$
declare o ordenes_trabajo%rowtype; v_mov uuid;
begin
  if not opera_bodega() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_trabajo where id = p_id for update;
  if not found then raise exception 'La orden no existe'; end if;
  if not es_enologo() then
    if o.asignado_a is not null and o.asignado_a <> auth.uid() then raise exception 'La orden está asignada a otra persona'; end if;
    if p_estado not in ('en_curso','hecha') then raise exception 'Solo el enólogo cancela o reabre una orden'; end if;
  end if;
  if p_estado not in ('pendiente','en_curso','hecha','cancelada') then raise exception 'Estado inválido'; end if;
  if o.estado in ('hecha','cancelada') and p_estado <> 'pendiente' then
    raise exception 'La orden ya está %', case o.estado when 'hecha' then 'hecha' else 'cancelada' end;
  end if;
  if p_estado = 'cancelada' and coalesce(btrim(p_nota), '') = '' then raise exception 'Indicá por qué se cancela'; end if;
  if p_movimiento_numero is not null then
    select id into v_mov from movimientos_vino where numero = p_movimiento_numero;
    if not found then raise exception 'No existe el movimiento Nº %', p_movimiento_numero; end if;
  end if;
  update ordenes_trabajo
     set estado = p_estado,
         nota_cierre = case when p_estado in ('hecha','cancelada') then nullif(btrim(p_nota), '') else nota_cierre end,
         movimiento_id = coalesce(v_mov, case when p_estado = 'pendiente' then null else movimiento_id end),
         hecha_por = case when p_estado in ('hecha','cancelada') then auth.uid() when p_estado = 'pendiente' then null else hecha_por end,
         hecha_en = case when p_estado in ('hecha','cancelada') then now() when p_estado = 'pendiente' then null else hecha_en end,
         asignado_a = case when p_estado = 'en_curso' and asignado_a is null then auth.uid() else asignado_a end,
         updated_at = now()
   where id = p_id;
end $$;

create or replace view v_ordenes_trabajo with (security_invoker = on) as
select o.id, o.numero, o.titulo, o.tipo, o.descripcion, o.lote_id, o.fecha_programada, o.prioridad, o.asignado_a,
       o.estado, o.movimiento_id, o.nota_cierre, o.hecha_en, o.created_at, o.updated_at,
       nombre_perfil(o.asignado_a) as asignado_nombre, nombre_perfil(o.creado_por) as creado_por_nombre,
       nombre_perfil(o.hecha_por) as hecha_por_nombre,
       l.codigo as lote_codigo, l.nombre as lote_nombre,
       (select m.numero from movimientos_vino m where m.id = o.movimiento_id) as movimiento_numero,
       (select string_agg(v.codigo, ', ' order by v.codigo) from orden_trabajo_vasijas ov join vasijas v on v.id = ov.vasija_id
         where ov.orden_id = o.id) as vasijas,
       (select coalesce(jsonb_agg(ov.vasija_id), '[]') from orden_trabajo_vasijas ov where ov.orden_id = o.id) as vasijas_ids,
       o.estado in ('pendiente','en_curso') and o.fecha_programada < current_date as vencida
from ordenes_trabajo o
left join lotes_vino l on l.id = o.lote_id;

grant select on v_ordenes_trabajo to authenticated;
revoke all on v_ordenes_trabajo from anon;

-- ---------------------------------------------------------------------
-- Tablero: suma órdenes vencidas y grupos de barricas sin relleno hace más de 30 días
-- ---------------------------------------------------------------------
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
    )
  );
$$;

revoke execute on function rellenar_barricas(jsonb, boolean), personal_bodega(), guardar_orden_trabajo(jsonb),
  avanzar_orden_trabajo(uuid, text, text, bigint), resumen_bodega(date, date) from public, anon, authenticated;
grant execute on function rellenar_barricas(jsonb, boolean), personal_bodega(), guardar_orden_trabajo(jsonb),
  avanzar_orden_trabajo(uuid, text, text, bigint), resumen_bodega(date, date) to authenticated;
