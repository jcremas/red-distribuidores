-- =====================================================================
-- 0042 · Cortes planificados
--   Un enólogo arma un corte en borrador (lotes candidatos, litros de cada
--   uno, vasijas de destino) y ve antes de hacerlo:
--     · la composición resultante (varietal, añada, origen),
--     · el análisis estimado de cada parámetro según su método de mezcla
--       (ponderado, aproximado o solo rango; parametros_analisis.mezcla),
--     · el control de etiqueta (85 % para nombrar variedad o añada, cortes de
--       2 o 3 variedades, % a indicar; config_etiquetado),
--     · los controles (dueño, disponible, destino, calidad).
--   sugerir_corte() busca las proporciones que más se acercan a un objetivo
--   (valores de análisis, % mínimo de un varietal o una añada) dentro de los
--   límites de cada lote: es una búsqueda exhaustiva en una grilla, no IA.
--   El borrador no reserva litros. El jefe de enología (perfiles.jefe_enologia,
--   lo marca el admin; el admin también puede) lo aprueba: se registra el
--   movimiento de corte como pendiente, que reserva los litros. Ejecutarlo
--   (cualquier enólogo) confirma ese movimiento y nace el lote del corte.
--   El corte de prueba (muestra mezclada en laboratorio) guarda sus valores
--   medidos, puntaje y notas en el corte, para comparar con lo estimado.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Jefe de enología
-- ---------------------------------------------------------------------
alter table perfiles add column if not exists jefe_enologia boolean not null default false;
alter table perfiles drop constraint if exists perfiles_jefe_enologia_chk;
alter table perfiles add constraint perfiles_jefe_enologia_chk check (not jefe_enologia or rol = 'enologo');

grant update (jefe_enologia) on perfiles to authenticated;   -- la política perfil_admin deja solo al admin

create or replace function es_jefe_enologia() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and activo
                 and (rol = 'admin' or (rol = 'enologo' and jefe_enologia)))
$$;

-- ---------------------------------------------------------------------
-- Configuración: cómo se mezcla cada parámetro y reglas de etiquetado
-- ---------------------------------------------------------------------
alter table parametros_analisis add column if not exists mezcla text not null default 'aproximado';
alter table parametros_analisis drop constraint if exists parametros_analisis_mezcla_chk;
alter table parametros_analisis add constraint parametros_analisis_mezcla_chk
  check (mezcla in ('ponderado', 'aproximado', 'rango', 'no'));
update parametros_analisis set mezcla = case
    when codigo in ('alcohol', 'azucar', 'acidez_volatil', 'so2_total', 'extracto_seco', 'malico', 'lactico',
                    'cobre', 'sulfatos', 'cloruros') then 'ponderado'
    when codigo in ('acidez_total') then 'aproximado'
    when codigo in ('ph', 'so2_libre', 'intensidad_color', 'ipt', 'turbidez') then 'rango'
    when codigo in ('so2_molecular', 'nfa', 'densidad', 'co2') then 'no'
    else mezcla end;

create table if not exists config_etiquetado (
  id              int primary key default 1 check (id = 1),
  pct_varietal    numeric(5,2) not null default 85 check (pct_varietal between 50 and 100),
  pct_anada       numeric(5,2) not null default 85 check (pct_anada between 50 and 100),
  max_variedades  int not null default 3 check (max_variedades between 1 and 5),
  pct_indicar     numeric(5,2) not null default 10 check (pct_indicar between 0 and 50),
  fuente          text default 'INV, Digesto normativo (Res. 37/2025), Anexo D',
  updated_at      timestamptz not null default now()
);
insert into config_etiquetado (id) values (1) on conflict do nothing;
alter table config_etiquetado enable row level security;
drop policy if exists lee on config_etiquetado;
drop policy if exists enologo_edita on config_etiquetado;
create policy lee on config_etiquetado for select to authenticated using (ve_bodega());
create policy enologo_edita on config_etiquetado for update to authenticated using (es_jefe_enologia()) with check (es_jefe_enologia());
revoke all on config_etiquetado from public, anon, authenticated;
grant select on config_etiquetado to authenticated;
grant update (pct_varietal, pct_anada, max_variedades, pct_indicar, fuente) on config_etiquetado to authenticated;

-- ---------------------------------------------------------------------
-- Cortes
-- ---------------------------------------------------------------------
create sequence if not exists cortes_vino_nro;

create table if not exists cortes_vino (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null,
  nombre          text,
  estado          text not null default 'borrador' check (estado in ('borrador', 'aprobado', 'ejecutado', 'descartado')),
  nombre_lote     text,                       -- nombre del lote que nace
  color           text check (color is null or color in ('tinto', 'blanco', 'rosado', 'naranjo')),
  estado_lote     text check (estado_lote is null or estado_lote in ('mosto', 'en_fermentacion', 'vino_nuevo', 'en_crianza', 'estabilizado', 'listo')),
  fecha_plan      date,
  objetivo        jsonb,                      -- último objetivo del optimizador
  notas           text,
  prueba_fecha    date,
  prueba_puntaje  numeric(5,1) check (prueba_puntaje is null or prueba_puntaje between 0 and 100),
  prueba_notas    text,
  movimiento_id   uuid references movimientos_vino(id),
  lote_id         uuid references lotes_vino(id),
  motivo_descarte text,
  creado_por      uuid references perfiles(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  aprobado_por    uuid references perfiles(id),
  aprobado_en     timestamptz,
  ejecutado_por   uuid references perfiles(id),
  ejecutado_en    timestamptz,
  descartado_por  uuid references perfiles(id),
  descartado_en   timestamptz,
  constraint corte_aprobado_tiene_mov check (estado not in ('aprobado', 'ejecutado') or (movimiento_id is not null and lote_id is not null)),
  constraint corte_descartado_motivo check (estado <> 'descartado' or motivo_descarte is not null)
);
create unique index if not exists cortes_vino_codigo on cortes_vino (codigo);

create table if not exists corte_vino_lotes (
  corte_id  uuid not null references cortes_vino(id) on delete cascade,
  lote_id   uuid not null references lotes_vino(id),
  litros    numeric(12,2) not null default 0 check (litros >= 0),
  min_pct   numeric(5,2) check (min_pct is null or min_pct between 0 and 100),
  max_pct   numeric(5,2) check (max_pct is null or max_pct between 0 and 100),
  primary key (corte_id, lote_id),
  constraint corte_lote_rango check (min_pct is null or max_pct is null or min_pct <= max_pct)
);

create table if not exists corte_vino_destinos (
  corte_id  uuid not null references cortes_vino(id) on delete cascade,
  vasija_id uuid not null references vasijas(id),
  litros    numeric(12,2) not null check (litros > 0),
  primary key (corte_id, vasija_id)
);

create table if not exists corte_prueba_valores (
  corte_id     uuid not null references cortes_vino(id) on delete cascade,
  parametro_id uuid not null references parametros_analisis(id),
  valor        numeric not null,
  primary key (corte_id, parametro_id)
);

alter table cortes_vino enable row level security;
alter table corte_vino_lotes enable row level security;
alter table corte_vino_destinos enable row level security;
alter table corte_prueba_valores enable row level security;
drop policy if exists lee on cortes_vino;
drop policy if exists lee on corte_vino_lotes;
drop policy if exists lee on corte_vino_destinos;
drop policy if exists lee on corte_prueba_valores;
create policy lee on cortes_vino for select to authenticated using (ve_bodega());
create policy lee on corte_vino_lotes for select to authenticated using (ve_bodega());
create policy lee on corte_vino_destinos for select to authenticated using (ve_bodega());
create policy lee on corte_prueba_valores for select to authenticated using (ve_bodega());
revoke all on cortes_vino, corte_vino_lotes, corte_vino_destinos, corte_prueba_valores from public, anon, authenticated;
grant select on cortes_vino, corte_vino_lotes, corte_vino_destinos, corte_prueba_valores to authenticated;
revoke all on sequence cortes_vino_nro from public, anon, authenticated;

-- Disponible de un lote (saldo − reservado de movimientos pendientes)
create or replace function _disponible_lote(p_lote uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(disponible, 0)), 0) from v_existencias where lote_id = p_lote
$$;

-- ---------------------------------------------------------------------
-- Guardar el borrador (cualquier enólogo; el admin también)
--   p: {id?, nombre, nombre_lote, color, estado_lote, fecha_plan, notas,
--       lotes: [{lote_id, litros, min_pct, max_pct}], destinos: [{vasija_id, litros}],
--       objetivo?}  — las listas que vienen reemplazan las guardadas
-- ---------------------------------------------------------------------
create or replace function guardar_corte(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; c cortes_vino%rowtype; it jsonb;
begin
  if not es_enologo() then raise exception 'Solo el enólogo planifica cortes'; end if;
  if v_id is null then
    insert into cortes_vino (codigo, nombre)
    values ('C' || to_char(current_date, 'YY') || '-' || lpad(nextval('cortes_vino_nro')::text, 4, '0'),
            nullif(btrim(p->>'nombre'), ''))
    returning id into v_id;
  end if;
  select * into c from cortes_vino where id = v_id for update;
  if not found then raise exception 'El corte no existe'; end if;
  if c.estado <> 'borrador' then raise exception 'El corte % ya está %: no se modifica.', c.codigo, c.estado; end if;

  update cortes_vino set
    nombre = case when p ? 'nombre' then nullif(btrim(p->>'nombre'), '') else nombre end,
    nombre_lote = case when p ? 'nombre_lote' then nullif(btrim(p->>'nombre_lote'), '') else nombre_lote end,
    color = case when p ? 'color' then nullif(p->>'color', '') else color end,
    estado_lote = case when p ? 'estado_lote' then nullif(p->>'estado_lote', '') else estado_lote end,
    fecha_plan = case when p ? 'fecha_plan' then nullif(p->>'fecha_plan', '')::date else fecha_plan end,
    notas = case when p ? 'notas' then nullif(btrim(p->>'notas'), '') else notas end,
    objetivo = case when p ? 'objetivo' then p->'objetivo' else objetivo end,
    actualizado_en = now()
  where id = v_id;

  if jsonb_typeof(p->'lotes') = 'array' then
    delete from corte_vino_lotes where corte_id = v_id;
    for it in select * from jsonb_array_elements(p->'lotes') loop
      if nullif(it->>'lote_id', '') is null then continue; end if;
      if not exists (select 1 from lotes_vino where id = (it->>'lote_id')::uuid) then raise exception 'El lote no existe'; end if;
      if exists (select 1 from lotes_vino where id = (it->>'lote_id')::uuid and propietario_id is not null) then
        raise exception 'El lote % es de un tercero: solo se planifican cortes de vino propio.',
          (select codigo from lotes_vino where id = (it->>'lote_id')::uuid);
      end if;
      insert into corte_vino_lotes (corte_id, lote_id, litros, min_pct, max_pct)
      values (v_id, (it->>'lote_id')::uuid, coalesce(nullif(it->>'litros', '')::numeric, 0),
              nullif(it->>'min_pct', '')::numeric, nullif(it->>'max_pct', '')::numeric)
      on conflict (corte_id, lote_id) do update set litros = excluded.litros, min_pct = excluded.min_pct, max_pct = excluded.max_pct;
    end loop;
  end if;
  if jsonb_typeof(p->'destinos') = 'array' then
    delete from corte_vino_destinos where corte_id = v_id;
    for it in select * from jsonb_array_elements(p->'destinos') loop
      if nullif(it->>'vasija_id', '') is null or coalesce(nullif(it->>'litros', '')::numeric, 0) <= 0 then continue; end if;
      if not exists (select 1 from vasijas where id = (it->>'vasija_id')::uuid) then raise exception 'La vasija no existe'; end if;
      insert into corte_vino_destinos (corte_id, vasija_id, litros)
      values (v_id, (it->>'vasija_id')::uuid, (it->>'litros')::numeric)
      on conflict (corte_id, vasija_id) do update set litros = corte_vino_destinos.litros + excluded.litros;
    end loop;
  end if;

  -- color por defecto: el de los lotes, si es uno solo
  update cortes_vino set color = (select min(l.color) from corte_vino_lotes cl join lotes_vino l on l.id = cl.lote_id
                                   where cl.corte_id = v_id having count(distinct l.color) = 1)
   where id = v_id and color is null;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Resultado estimado
-- ---------------------------------------------------------------------
-- Composición del corte, ponderada por los litros de cada lote
create or replace function composicion_corte(p_corte uuid)
returns table (varietal text, anada int, origen text, pct numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_total numeric;
begin
  if not ve_bodega() then raise exception 'Sin permiso'; end if;
  select sum(litros) into v_total from corte_vino_lotes where corte_id = p_corte and litros > 0;
  if coalesce(v_total, 0) = 0 then return; end if;
  return query
  select c.varietal, c.anada, c.origen, round(sum(c.pct * cl.litros) / v_total, 2)
  from corte_vino_lotes cl join lote_composicion c on c.lote_id = cl.lote_id
  where cl.corte_id = p_corte and cl.litros > 0
  group by c.varietal, c.anada, c.origen
  order by 4 desc, 1;
end $$;

-- Análisis estimado: último valor de cada lote, mezclado según parametros_analisis.mezcla.
-- cubre_pct = % de los litros del corte que tienen ese dato; con menos de 100 el estimado es parcial.
-- fuera: alto | bajo contra el límite de alerta del color del corte (para "rango", si algún extremo lo pasa).
create or replace function estimar_corte(p_corte uuid)
returns table (parametro_id uuid, codigo text, nombre text, unidad text, decimales smallint, metodo text,
               valor numeric, minimo numeric, maximo numeric, cubre_pct numeric, fuera text, prueba numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_total numeric; v_color text;
begin
  if not ve_bodega() then raise exception 'Sin permiso'; end if;
  select sum(litros) into v_total from corte_vino_lotes where corte_id = p_corte and litros > 0;
  select color into v_color from cortes_vino where id = p_corte;
  return query
  with d as (
    select u.parametro_id, u.valor, cl.litros
    from corte_vino_lotes cl join v_analisis_ultimos u on u.lote_id = cl.lote_id
    where cl.corte_id = p_corte and cl.litros > 0
  ), a as (
    select pa.id, pa.codigo, pa.nombre, pa.unidad, pa.decimales, pa.mezcla, pa.orden,
           sum(d.valor * d.litros) / nullif(sum(d.litros), 0) as pond,
           min(d.valor) as mn, max(d.valor) as mx,
           round(100 * sum(d.litros) / nullif(v_total, 0), 1) as cubre
    from parametros_analisis pa join d on d.parametro_id = pa.id
    where pa.activo and pa.mezcla <> 'no' and not pa.calculado
    group by pa.id
  )
  select a.id, a.codigo, a.nombre, a.unidad, a.decimales, a.mezcla,
         case when a.mezcla in ('ponderado', 'aproximado') then round(a.pond, a.decimales + 1) end,
         a.mn, a.mx, a.cubre,
         case when a.mezcla in ('ponderado', 'aproximado') then
                case when lim.alerta_max is not null and a.pond > lim.alerta_max then 'alto'
                     when lim.alerta_min is not null and a.pond < lim.alerta_min then 'bajo' end
              else
                case when lim.alerta_max is not null and a.mx > lim.alerta_max then 'alto'
                     when lim.alerta_min is not null and a.mn < lim.alerta_min then 'bajo' end
         end,
         pv.valor
  from a
  left join v_limites_analisis lim on lim.parametro_id = a.id and lim.color is not distinct from v_color
  left join corte_prueba_valores pv on pv.corte_id = p_corte and pv.parametro_id = a.id
  order by a.orden, a.codigo;
end $$;

-- Etiqueta posible según config_etiquetado (por defecto el Anexo D del Digesto del INV)
create or replace function etiqueta_corte(p_corte uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  cf config_etiquetado%rowtype; v_var jsonb; v_anada record; v_nombres text[] := '{}'; v_suma numeric := 0;
  v_avisos text[] := '{}'; v_nombre text; v_tipo text; r record; i int := 0; v_indicar text[] := '{}';
begin
  if not ve_bodega() then raise exception 'Sin permiso'; end if;
  select * into cf from config_etiquetado where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object('varietal', x.varietal, 'pct', x.pct) order by x.pct desc, x.varietal), '[]')
    into v_var from (select c.varietal, sum(c.pct) as pct from composicion_corte(p_corte) c group by c.varietal) x;
  if jsonb_array_length(v_var) = 0 then
    return jsonb_build_object('nombre', null, 'tipo', 'sin_datos', 'varietales', v_var,
                              'avisos', jsonb_build_array('Cargá litros a los lotes para ver la etiqueta posible.'));
  end if;

  -- variedad: una sola si llega al %; si no, 2 o 3 en orden decreciente que sumen el %
  for r in select (e->>'varietal') as varietal, (e->>'pct')::numeric as pct from jsonb_array_elements(v_var) e loop
    i := i + 1;
    exit when i > cf.max_variedades or v_suma >= cf.pct_varietal;
    v_nombres := v_nombres || r.varietal; v_suma := v_suma + r.pct;
    if r.pct < cf.pct_indicar then v_indicar := v_indicar || format('%s (%s %%)', r.varietal, trim_scale(round(r.pct, 1))); end if;
  end loop;
  if v_suma >= cf.pct_varietal then
    v_tipo := case when cardinality(v_nombres) = 1 then 'varietal' else 'multivarietal' end;
    v_nombre := array_to_string(v_nombres, ' – ');
    if cardinality(v_indicar) > 0 then
      v_avisos := v_avisos || ('Hay que indicar el % de: ' || array_to_string(v_indicar, ', ') || '.');
    end if;
  else
    v_tipo := 'sin_variedad'; v_nombre := null;
    v_avisos := v_avisos || format('Ninguna combinación de hasta %s variedades llega al %s %%: no se puede nombrar la variedad (corte o blend).',
                                   cf.max_variedades, trim_scale(cf.pct_varietal));
  end if;

  -- añada
  select x.anada, x.pct into v_anada from (
    select c.anada, sum(c.pct) as pct from composicion_corte(p_corte) c where c.anada is not null group by c.anada
  ) x order by x.pct desc limit 1;
  if v_anada.anada is not null and v_anada.pct >= cf.pct_anada then
    v_nombre := concat_ws(' ', coalesce(v_nombre, 'Corte'), v_anada.anada::text);
  elsif v_anada.anada is not null then
    v_avisos := v_avisos || format('La añada %s llega al %s %%: hace falta el %s %% para ponerla en la etiqueta.',
                                   v_anada.anada, trim_scale(round(v_anada.pct, 1)), trim_scale(cf.pct_anada));
  end if;
  if exists (select 1 from corte_vino_lotes cl where cl.corte_id = p_corte and cl.litros > 0
             and not exists (select 1 from lote_composicion c where c.lote_id = cl.lote_id)) then
    v_avisos := v_avisos || 'Hay lotes sin composición cargada: la etiqueta puede no ser correcta.'::text;
  end if;
  return jsonb_build_object('nombre', v_nombre, 'tipo', v_tipo, 'varietales', v_var,
                            'anada', v_anada.anada, 'anada_pct', v_anada.pct, 'avisos', to_jsonb(v_avisos),
                            'regla', jsonb_build_object('pct_varietal', cf.pct_varietal, 'pct_anada', cf.pct_anada,
                                                        'max_variedades', cf.max_variedades, 'pct_indicar', cf.pct_indicar,
                                                        'fuente', cf.fuente));
end $$;

-- Controles antes de aprobar: bloqueo | alerta
create or replace function controles_corte(p_corte uuid)
returns table (nivel text, control text, detalle text)
language plpgsql stable security definer set search_path = public as $$
declare c cortes_vino%rowtype; v_total numeric; v_dest numeric; r record; v_cata record;
begin
  if not ve_bodega() then raise exception 'Sin permiso'; end if;
  select * into c from cortes_vino where id = p_corte;
  if not found then raise exception 'El corte no existe'; end if;
  select coalesce(sum(litros), 0) into v_total from corte_vino_lotes where corte_id = p_corte and litros > 0;
  select coalesce(sum(litros), 0) into v_dest from corte_vino_destinos where corte_id = p_corte;

  if (select count(*) from corte_vino_lotes where corte_id = p_corte and litros > 0) < 2 then
    nivel := 'bloqueo'; control := 'Lotes'; detalle := 'Un corte necesita al menos dos lotes con litros.'; return next;
  end if;
  if v_dest <> v_total then
    nivel := 'bloqueo'; control := 'Destino';
    detalle := format('Salen %s L de los lotes y las vasijas de destino reciben %s L: tienen que coincidir.', trim_scale(v_total), trim_scale(v_dest));
    return next;
  end if;
  if c.color is null then
    nivel := 'alerta'; control := 'Color'; detalle := 'Los lotes tienen colores distintos o sin cargar: indicá el color del corte.'; return next;
  end if;

  for r in
    select l.codigo, cl.litros, l.estado, l.propietario_id, _disponible_lote(l.id) as disp,
           cl.min_pct, cl.max_pct, round(100 * cl.litros / nullif(v_total, 0), 2) as pct
    from corte_vino_lotes cl join lotes_vino l on l.id = cl.lote_id
    where cl.corte_id = p_corte and cl.litros > 0 order by l.codigo
  loop
    if r.propietario_id is not null then
      nivel := 'bloqueo'; control := 'Dueño'; detalle := r.codigo || ' es de un tercero.'; return next;
    end if;
    if c.estado = 'borrador' and r.litros > r.disp then
      nivel := 'bloqueo'; control := 'Litros';
      detalle := format('%s: se usan %s L y hay %s L disponibles.', r.codigo, trim_scale(r.litros), trim_scale(r.disp)); return next;
    end if;
    if r.estado in ('mosto', 'en_fermentacion', 'agotado') then
      nivel := 'alerta'; control := 'Estado del lote';
      detalle := format('%s está en estado "%s".', r.codigo, replace(r.estado, '_', ' ')); return next;
    end if;
    if (r.min_pct is not null and r.pct < r.min_pct) or (r.max_pct is not null and r.pct > r.max_pct) then
      nivel := 'alerta'; control := 'Proporción';
      detalle := format('%s queda en %s %% (límite %s–%s %%).', r.codigo, trim_scale(r.pct),
                        coalesce(trim_scale(r.min_pct)::text, '0'), coalesce(trim_scale(r.max_pct)::text, '100')); return next;
    end if;
  end loop;

  for r in
    select v.codigo, v.capacidad_l, d.litros,
           (select coalesce(sum(e.saldo), 0) from v_existencias e where e.vasija_id = v.id
              and e.lote_id not in (select lote_id from corte_vino_lotes where corte_id = p_corte)) as otros
    from corte_vino_destinos d join vasijas v on v.id = d.vasija_id where d.corte_id = p_corte
  loop
    if r.otros > 0 then
      nivel := 'bloqueo'; control := 'Destino';
      detalle := format('La vasija %s tiene %s L de otro lote que no entra al corte.', r.codigo, trim_scale(r.otros)); return next;
    end if;
    if r.capacidad_l is not null and r.litros > r.capacidad_l then
      nivel := 'bloqueo'; control := 'Destino';
      detalle := format('La vasija %s tiene capacidad para %s L y recibe %s L.', r.codigo, trim_scale(r.capacidad_l), trim_scale(r.litros)); return next;
    end if;
  end loop;

  for r in
    select e.nombre, e.fuera, e.cubre_pct, e.unidad, e.valor, e.minimo, e.maximo, e.metodo
    from estimar_corte(p_corte) e where e.fuera is not null
  loop
    nivel := 'alerta'; control := 'Análisis estimado';
    detalle := format('%s queda %s (%s %s)%s.', r.nombre, r.fuera,
                      coalesce(trim_scale(r.valor)::text, trim_scale(r.minimo) || '–' || trim_scale(r.maximo)), coalesce(r.unidad, ''),
                      case when r.cubre_pct < 100 then format(', con datos del %s %% del vino', trim_scale(r.cubre_pct)) else '' end);
    return next;
  end loop;

  for r in select l.codigo, l.id from corte_vino_lotes cl join lotes_vino l on l.id = cl.lote_id
           where cl.corte_id = p_corte and cl.litros > 0 order by l.codigo loop
    if not exists (select 1 from analisis_vino a where a.lote_id = r.id and a.fecha_muestra >= current_date - 90) then
      nivel := 'alerta'; control := 'Análisis'; detalle := r.codigo || ' no tiene análisis de los últimos 90 días.'; return next;
    end if;
    select ct.dictamen, ct.fecha into v_cata from catas ct where ct.lote_id = r.id order by ct.fecha desc, ct.numero desc limit 1;
    if found and v_cata.dictamen in ('corregir', 'descartar') then
      nivel := 'alerta'; control := 'Cata';
      detalle := format('La última cata de %s (%s) dio "%s".', r.codigo, to_char(v_cata.fecha, 'DD/MM/YYYY'), v_cata.dictamen); return next;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Optimizador: busca en una grilla de porcentajes (paso 1 % con hasta 3 lotes,
-- 2 % con 4, 5 % con 5 y 10 % con 6) las combinaciones que mejor cumplen el objetivo.
--   p: {total_litros, parametros: [{codigo, valor, peso?}], varietales: [{varietal, min_pct}],
--       anada: {anada, min_pct}, paso?}
--   Límites por lote: min_pct / max_pct de corte_vino_lotes y su disponible.
--   puntaje = Σ peso × ((estimado − objetivo) / objetivo)²  (0 = perfecto)
-- ---------------------------------------------------------------------
create or replace function sugerir_corte(p_corte uuid, p jsonb)
returns table (rango int, puntaje numeric, mezcla jsonb, estimado jsonb, composicion jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_n int; v_total numeric := nullif(p->>'total_litros', '')::numeric; v_paso int;
begin
  if not es_enologo() then raise exception 'Solo el enólogo usa el optimizador'; end if;
  if v_total is null or v_total <= 0 then raise exception 'Indicá cuántos litros querés que tenga el corte.'; end if;
  select count(*) into v_n from corte_vino_lotes where corte_id = p_corte;
  if v_n < 2 then raise exception 'Agregá al menos dos lotes candidatos.'; end if;
  if v_n > 6 then raise exception 'El optimizador trabaja con hasta 6 lotes candidatos.'; end if;
  v_paso := coalesce(nullif(p->>'paso', '')::int, case when v_n <= 3 then 1 when v_n = 4 then 2 when v_n = 5 then 5 else 10 end);
  if v_paso < 1 or v_paso > 25 then raise exception 'Paso inválido.'; end if;

  return query
  with recursive b as (
    select row_number() over (order by l.codigo)::int as i, cl.lote_id, l.codigo,
           coalesce(cl.min_pct, 0) as lo,
           least(coalesce(cl.max_pct, 100), floor(100 * _disponible_lote(cl.lote_id) / v_total)) as hi
    from corte_vino_lotes cl join lotes_vino l on l.id = cl.lote_id
    where cl.corte_id = p_corte
  ), c(arr, s, k) as (
    select array[x], x, 1 from b cross join generate_series(0, 100, v_paso) x where b.i = 1 and x between b.lo and b.hi
    union all
    select c.arr || x, c.s + x, c.k + 1
    from c join b on b.i = c.k + 1 cross join generate_series(0, 100, v_paso) x
    where c.k + 1 < v_n and c.s + x <= 100 and x between b.lo and b.hi
  ), combos as (
    select row_number() over () as id, c.arr || (100 - c.s) as arr
    from c join b on b.i = v_n
    where c.k = v_n - 1 and (100 - c.s) between b.lo and b.hi
    limit 60000
  ), x as (
    select co.id, b.lote_id, b.codigo, co.arr[b.i]::numeric as pct from combos co cross join b
  ), ult as (
    select u.lote_id, u.codigo, u.valor from v_analisis_ultimos u where u.lote_id in (select b.lote_id from b)
  ), obj as (
    select e->>'codigo' as codigo, (e->>'valor')::numeric as valor, coalesce(nullif(e->>'peso', '')::numeric, 1) as peso
    from jsonb_array_elements(coalesce(p->'parametros', '[]')) e
    where nullif(e->>'valor', '') is not null and (e->>'valor')::numeric <> 0
  ), est as (
    select x.id, o.codigo, o.valor as objetivo, o.peso,
           sum(x.pct * u.valor) / nullif(sum(x.pct) filter (where u.valor is not null), 0) as v
    from x cross join obj o
    left join ult u on u.lote_id = x.lote_id and u.codigo = o.codigo
    where x.pct > 0
    group by x.id, o.codigo, o.valor, o.peso
  ), comp as (
    select x.id, lc.varietal, lc.anada, sum(x.pct * lc.pct) / 100 as pct
    from x join lote_composicion lc on lc.lote_id = x.lote_id
    where x.pct > 0 group by x.id, lc.varietal, lc.anada
  ), validas as (
    select co.id from combos co
    where not exists (
      select 1 from jsonb_array_elements(coalesce(p->'varietales', '[]')) e
      where nullif(e->>'varietal', '') is not null
        and coalesce((select sum(cp.pct) from comp cp where cp.id = co.id and lower(cp.varietal) = lower(e->>'varietal')), 0)
            < coalesce(nullif(e->>'min_pct', '')::numeric, 0))
    and (nullif(p#>>'{anada,anada}', '') is null or
         coalesce((select sum(cp.pct) from comp cp where cp.id = co.id and cp.anada = (p#>>'{anada,anada}')::int), 0)
           >= coalesce(nullif(p#>>'{anada,min_pct}', '')::numeric, 0))
  ), punt as (
    select v.id, coalesce(sum(e.peso * power((e.v - e.objetivo) / e.objetivo, 2)), 0) as score,
           count(e.v) as con_dato
    from validas v left join est e on e.id = v.id
    group by v.id
  ), top as (
    select pt.id, pt.score, row_number() over (order by pt.score, pt.id)::int as rk
    from punt pt order by pt.score, pt.id limit 5
  )
  select t.rk, round(t.score, 6),
         (select jsonb_agg(jsonb_build_object('lote_id', x.lote_id, 'codigo', x.codigo, 'pct', x.pct,
                                              'litros', round(v_total * x.pct / 100, 2)) order by x.codigo)
            from x where x.id = t.id and x.pct > 0),
         (select coalesce(jsonb_agg(jsonb_build_object('codigo', e.codigo, 'objetivo', e.objetivo, 'estimado', round(e.v, 3))
                                    order by e.codigo), '[]') from est e where e.id = t.id),
         (select coalesce(jsonb_agg(jsonb_build_object('varietal', cp.varietal, 'pct', round(cp.pct, 1)) order by cp.pct desc), '[]')
            from (select cp.varietal, sum(cp.pct) as pct from comp cp where cp.id = t.id group by cp.varietal) cp)
  from top t order by t.rk;
end $$;

-- Aplica una sugerencia (o cualquier reparto) al borrador: litros por lote
create or replace function aplicar_mezcla_corte(p_corte uuid, p_mezcla jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c cortes_vino%rowtype;
begin
  if not es_enologo() then raise exception 'Solo el enólogo planifica cortes'; end if;
  select * into c from cortes_vino where id = p_corte for update;
  if not found or c.estado <> 'borrador' then raise exception 'Solo se modifica un corte en borrador.'; end if;
  update corte_vino_lotes cl set litros = coalesce((
           select (e->>'litros')::numeric from jsonb_array_elements(p_mezcla) e where (e->>'lote_id')::uuid = cl.lote_id), 0)
   where cl.corte_id = p_corte;
  -- con una sola vasija de destino, recibe todo
  if (select count(*) from corte_vino_destinos where corte_id = p_corte) = 1 then
    update corte_vino_destinos set litros = (select sum(litros) from corte_vino_lotes where corte_id = p_corte)
     where corte_id = p_corte;
  end if;
  update cortes_vino set actualizado_en = now() where id = p_corte;
end $$;

-- ---------------------------------------------------------------------
-- Corte de prueba (muestra mezclada en laboratorio)
--   p: {fecha, puntaje, notas, valores: {codigo: valor}}
-- ---------------------------------------------------------------------
create or replace function guardar_prueba_corte(p_corte uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c cortes_vino%rowtype; k text; v text; pa parametros_analisis%rowtype;
begin
  if not es_enologo() then raise exception 'Solo el enólogo carga el corte de prueba'; end if;
  select * into c from cortes_vino where id = p_corte for update;
  if not found then raise exception 'El corte no existe'; end if;
  if c.estado = 'descartado' then raise exception 'El corte está descartado.'; end if;
  update cortes_vino set prueba_fecha = coalesce(nullif(p->>'fecha', '')::date, current_date),
         prueba_puntaje = nullif(p->>'puntaje', '')::numeric, prueba_notas = nullif(btrim(p->>'notas'), ''),
         actualizado_en = now()
   where id = p_corte;
  delete from corte_prueba_valores where corte_id = p_corte;
  for k, v in select * from jsonb_each_text(coalesce(p->'valores', '{}')) loop
    if nullif(btrim(v), '') is null then continue; end if;
    select * into pa from parametros_analisis where codigo = k;
    if not found then raise exception 'Parámetro desconocido: %', k; end if;
    if (pa.minimo is not null and v::numeric < pa.minimo) or (pa.maximo is not null and v::numeric > pa.maximo) then
      raise exception '% = % está fuera del rango posible (%–%). Revisá la carga.', pa.nombre, v,
        coalesce(pa.minimo::text, '−'), coalesce(pa.maximo::text, '+');
    end if;
    insert into corte_prueba_valores (corte_id, parametro_id, valor) values (p_corte, pa.id, v::numeric);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Aprobar (jefe de enología): registra el movimiento de corte pendiente, que reserva los litros
-- ---------------------------------------------------------------------
create or replace function aprobar_corte(p_corte uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c cortes_vino%rowtype; v_items jsonb := '[]'; r record; e record; v_resta numeric; v_toma numeric;
  v_estado text; v_res jsonb; v_bloqueos text;
begin
  if not es_jefe_enologia() then raise exception 'Solo el jefe de enología aprueba cortes.'; end if;
  select * into c from cortes_vino where id = p_corte for update;
  if not found then raise exception 'El corte no existe'; end if;
  if c.estado <> 'borrador' then raise exception 'El corte % ya está %.', c.codigo, c.estado; end if;
  select string_agg(detalle, ' ') into v_bloqueos from controles_corte(p_corte) where nivel = 'bloqueo';
  if v_bloqueos is not null then raise exception 'No se puede aprobar: %', v_bloqueos; end if;

  -- de cada lote, los litros salen de sus vasijas con más disponible primero
  for r in select cl.lote_id, cl.litros from corte_vino_lotes cl where cl.corte_id = p_corte and cl.litros > 0 loop
    v_resta := r.litros;
    for e in select x.vasija_id, x.disponible from v_existencias x
             where x.lote_id = r.lote_id and x.disponible > 0 order by x.disponible desc, x.vasija_id loop
      exit when v_resta <= 0;
      v_toma := least(v_resta, e.disponible);
      v_items := v_items || jsonb_build_object('lote_id', r.lote_id, 'vasija_id', e.vasija_id, 'litros', -v_toma);
      v_resta := v_resta - v_toma;
    end loop;
    if v_resta > 0 then
      raise exception 'Al lote % le faltan % L disponibles.', (select codigo from lotes_vino where id = r.lote_id), trim_scale(v_resta);
    end if;
  end loop;
  for e in select d.vasija_id, d.litros from corte_vino_destinos d where d.corte_id = p_corte loop
    v_items := v_items || jsonb_build_object('lote', 'nuevo', 'vasija_id', e.vasija_id, 'litros', e.litros);
  end loop;

  -- el lote nace en el estado menos avanzado de sus componentes, salvo que se indique otro
  v_estado := coalesce(c.estado_lote, (
    select l.estado from corte_vino_lotes cl join lotes_vino l on l.id = cl.lote_id
    where cl.corte_id = p_corte and cl.litros > 0 and l.estado <> 'agotado'
    order by array_position(array['mosto','en_fermentacion','vino_nuevo','en_crianza','estabilizado','listo'], l.estado)
    limit 1));

  v_res := registrar_movimiento_vino(jsonb_build_object(
    'tipo', 'corte', 'fecha_efecto', current_date,
    'motivo', 'Corte ' || c.codigo || coalesce(' · ' || c.nombre, ''),
    'detalle', jsonb_build_object('corte_id', c.id),
    'nuevo_lote', jsonb_build_object('nombre', coalesce(c.nombre_lote, c.nombre), 'color', c.color, 'estado', v_estado),
    'items', v_items), false);

  update cortes_vino set estado = 'aprobado', movimiento_id = (v_res->>'id')::uuid, lote_id = (v_res->>'lote_id')::uuid,
         aprobado_por = auth.uid(), aprobado_en = now(), actualizado_en = now()
   where id = p_corte;
  return v_res;
end $$;

-- Ejecutar (cualquier enólogo, una vez aprobado): confirma el movimiento
create or replace function ejecutar_corte(p_corte uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c cortes_vino%rowtype; r record;
begin
  if not es_enologo() then raise exception 'Solo el enólogo registra la ejecución del corte.'; end if;
  select * into c from cortes_vino where id = p_corte for update;
  if not found then raise exception 'El corte no existe'; end if;
  if c.estado <> 'aprobado' then raise exception 'Solo se ejecuta un corte aprobado (está %).', c.estado; end if;
  perform confirmar_movimiento_vino(c.movimiento_id);
  update cortes_vino set estado = 'ejecutado', ejecutado_por = auth.uid(), ejecutado_en = now(), actualizado_en = now()
   where id = p_corte;
  -- los lotes que quedaron sin vino pasan a agotado
  for r in select cl.lote_id from corte_vino_lotes cl where cl.corte_id = p_corte and cl.litros > 0 loop
    if coalesce((select sum(saldo) from v_existencias where lote_id = r.lote_id), 0) <= 0 then
      update lotes_vino set estado = 'agotado' where id = r.lote_id and estado <> 'agotado';
    end if;
  end loop;
end $$;

-- Descartar: un borrador (cualquier enólogo) o un aprobado (jefe de enología: anula el movimiento pendiente)
create or replace function descartar_corte(p_corte uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare c cortes_vino%rowtype; v_mot text := nullif(btrim(p_motivo), '');
begin
  if v_mot is null then raise exception 'Indicá el motivo.'; end if;
  select * into c from cortes_vino where id = p_corte for update;
  if not found then raise exception 'El corte no existe'; end if;
  if c.estado = 'borrador' then
    if not es_enologo() then raise exception 'Sin permiso'; end if;
  elsif c.estado = 'aprobado' then
    if not es_jefe_enologia() then raise exception 'Solo el jefe de enología descarta un corte aprobado.'; end if;
    perform anular_movimiento_vino(c.movimiento_id, 'Corte ' || c.codigo || ' descartado: ' || v_mot);
    update lotes_vino set estado = 'agotado' where id = c.lote_id;
  else
    raise exception 'Un corte % no se descarta (un corte ejecutado se anula desde Movimientos).', c.estado;
  end if;
  update cortes_vino set estado = 'descartado', motivo_descarte = v_mot, descartado_por = auth.uid(), descartado_en = now(),
         actualizado_en = now()
   where id = p_corte;
end $$;

-- ---------------------------------------------------------------------
-- Vista
-- ---------------------------------------------------------------------
create or replace view v_cortes with (security_invoker = on) as
select c.id, c.codigo, c.nombre, c.estado, c.nombre_lote, c.color, c.estado_lote, c.fecha_plan, c.notas,
       c.prueba_fecha, c.prueba_puntaje, c.prueba_notas, c.movimiento_id, c.lote_id, c.motivo_descarte,
       c.created_at, c.actualizado_en, c.aprobado_en, c.ejecutado_en, c.descartado_en, c.objetivo,
       nombre_perfil(c.creado_por) as creado_por_nombre, nombre_perfil(c.aprobado_por) as aprobado_por_nombre,
       nombre_perfil(c.ejecutado_por) as ejecutado_por_nombre,
       (select coalesce(sum(cl.litros), 0) from corte_vino_lotes cl where cl.corte_id = c.id) as litros,
       (select count(*) from corte_vino_lotes cl where cl.corte_id = c.id and cl.litros > 0) as lotes,
       (select string_agg(l.codigo, ', ' order by l.codigo) from corte_vino_lotes cl join lotes_vino l on l.id = cl.lote_id
         where cl.corte_id = c.id and cl.litros > 0) as lotes_codigos,
       m.numero as movimiento_numero, m.estado as movimiento_estado, (m.anulado_por_mov is not null) as movimiento_anulado,
       lr.codigo as lote_codigo
from cortes_vino c
left join movimientos_vino m on m.id = c.movimiento_id
left join lotes_vino lr on lr.id = c.lote_id;
revoke all on v_cortes from public, anon;
grant select on v_cortes to authenticated;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function _disponible_lote(uuid) from public, anon, authenticated;
revoke execute on function es_jefe_enologia(), guardar_corte(jsonb), composicion_corte(uuid), estimar_corte(uuid),
  etiqueta_corte(uuid), controles_corte(uuid), sugerir_corte(uuid, jsonb), aplicar_mezcla_corte(uuid, jsonb),
  guardar_prueba_corte(uuid, jsonb), aprobar_corte(uuid), ejecutar_corte(uuid), descartar_corte(uuid, text)
  from public, anon, authenticated;
grant execute on function es_jefe_enologia(), guardar_corte(jsonb), composicion_corte(uuid), estimar_corte(uuid),
  etiqueta_corte(uuid), controles_corte(uuid), sugerir_corte(uuid, jsonb), aplicar_mezcla_corte(uuid, jsonb),
  guardar_prueba_corte(uuid, jsonb), aprobar_corte(uuid), ejecutar_corte(uuid), descartar_corte(uuid, text)
  to authenticated;
