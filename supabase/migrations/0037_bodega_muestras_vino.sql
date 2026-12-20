-- =====================================================================
-- 0037 · Bodega: muestras de vino a granel (aprobación y calificación)
--   Un proveedor ofrece vino a granel: llega una muestra (código M<AA>-NNNN),
--   con proveedor, vino, litros ofrecidos y, aparte, su precio (solo internos:
--   el enólogo no ve plata, como en 0030).
--   - Se analiza y se cata con las mismas tablas de 0034: analisis_vino y
--     catas suman `muestra_id` (lote_id pasa a opcional: uno de los dos).
--     Las vistas de lotes no cambian (sus joins a lotes dejan afuera las muestras).
--   - Evaluación técnica (enólogo): aprobada | rechazada, calificación A/B/C.
--   - Decisión comercial (admin): comprada (litros) | descartada.
--   - Contraste: la muestra comprada se vincula al lote del vino recibido y
--     `v_muestras_contraste` compara parámetro por parámetro con la
--     tolerancia de `parametros_analisis.tolerancia_contraste`.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

create table if not exists muestras_vino (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity,
  codigo           text unique,
  proveedor_id     uuid references proveedores(id),
  proveedor_nombre text,                          -- si todavía no está dado de alta como proveedor
  color            text check (color in ('tinto','blanco','rosado','naranjo')),
  varietal         text,
  anada            int check (anada between 1900 and 2100),
  origen           text,
  descripcion      text,
  litros_ofrecidos numeric not null check (litros_ofrecidos > 0),
  fecha_recepcion  date not null default current_date,
  oferta_vence     date,
  ubicacion        text,                          -- dónde se guarda la contramuestra
  notas            text,
  estado           text not null default 'recibida'
                     check (estado in ('recibida','aprobada','rechazada','comprada','descartada')),
  calificacion     text check (calificacion in ('A','B','C')),
  motivo_evaluacion text,
  evaluada_por     uuid references perfiles(id),
  evaluada_en      timestamptz,
  litros_comprados numeric check (litros_comprados > 0),
  motivo_compra    text,
  compra_por       uuid references perfiles(id),
  compra_en        timestamptz,
  lote_id          uuid references lotes_vino(id),   -- el vino que entró por esta compra
  id_cliente       text unique,
  creado_por       uuid references perfiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint muestra_proveedor check (proveedor_id is not null or nullif(btrim(proveedor_nombre), '') is not null),
  constraint muestra_comprada check (estado <> 'comprada' or litros_comprados is not null)
);
create index if not exists muestras_vino_estado on muestras_vino (estado, fecha_recepcion);

-- Precio de la oferta: solo internos.
create table if not exists muestras_vino_precios (
  muestra_id     uuid primary key references muestras_vino(id) on delete cascade,
  precio_litro   numeric not null check (precio_litro >= 0),
  moneda         text not null default 'ARS' check (moneda in ('ARS','USD')),
  condiciones    text,                          -- plazo, flete, IVA…
  actualizado_por uuid references perfiles(id) default auth.uid(),
  updated_at     timestamptz not null default now()
);

create or replace function antes_muestra_vino() returns trigger
language plpgsql set search_path = public as $$
begin
  new.proveedor_nombre := nullif(btrim(new.proveedor_nombre), '');
  new.varietal := nullif(btrim(new.varietal), '');
  new.origen := nullif(btrim(new.origen), '');
  new.descripcion := nullif(btrim(new.descripcion), '');
  new.ubicacion := nullif(btrim(new.ubicacion), '');
  new.notas := nullif(btrim(new.notas), '');
  new.motivo_evaluacion := nullif(btrim(new.motivo_evaluacion), '');
  new.motivo_compra := nullif(btrim(new.motivo_compra), '');
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(auth.uid(), new.creado_por);
    new.estado := 'recibida';
    new.calificacion := null; new.evaluada_por := null; new.evaluada_en := null;
    new.litros_comprados := null; new.compra_por := null; new.compra_en := null; new.lote_id := null;
    new.codigo := 'M' || to_char(new.fecha_recepcion, 'YY') || '-' || lpad(new.numero::text, 4, '0');
    return new;
  end if;

  new.numero := old.numero; new.codigo := old.codigo; new.creado_por := old.creado_por;
  new.created_at := old.created_at; new.id_cliente := old.id_cliente; new.updated_at := now();

  if new.estado is distinct from old.estado then
    if new.estado in ('aprobada','rechazada') then
      if not es_enologo() then raise exception 'La muestra la evalúa el enólogo' using errcode = 'P0B37'; end if;
      if old.estado not in ('recibida','aprobada','rechazada') then
        raise exception 'La muestra ya tiene decisión de compra' using errcode = 'P0B37';
      end if;
      if new.estado = 'rechazada' and new.motivo_evaluacion is null then
        raise exception 'Indicá por qué se rechaza' using errcode = 'P0B37';
      end if;
      if new.estado = 'aprobada' and new.calificacion is null then
        raise exception 'Indicá la calificación (A, B o C)' using errcode = 'P0B37';
      end if;
      new.evaluada_por := auth.uid(); new.evaluada_en := now();
    elsif new.estado in ('comprada','descartada') then
      if not es_admin() then raise exception 'La decisión de compra la toma un administrador' using errcode = 'P0B37'; end if;
      if new.estado = 'comprada' and old.estado <> 'aprobada' then
        raise exception 'Solo se compra una muestra aprobada' using errcode = 'P0B37';
      end if;
      if new.estado = 'comprada' and new.litros_comprados > old.litros_ofrecidos then
        raise exception 'Se compran más litros (%) que los ofrecidos (%)', new.litros_comprados, old.litros_ofrecidos using errcode = 'P0B37';
      end if;
      if new.estado = 'descartada' and new.motivo_compra is null then
        raise exception 'Indicá por qué no se compra' using errcode = 'P0B37';
      end if;
      new.compra_por := auth.uid(); new.compra_en := now();
    elsif new.estado = 'recibida' then
      if not es_enologo() or old.estado not in ('aprobada','rechazada') then
        raise exception 'No se puede volver a evaluar esta muestra' using errcode = 'P0B37';
      end if;
      new.calificacion := null; new.evaluada_por := null; new.evaluada_en := null;
    end if;
  end if;
  if new.estado <> 'comprada' then new.litros_comprados := null; end if;
  if new.lote_id is distinct from old.lote_id then
    if new.estado <> 'comprada' then raise exception 'El lote se vincula a una muestra comprada' using errcode = 'P0B37'; end if;
    if not es_enologo() then raise exception 'El lote lo vincula el enólogo' using errcode = 'P0B37'; end if;
  end if;
  if new.calificacion is distinct from old.calificacion and new.estado = old.estado and not es_enologo() then
    raise exception 'La calificación la pone el enólogo' using errcode = 'P0B37';
  end if;
  return new;
end $$;
revoke execute on function antes_muestra_vino() from public, anon, authenticated;
drop trigger if exists antes_muestra_vino on muestras_vino;
create trigger antes_muestra_vino before insert or update on muestras_vino
  for each row execute function antes_muestra_vino();

create or replace function antes_precio_muestra() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_por := auth.uid(); new.updated_at := now();
  new.condiciones := nullif(btrim(new.condiciones), '');
  return new;
end $$;
revoke execute on function antes_precio_muestra() from public, anon, authenticated;
drop trigger if exists antes_precio_muestra on muestras_vino_precios;
create trigger antes_precio_muestra before insert or update on muestras_vino_precios
  for each row execute function antes_precio_muestra();

alter table muestras_vino enable row level security;
create policy lee on muestras_vino for select to authenticated using (ve_bodega());
create policy alta on muestras_vino for insert to authenticated with check (opera_bodega() or es_interno());
create policy edita on muestras_vino for update to authenticated using (es_enologo() or es_admin()) with check (es_enologo() or es_admin());
create policy borra on muestras_vino for delete to authenticated using (es_enologo() and estado in ('recibida','rechazada'));
revoke all on muestras_vino from anon, authenticated;
grant select, delete on muestras_vino to authenticated;
grant insert (proveedor_id, proveedor_nombre, color, varietal, anada, origen, descripcion, litros_ofrecidos,
              fecha_recepcion, oferta_vence, ubicacion, notas, id_cliente),
  update (proveedor_id, proveedor_nombre, color, varietal, anada, origen, descripcion, litros_ofrecidos,
          fecha_recepcion, oferta_vence, ubicacion, notas, estado, calificacion, motivo_evaluacion,
          litros_comprados, motivo_compra, lote_id)
  on muestras_vino to authenticated;

alter table muestras_vino_precios enable row level security;
create policy internos on muestras_vino_precios for all to authenticated using (es_interno()) with check (es_interno());
revoke all on muestras_vino_precios from anon, authenticated;
grant select, delete on muestras_vino_precios to authenticated;
grant insert (muestra_id, precio_litro, moneda, condiciones), update (precio_litro, moneda, condiciones)
  on muestras_vino_precios to authenticated;

-- ---------------------------------------------------------------------
-- Análisis y catas de una muestra (mismas tablas que los lotes)
-- ---------------------------------------------------------------------
alter table analisis_vino alter column lote_id drop not null;
alter table analisis_vino add column if not exists muestra_id uuid references muestras_vino(id) on delete cascade;
alter table analisis_vino add constraint analisis_destino check (num_nonnulls(lote_id, muestra_id) = 1);
create index if not exists analisis_vino_muestra on analisis_vino (muestra_id) where muestra_id is not null;

alter table catas alter column lote_id drop not null;
alter table catas add column if not exists muestra_id uuid references muestras_vino(id) on delete cascade;
alter table catas add constraint cata_destino check (num_nonnulls(lote_id, muestra_id) = 1);
create index if not exists catas_muestra on catas (muestra_id) where muestra_id is not null;
grant insert (muestra_id) on analisis_vino, catas to authenticated;

create or replace function antes_analisis_vino() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(auth.uid(), new.creado_por);
  else
    new.creado_por := old.creado_por; new.created_at := old.created_at;
    new.lote_id := old.lote_id; new.muestra_id := old.muestra_id; new.id_cliente := old.id_cliente;
  end if;
  new.laboratorio := nullif(btrim(new.laboratorio), '');
  new.protocolo := nullif(btrim(new.protocolo), '');
  new.notas := nullif(btrim(new.notas), '');
  return new;
end $$;
revoke execute on function antes_analisis_vino() from public, anon, authenticated;

create or replace function antes_cata() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.catador_id := coalesce(auth.uid(), new.catador_id);
  else
    new.catador_id := old.catador_id; new.created_at := old.created_at;
    new.lote_id := old.lote_id; new.muestra_id := old.muestra_id; new.id_cliente := old.id_cliente;
  end if;
  new.catadores := nullif(btrim(new.catadores), '');
  new.vista_color := nullif(btrim(new.vista_color), '');
  new.nariz_descriptores := nullif(btrim(new.nariz_descriptores), '');
  new.boca_descriptores := nullif(btrim(new.boca_descriptores), '');
  new.notas := nullif(btrim(new.notas), '');
  return new;
end $$;
revoke execute on function antes_cata() from public, anon, authenticated;

-- p = { lote_id | muestra_id, vasija_id?, fecha_muestra?, …, valores: {parametro_id: valor} }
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

  insert into analisis_vino (lote_id, muestra_id, vasija_id, fecha_muestra, fecha_resultado, laboratorio, protocolo, motivo, notas, id_cliente)
  values (nullif(p->>'lote_id', '')::uuid, nullif(p->>'muestra_id', '')::uuid, nullif(p->>'vasija_id', '')::uuid,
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
revoke execute on function guardar_analisis_vino(jsonb) from public, anon;
grant execute on function guardar_analisis_vino(jsonb) to authenticated;

-- Tolerancia para comparar la muestra con el vino recibido.
alter table parametros_analisis add column if not exists tolerancia_contraste numeric check (tolerancia_contraste >= 0);
update parametros_analisis p set tolerancia_contraste = x.t
from (values ('alcohol', 0.3), ('azucar', 1.0), ('acidez_total', 0.3), ('acidez_volatil', 0.10), ('ph', 0.10),
             ('so2_libre', 10), ('so2_total', 20), ('malico', 0.3), ('extracto_seco', 2), ('intensidad_color', 2),
             ('cobre', 0.2), ('sulfatos', 0.2), ('cloruros', 0.1)) as x(codigo, t)
where p.codigo = x.codigo and p.tolerancia_contraste is null;
grant insert (tolerancia_contraste), update (tolerancia_contraste) on parametros_analisis to authenticated;

-- ---------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------
-- Último valor de cada parámetro de cada muestra, con su alerta según el color.
create or replace view v_muestras_valores with (security_invoker = on) as
select u.muestra_id, u.parametro_id, u.codigo, u.valor, u.fecha_muestra,
       sentido_alerta(u.valor, lim.alerta_min, lim.alerta_max) as sentido
from (
  select distinct on (a.muestra_id, x.parametro_id) a.muestra_id, x.parametro_id, pa.codigo, x.valor, a.fecha_muestra
  from analisis_vino_valores x
  join analisis_vino a on a.id = x.analisis_id and a.muestra_id is not null
  join parametros_analisis pa on pa.id = x.parametro_id
  order by a.muestra_id, x.parametro_id, a.fecha_muestra desc, a.numero desc
) u
join muestras_vino m on m.id = u.muestra_id
join v_limites_analisis lim on lim.parametro_id = u.parametro_id and lim.color is not distinct from m.color;

create or replace view v_muestras_vino with (security_invoker = on) as
select m.*,
       case when m.proveedor_id is not null then nombre_propietario(m.proveedor_id) else m.proveedor_nombre end as proveedor,
       case when m.estado = 'recibida' and (an.n > 0 or ca.n > 0) then 'en_evaluacion' else m.estado end as etapa,
       coalesce(an.n, 0) as analisis, coalesce(ca.n, 0) as catas,
       ca.puntaje, ca.defectos, ca.dictamenes,
       coalesce(va.valores, '{}'::jsonb) as valores,
       coalesce(va.alertas, '{}'::jsonb) as alertas,
       so2_molecular((va.valores->>'so2_libre')::numeric, (va.valores->>'ph')::numeric) as so2_molecular,
       l.codigo as lote_codigo,
       nombre_perfil(m.evaluada_por) as evaluada_por_nombre, nombre_perfil(m.compra_por) as compra_por_nombre,
       nombre_perfil(m.creado_por) as creado_por_nombre
from muestras_vino m
left join lotes_vino l on l.id = m.lote_id
left join lateral (select count(*) as n from analisis_vino a where a.muestra_id = m.id) an on true
left join lateral (
  select count(*) as n, round(avg(c.puntaje), 1) as puntaje,
         (select coalesce(array_agg(distinct d), '{}') from catas c2, unnest(c2.defectos) d where c2.muestra_id = m.id) as defectos,
         array_remove(array_agg(c.dictamen order by c.fecha desc, c.numero desc), null) as dictamenes
  from catas c where c.muestra_id = m.id
) ca on true
left join lateral (
  select jsonb_object_agg(v.codigo, v.valor) as valores,
         jsonb_object_agg(v.codigo, v.sentido) filter (where v.sentido is not null) as alertas
  from v_muestras_valores v where v.muestra_id = m.id
) va on true;

-- Muestra comprada vs. vino recibido: último valor de cada parámetro en los dos.
create or replace view v_muestras_contraste with (security_invoker = on) as
select m.id as muestra_id, m.lote_id, mv.parametro_id, mv.codigo, pa.nombre, pa.unidad, pa.decimales,
       mv.valor as valor_muestra, mv.fecha_muestra as fecha_muestra,
       lu.valor as valor_lote, lu.fecha_muestra as fecha_lote,
       lu.valor - mv.valor as diferencia, pa.tolerancia_contraste as tolerancia,
       coalesce(abs(lu.valor - mv.valor) > pa.tolerancia_contraste, false) as fuera_tolerancia
from muestras_vino m
join v_muestras_valores mv on mv.muestra_id = m.id
join parametros_analisis pa on pa.id = mv.parametro_id
left join v_analisis_ultimos lu on lu.lote_id = m.lote_id and lu.parametro_id = mv.parametro_id
where m.lote_id is not null;

grant select on v_muestras_valores, v_muestras_vino, v_muestras_contraste to authenticated;
revoke all on v_muestras_valores, v_muestras_vino, v_muestras_contraste from anon;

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
    'recomendaciones', (select count(*) from v_recomendaciones where vigente and orden_id is null),
    'recomendaciones_altas', (select count(*) from v_recomendaciones where vigente and orden_id is null and prioridad = 'alta'),
    'muestras_sin_evaluar', (select count(*) from muestras_vino where estado = 'recibida'),
    'muestras_por_vencer', (select count(*) from muestras_vino where estado in ('recibida','aprobada')
                              and oferta_vence between current_date and current_date + 7),
    'muestras_fuera_tolerancia', (select count(distinct muestra_id) from v_muestras_contraste where fuera_tolerancia),
    'lotes_sin_analisis', (
      select count(*) from v_lotes l where l.litros > 0 and l.estado not in ('mosto','en_fermentacion')
        and not exists (select 1 from analisis_vino a where a.lote_id = l.id and a.fecha_muestra > current_date - 90)
    )
  );
$$;

revoke execute on function resumen_bodega(date, date) from public, anon, authenticated;
grant execute on function resumen_bodega(date, date) to authenticated;
