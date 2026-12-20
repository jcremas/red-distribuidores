-- =====================================================================
-- 0036 · Bodega: reglas combinadas y recomendaciones por lote (capa 1)
--   - reglas_bodega: condiciones (todas deben cumplirse) sobre el último
--     valor de cada parámetro, el SO₂ molecular, la última cata y el
--     estado del lote → una recomendación con prioridad y el tipo de orden
--     de trabajo que la resuelve. Las edita el enólogo.
--     Condiciones (jsonb, un objeto por condición):
--       {"codigo":"ph","sentido":"alto"|"bajo"}          fuera del límite de alerta del color
--       {"codigo":"azucar","op":">","valor":2}           comparación con un número
--       {"falta":"malico"}                                no hay valor cargado
--       {"defecto":"brett"} | {"dictamen":"corregir"}     última cata
--       {"estado":["vino_nuevo","en_crianza"]}            estado del lote
--   - recomendaciones_pospuestas: el enólogo pospone una recomendación
--     para un lote hasta una fecha.
--   - ordenes_trabajo.regla_id: la orden creada desde una recomendación
--     (mientras esté abierta, la recomendación muestra la orden).
--   - v_recomendaciones evalúa las reglas en cada lote con vino.
--   - Se suma el parámetro NFA (nitrógeno fácilmente asimilable).
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

insert into parametros_analisis (codigo, nombre, unidad, decimales, minimo, maximo, alerta_min, alerta_max, orden, fuente) values
  ('nfa', 'Nitrógeno fácilmente asimilable (NFA)', 'mg/L N', 0, 0, 1000, null, null, 15,
   'En mosto: con menos de 150 mg/L hay riesgo de fermentación lenta o detenida y de SH₂ (AWRI; Lallemand). Sin límite legal.')
on conflict (codigo) do nothing;

create table if not exists reglas_bodega (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique check (codigo ~ '^[a-z0-9_]+$'),
  nombre        text not null check (btrim(nombre) <> ''),
  recomendacion text not null check (btrim(recomendacion) <> ''),
  condiciones   jsonb not null,
  color         text check (color in ('tinto','blanco','rosado','naranjo')),
  prioridad     text not null default 'normal' check (prioridad in ('baja','normal','alta')),
  tipo_orden    text not null default 'otro'
                  check (tipo_orden in ('trasiego','relleno','limpieza','analisis','tratamiento','control',
                                        'embotellado','mantenimiento','otro')),
  titulo_orden  text,
  fuente        text,
  orden         int not null default 100,
  activo        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Valida la forma de cada condición (el front la escribe en texto y la traduce).
create or replace function antes_regla_bodega() returns trigger
language plpgsql set search_path = public as $$
declare e jsonb;
begin
  if jsonb_typeof(new.condiciones) <> 'array' or jsonb_array_length(new.condiciones) = 0 then
    raise exception 'La regla necesita al menos una condición' using errcode = 'P0B36';
  end if;
  for e in select * from jsonb_array_elements(new.condiciones) loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Condición mal formada: %', e using errcode = 'P0B36';
    elsif e ? 'defecto' then
      if not (e->>'defecto' = any(array['corcho_tca','brett','volatil','reduccion','oxidacion','microbiano','otro'])) then
        raise exception 'Defecto desconocido: %', e->>'defecto' using errcode = 'P0B36';
      end if;
    elsif e ? 'dictamen' then
      if not (e->>'dictamen' = any(array['apto','seguir','corregir','descartar'])) then
        raise exception 'Dictamen desconocido: %', e->>'dictamen' using errcode = 'P0B36';
      end if;
    elsif e ? 'estado' then
      if jsonb_typeof(e->'estado') <> 'array' or jsonb_array_length(e->'estado') = 0
         or exists (select 1 from jsonb_array_elements_text(e->'estado') s
                    where s not in ('mosto','en_fermentacion','vino_nuevo','en_crianza','estabilizado','listo')) then
        raise exception 'Estado de lote desconocido en %', e using errcode = 'P0B36';
      end if;
    elsif e ? 'falta' then
      if not exists (select 1 from parametros_analisis where codigo = e->>'falta') then
        raise exception 'Parámetro desconocido: %', e->>'falta' using errcode = 'P0B36';
      end if;
    elsif e ? 'codigo' then
      if not exists (select 1 from parametros_analisis where codigo = e->>'codigo') then
        raise exception 'Parámetro desconocido: %', e->>'codigo' using errcode = 'P0B36';
      end if;
      if e ? 'sentido' then
        if e->>'sentido' not in ('alto','bajo') then
          raise exception 'Use alto o bajo: %', e using errcode = 'P0B36';
        end if;
      elsif coalesce(e->>'op', '') not in ('>','>=','<','<=') or jsonb_typeof(e->'valor') <> 'number' then
        raise exception 'Comparación mal formada: %', e using errcode = 'P0B36';
      end if;
    else
      raise exception 'Condición mal formada: %', e using errcode = 'P0B36';
    end if;
  end loop;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function antes_regla_bodega() from public, anon, authenticated;
drop trigger if exists antes_regla_bodega on reglas_bodega;
create trigger antes_regla_bodega before insert or update on reglas_bodega
  for each row execute function antes_regla_bodega();

alter table reglas_bodega enable row level security;
create policy lee on reglas_bodega for select to authenticated using (ve_bodega());
create policy enologo_alta on reglas_bodega for insert to authenticated with check (es_enologo());
create policy enologo_edita on reglas_bodega for update to authenticated using (es_enologo()) with check (es_enologo());
create policy enologo_borra on reglas_bodega for delete to authenticated using (es_enologo());
revoke all on reglas_bodega from anon, authenticated;
grant select, insert, update, delete on reglas_bodega to authenticated;

create table if not exists recomendaciones_pospuestas (
  lote_id    uuid not null references lotes_vino(id) on delete cascade,
  regla_id   uuid not null references reglas_bodega(id) on delete cascade,
  hasta      date not null,
  nota       text,
  por        uuid references perfiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (lote_id, regla_id)
);
alter table recomendaciones_pospuestas enable row level security;
create policy lee on recomendaciones_pospuestas for select to authenticated using (ve_bodega());
create policy enologo_alta on recomendaciones_pospuestas for insert to authenticated with check (es_enologo());
create policy enologo_edita on recomendaciones_pospuestas for update to authenticated using (es_enologo()) with check (es_enologo());
create policy enologo_borra on recomendaciones_pospuestas for delete to authenticated using (es_enologo());
revoke all on recomendaciones_pospuestas from anon, authenticated;
grant select, insert, update, delete on recomendaciones_pospuestas to authenticated;

alter table ordenes_trabajo add column if not exists regla_id uuid references reglas_bodega(id) on delete set null;
create index if not exists ordenes_trabajo_regla on ordenes_trabajo (lote_id, regla_id) where regla_id is not null;

--   p = { ..., regla_id? } (solo al crear)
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
    insert into ordenes_trabajo (titulo, tipo, descripcion, lote_id, fecha_programada, prioridad, asignado_a, regla_id)
    values (btrim(p->>'titulo'), coalesce(nullif(p->>'tipo', ''), 'otro'), nullif(btrim(p->>'descripcion'), ''),
            nullif(p->>'lote_id', '')::uuid, nullif(p->>'fecha_programada', '')::date,
            coalesce(nullif(p->>'prioridad', ''), 'normal'), v_asig, nullif(p->>'regla_id', '')::uuid)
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
revoke execute on function guardar_orden_trabajo(jsonb) from public, anon;
grant execute on function guardar_orden_trabajo(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Evaluación
-- ---------------------------------------------------------------------
create or replace view v_recomendaciones with (security_invoker = on) as
with valores as (
  select u.lote_id, u.codigo, u.valor, u.sentido, u.fecha_muestra from v_analisis_ultimos u
  union all
  select s.lote_id, 'so2_molecular', s.so2_molecular, s.sentido, least(s.fecha_so2_libre, s.fecha_ph) from v_so2_lotes s
),
cata as (
  select distinct on (c.lote_id) c.lote_id, c.defectos, c.dictamen, c.fecha
  from catas c order by c.lote_id, c.fecha desc, c.numero desc
)
select l.id as lote_id, l.codigo as lote_codigo, l.nombre as lote_nombre, l.color, l.estado, l.litros,
       r.id as regla_id, r.codigo, r.nombre, r.recomendacion, r.prioridad, r.tipo_orden, r.titulo_orden, r.fuente, r.orden,
       coalesce(ev.evidencia, '[]'::jsonb) as evidencia,
       case when exists (select 1 from jsonb_array_elements(r.condiciones) e where e ? 'defecto' or e ? 'dictamen')
            then c.fecha end as fecha_cata,
       p.hasta as pospuesta_hasta, p.nota as pospuesta_nota,
       o.id as orden_id, o.numero as orden_numero, o.estado as orden_estado,
       (p.hasta is null or p.hasta < current_date) as vigente
from v_lotes l
join reglas_bodega r on r.activo and (r.color is null or r.color = l.color)
left join cata c on c.lote_id = l.id
left join recomendaciones_pospuestas p on p.lote_id = l.id and p.regla_id = r.id
left join lateral (
  select ot.id, ot.numero, ot.estado from ordenes_trabajo ot
  where ot.lote_id = l.id and ot.regla_id = r.id and ot.estado in ('pendiente','en_curso')
  order by ot.numero desc limit 1
) o on true
left join lateral (
  select jsonb_agg(jsonb_build_object('codigo', v.codigo, 'valor', v.valor, 'fecha', v.fecha_muestra, 'sentido', v.sentido)
                   order by v.codigo) as evidencia
  from valores v
  where v.lote_id = l.id
    and v.codigo in (select e->>'codigo' from jsonb_array_elements(r.condiciones) e where e ? 'codigo')
) ev on true
where l.litros > 0
  and not exists (
    select 1 from jsonb_array_elements(r.condiciones) e
    where not coalesce(case
      when e ? 'defecto' then (e->>'defecto') = any(c.defectos)
      when e ? 'dictamen' then c.dictamen = e->>'dictamen'
      when e ? 'estado' then l.estado in (select jsonb_array_elements_text(e->'estado'))
      when e ? 'falta' then not exists (select 1 from valores v where v.lote_id = l.id and v.codigo = e->>'falta' and v.valor is not null)
      when e ? 'sentido' then exists (select 1 from valores v where v.lote_id = l.id and v.codigo = e->>'codigo' and v.sentido = e->>'sentido')
      else exists (
        select 1 from valores v where v.lote_id = l.id and v.codigo = e->>'codigo'
          and case e->>'op'
                when '>'  then v.valor >  (e->>'valor')::numeric
                when '>=' then v.valor >= (e->>'valor')::numeric
                when '<'  then v.valor <  (e->>'valor')::numeric
                when '<=' then v.valor <= (e->>'valor')::numeric
              end)
    end, false)
  );
grant select on v_recomendaciones to authenticated;
revoke all on v_recomendaciones from anon;

-- ---------------------------------------------------------------------
-- Reglas iniciales (criterios técnicos habituales; el enólogo las ajusta)
-- ---------------------------------------------------------------------
insert into reglas_bodega (codigo, nombre, condiciones, prioridad, tipo_orden, titulo_orden, orden, recomendacion, fuente) values
('av_so2_bajo', 'Volátil alta con el vino poco protegido',
 '[{"codigo":"acidez_volatil","sentido":"alto"},{"codigo":"so2_molecular","sentido":"bajo"}]', 'alta', 'tratamiento', 'Proteger el vino: SO₂ y relleno', 10,
 'La acidez volátil está alta y el SO₂ molecular no llega al objetivo: hay riesgo de que siga subiendo (bacterias acéticas). Llevar el SO₂ libre al molecular objetivo (ver el cálculo del lote), rellenar o inertizar las vasijas con espacio de cabeza, bajar la temperatura de guarda y pedir recuento microbiológico. No cortar este vino con otros lotes hasta estabilizarlo.',
 'Picado acético: Acetobacter con oxígeno y SO₂ molecular bajo (Ribéreau-Gayon, Handbook of Enology; AWRI).'),
('av_alta', 'Acidez volátil alta',
 '[{"codigo":"acidez_volatil","sentido":"alto"}]', 'alta', 'analisis', 'Seguimiento de acidez volátil', 20,
 'Acidez volátil cerca del máximo de libre circulación (INV 0,80 g/L). Repetir el análisis en 7 a 15 días para ver si sube; revisar relleno de barricas, estanqueidad de las vasijas y SO₂. Si sigue subiendo, recuento microbiológico (Acetobacter, bacterias lácticas). Para bajarla hacen falta tratamientos físicos con equipo externo: consultar su autorización.',
 'INV Res. 135/2018 (máx. 0,80 g/L). Método de referencia: destilación por arrastre (OIV-MA-AS313-02).'),
('so2_mol_bajo', 'SO₂ molecular bajo',
 '[{"codigo":"so2_molecular","sentido":"bajo"},{"estado":["en_crianza","estabilizado","listo"]}]', 'normal', 'tratamiento', 'Corregir SO₂ libre', 30,
 'El SO₂ molecular está debajo del objetivo para este color: el vino queda expuesto a oxidación y microorganismos. Agregar metabisulfito según el cálculo del lote, en etapas, homogeneizar y volver a medir SO₂ libre a las 24-48 h. Respetar el máximo de SO₂ total.',
 'SO₂ molecular = libre / (1 + 10^(pH − 1,8)); objetivo 0,5 tintos / 0,8 blancos (UC Davis; AWRI).'),
('fml_en_curso', 'FML sin terminar: no sulfitar todavía',
 '[{"estado":["vino_nuevo"]},{"codigo":"malico","op":">","valor":0.3}]', 'normal', 'analisis', 'Seguir el ácido málico', 40,
 'Queda ácido málico: la fermentación maloláctica no terminó (o no arrancó). No hacer la corrección fuerte de SO₂ hasta confirmar el fin de la FML con málico enzimático (< 0,3 g/L). Para que avance: 18-22 °C, SO₂ libre bajo (< 5-10 mg/L) y, si no arranca, inocular bacterias (Oenococcus oeni). Si es un blanco que no debe hacer FML, decidir y proteger con SO₂.',
 'Málico enzimático OIV-MA-AS313-26; la cromatografía en papel es solo orientativa. Condiciones de FML: Lallemand, Scott Labs.'),
('fml_sin_medir', 'Vino nuevo sin ácido málico medido',
 '[{"estado":["vino_nuevo"]},{"falta":"malico"}]', 'baja', 'analisis', 'Medir ácido málico', 50,
 'Medir ácido málico para saber si la FML terminó antes de corregir el SO₂.',
 'Buenas prácticas: confirmar FML antes de sulfitar.'),
('fml_ph_bajo', 'FML con pH bajo',
 '[{"estado":["vino_nuevo"]},{"codigo":"malico","op":">","valor":0.3},{"codigo":"ph","op":"<","valor":3.2}]', 'normal', 'control', 'Revisar condiciones de FML', 55,
 'Con pH menor a 3,2 la FML cuesta arrancar. Controlar temperatura (18-22 °C) y SO₂ libre; usar una bacteria adaptada a pH bajo o un protocolo de aclimatación.',
 'Condiciones de FML: pH > 3,2, alcohol < 14 %, temperatura > 15 °C, SO₂ libre bajo (Lallemand; Handbook of Enology).'),
('ph_alto_so2_bajo', 'pH alto: el SO₂ protege poco',
 '[{"codigo":"ph","sentido":"alto"},{"codigo":"so2_molecular","sentido":"bajo"}]', 'alta', 'tratamiento', 'Evaluar corrección de acidez', 60,
 'Con pH alto hace falta mucho SO₂ libre para llegar al molecular y el total se acerca al máximo legal. Evaluar una corrección de acidez con ácido tartárico (práctica permitida por el INV, dentro de los límites vigentes) con ensayo previo en laboratorio; extremar higiene, relleno y temperatura baja.',
 'A pH 3,6 hacen falta ~50 mg/L de libre para 0,8 mg/L molecular; a pH 3,0, ~13 mg/L.'),
('so2_total_alto', 'SO₂ total cerca del máximo',
 '[{"codigo":"so2_total","sentido":"alto"}]', 'alta', 'control', 'No agregar más SO₂', 70,
 'SO₂ total cerca del máximo legal para este color. No agregar más sulfuroso; proteger con gas inerte, relleno y temperatura baja. Antes de fraccionar, verificar que el total quede dentro del máximo.',
 'INV Res. 135/2018: tinto seco 130 mg/L, blanco/rosado seco 180.'),
('azucar_vino_nuevo', 'Posible fermentación incompleta',
 '[{"estado":["vino_nuevo"]},{"codigo":"azucar","op":">","valor":2}]', 'alta', 'control', 'Revisar fin de fermentación', 80,
 'Quedan más de 2 g/L de azúcares en un vino nuevo: la fermentación puede haberse detenido (suele quedar fructosa). Medir glucosa y fructosa, revisar temperatura y NFA; si la densidad no baja en 48 h, protocolo de reactivación (trasiego, aireación, pie de cuba con levadura resistente y nutrientes).',
 'La levadura consume antes la glucosa que la fructosa; fermentaciones detenidas: Lallemand, ETS Labs.'),
('azucar_residual', 'Azúcar residual en vino terminado',
 jsonb_build_array(jsonb_build_object('estado', to_jsonb(array['en_crianza','estabilizado','listo'])), '{"codigo":"azucar","op":">","valor":2}'::jsonb), 'normal', 'control', 'Estabilidad microbiológica', 90,
 'Con más de 2 g/L de azúcar el vino puede refermentar o desarrollar Brettanomyces. Mantener el SO₂ molecular en objetivo y planear filtración estéril (o estabilización microbiológica) antes de fraccionar.',
 'Criterio habitual de embotellado: filtración estéril si azúcares > 2 g/L.'),
('cobre_alto', 'Cobre alto',
 '[{"codigo":"cobre","sentido":"alto"}]', 'alta', 'analisis', 'Revisar cobre', 100,
 'Cobre cerca del máximo INV (1 mg/L): riesgo de quiebra cúprica y de no pasar el análisis de libre circulación. Revisar las adiciones de sulfato de cobre y evitar nuevas; consultar con el laboratorio las opciones autorizadas para bajarlo.',
 'INV: máx. 1 mg/L.'),
('nfa_bajo', 'Mosto con poco nitrógeno',
 '[{"estado":["mosto","en_fermentacion"]},{"codigo":"nfa","op":"<","valor":150}]', 'alta', 'tratamiento', 'Nutrir la fermentación', 110,
 'NFA bajo: riesgo de fermentación lenta o detenida y de SH₂ (olor a huevo podrido). Agregar nutrientes según el protocolo del proveedor (fosfato diamónico más nutriente complejo, fraccionado al inicio y a un tercio de la fermentación) y controlar la densidad a diario.',
 'Requerimiento típico 150-250 mg/L según el mosto (AWRI; Lallemand).'),
('reduccion_cata', 'Reducción en la última cata',
 '[{"defecto":"reduccion"}]', 'normal', 'trasiego', 'Trasiego aireado', 120,
 'Reducción (SH₂ o mercaptanos) en la última cata. Primero un trasiego aireado y nueva cata. Si persiste, ensayo de laboratorio con sulfato de cobre a dosis mínima, sin superar el máximo legal de cobre.',
 'Ensayos de cobre en banco antes de tratar (AWRI).'),
('brett_cata', 'Sospecha de Brettanomyces',
 '[{"defecto":"brett"}]', 'alta', 'analisis', 'Análisis de Brettanomyces', 130,
 'Notas de Brett en la última cata. Pedir 4-etilfenol / 4-etilguayacol o recuento microbiológico, llevar el SO₂ molecular al objetivo, bajar la temperatura, separar las barricas afectadas y reforzar la higiene. Evaluar filtración antes de embotellar.',
 '4-EF/4-EG por GC-MS (ETS Labs; AWRI).'),
('oxidacion_cata', 'Oxidación en la última cata',
 '[{"defecto":"oxidacion"}]', 'alta', 'relleno', 'Relleno e inertizado', 140,
 'Oxidación en la última cata. Rellenar o inertizar las vasijas, revisar SO₂ libre y estanqueidad, y evitar trasiegos con aire.',
 null),
('volatil_cata', 'Volátil percibida en cata',
 '[{"defecto":"volatil"}]', 'normal', 'analisis', 'Medir acidez volátil', 150,
 'Se percibe volátil en cata: medir acidez volátil en laboratorio para confirmar y seguir su evolución.',
 null),
('tca_cata', 'Posible TCA o contaminación por haloanisoles',
 '[{"defecto":"corcho_tca"}]', 'alta', 'analisis', 'Análisis de haloanisoles', 160,
 'Olor a moho o corcho en la última cata. Confirmar con otra muestra y análisis de TCA/TBA; si viene de la bodega, revisar maderas, mangueras y productos clorados o con fenoles halogenados.',
 null),
('cata_corregir', 'La cata pide corregir',
 '[{"dictamen":"corregir"}]', 'normal', 'otro', 'Definir corrección', 170,
 'La última cata dictaminó corregir. Definir la corrección con ensayos de banco (100 mL, con testigo sin tratar) y registrar el tratamiento.',
 'Ensayos de banco con testigo antes de tratar en volumen.')
on conflict (codigo) do nothing;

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
    'lotes_sin_analisis', (
      select count(*) from v_lotes l where l.litros > 0 and l.estado not in ('mosto','en_fermentacion')
        and not exists (select 1 from analisis_vino a where a.lote_id = l.id and a.fecha_muestra > current_date - 90)
    )
  );
$$;

revoke execute on function resumen_bodega(date, date) from public, anon, authenticated;
grant execute on function resumen_bodega(date, date) to authenticated;
