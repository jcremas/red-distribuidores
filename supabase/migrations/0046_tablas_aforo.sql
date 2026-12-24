-- =====================================================================
-- 0046 · Tablas de aforo de las vasijas
--   Cada vasija puede tener su tabla de aforo: puntos (cm → litros) que el
--   enólogo carga a mano (pegada desde Excel o el certificado del aforador)
--   o genera para un tanque cilíndrico vertical. La medida se toma como
--   altura del líquido o como vacío desde la boca (`aforo_medida`), en cuyo
--   caso hace falta la altura total de referencia.
--   litros_aforo(vasija, cm) interpola linealmente entre los puntos; fuera
--   de la tabla da error. En el inventario físico se puede cargar la varilla
--   en cm y el sistema la pasa a litros.
--   Aditiva.
-- =====================================================================

alter table vasijas add column if not exists aforo_medida text not null default 'altura';
alter table vasijas drop constraint if exists vasijas_aforo_medida_chk;
alter table vasijas add constraint vasijas_aforo_medida_chk check (aforo_medida in ('altura', 'vacio'));
alter table vasijas add column if not exists aforo_altura_cm numeric(8,2);
alter table vasijas drop constraint if exists vasijas_aforo_altura_chk;
alter table vasijas add constraint vasijas_aforo_altura_chk check (aforo_altura_cm is null or aforo_altura_cm > 0);
alter table vasijas add column if not exists aforo_fecha date;
alter table vasijas add column if not exists aforo_origen text;

create table if not exists vasijas_aforo (
  vasija_id  uuid not null references vasijas(id) on delete cascade,
  altura_cm  numeric(8,2) not null check (altura_cm >= 0),
  litros     numeric(12,2) not null check (litros >= 0),
  primary key (vasija_id, altura_cm)
);
alter table vasijas_aforo enable row level security;
drop policy if exists bodega_lee on vasijas_aforo;
create policy bodega_lee on vasijas_aforo for select using (ve_bodega());
revoke all on vasijas_aforo from public, anon, authenticated;
grant select on vasijas_aforo to authenticated;

-- Guarda (reemplaza) la tabla de aforo de una vasija.
-- p = {medida: altura|vacio, altura_total_cm, fecha, origen,
--      puntos: [{cm, litros}]  |  cilindro: {diametro_cm, altura_cm, paso_cm}}
-- puntos vacío y sin cilindro = borrar la tabla.
create or replace function guardar_aforo(p_vasija uuid, p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v vasijas%rowtype; v_medida text := coalesce(nullif(p->>'medida', ''), 'altura');
  v_total numeric := nullif(p->>'altura_total_cm', '')::numeric; v_n int; v_max numeric; r record; v_prev_cm numeric; v_prev_l numeric;
  v_d numeric; v_h numeric; v_paso numeric; v_cm numeric;
begin
  if not es_enologo() then raise exception 'Solo el enólogo carga la tabla de aforo'; end if;
  select * into v from vasijas where id = p_vasija for update;
  if not found then raise exception 'No existe la vasija'; end if;
  if v_medida not in ('altura', 'vacio') then raise exception 'La medida es altura del líquido o vacío desde la boca'; end if;

  if to_regclass('pg_temp._aforo') is null then create temp table _aforo (cm numeric, litros numeric) on commit drop; end if;
  truncate _aforo;
  if jsonb_typeof(p->'cilindro') = 'object' then
    v_d := nullif(p->'cilindro'->>'diametro_cm', '')::numeric;
    v_h := nullif(p->'cilindro'->>'altura_cm', '')::numeric;
    v_paso := coalesce(nullif(p->'cilindro'->>'paso_cm', '')::numeric, 1);
    if v_d is null or v_d <= 0 or v_h is null or v_h <= 0 then raise exception 'Indicá el diámetro y la altura útil del tanque en cm'; end if;
    if v_paso <= 0 or v_h / v_paso > 2000 then raise exception 'El paso tiene que ser mayor a 0 y dar hasta 2000 puntos'; end if;
    v_cm := 0;
    while v_cm < v_h loop
      insert into _aforo values (v_cm, round((pi() * (v_d / 2) ^ 2 * v_cm / 1000.0)::numeric, 2));
      v_cm := v_cm + v_paso;
    end loop;
    insert into _aforo values (v_h, round((pi() * (v_d / 2) ^ 2 * v_h / 1000.0)::numeric, 2));
    v_total := coalesce(v_total, v_h);
  else
    insert into _aforo
    select (x->>'cm')::numeric, (x->>'litros')::numeric from jsonb_array_elements(coalesce(p->'puntos', '[]'::jsonb)) x;
  end if;

  select count(*), max(litros) into v_n, v_max from _aforo;
  if v_n = 0 then
    delete from vasijas_aforo where vasija_id = p_vasija;
    update vasijas set aforo_fecha = null, aforo_origen = null where id = p_vasija;
    return 0;
  end if;
  if v_n < 2 then raise exception 'La tabla necesita al menos 2 puntos'; end if;
  if exists (select 1 from _aforo where cm is null or litros is null or cm < 0 or litros < 0) then
    raise exception 'Cada punto lleva cm y litros, sin negativos';
  end if;
  if (select count(distinct cm) from _aforo) <> v_n then raise exception 'Hay alturas repetidas en la tabla'; end if;
  for r in select * from _aforo order by cm loop
    if v_prev_l is not null and r.litros < v_prev_l then
      raise exception 'Los litros tienen que crecer con la altura: % cm da % L, menos que % cm', r.cm, r.litros, v_prev_cm;
    end if;
    v_prev_cm := r.cm; v_prev_l := r.litros;
  end loop;
  if v.capacidad_l is not null and v_max > v.capacidad_l * 1.05 then
    raise exception 'La tabla llega a % L y la vasija tiene capacidad de % L', v_max, v.capacidad_l;
  end if;
  if v_medida = 'vacio' and (v_total is null or v_total < (select max(cm) from _aforo)) then
    raise exception 'Para medir el vacío indicá la altura total de referencia (desde el fondo hasta la boca), mayor o igual a la última altura de la tabla';
  end if;

  delete from vasijas_aforo where vasija_id = p_vasija;
  insert into vasijas_aforo (vasija_id, altura_cm, litros) select p_vasija, round(cm, 2), litros from _aforo;
  update vasijas set aforo_medida = v_medida, aforo_altura_cm = v_total,
         aforo_fecha = coalesce(nullif(p->>'fecha', '')::date, current_date),
         aforo_origen = coalesce(nullif(btrim(p->>'origen'), ''), case when p ? 'cilindro' then 'Cilindro calculado' else 'Carga manual' end)
   where id = p_vasija;
  return v_n;
end $$;

-- Litros de una vasija según la varilla (interpolación lineal en su tabla)
create or replace function litros_aforo(p_vasija uuid, p_cm numeric) returns numeric
language plpgsql stable set search_path = public as $$
declare v_medida text; v_total numeric; v_h numeric; a record; b record; v_min numeric; v_max numeric;
begin
  if p_cm is null or p_cm < 0 then raise exception 'Indicá la medida en cm'; end if;
  select aforo_medida, aforo_altura_cm into v_medida, v_total from vasijas where id = p_vasija;
  if not found then raise exception 'No existe la vasija'; end if;
  select min(altura_cm), max(altura_cm) into v_min, v_max from vasijas_aforo where vasija_id = p_vasija;
  if v_min is null then raise exception 'La vasija no tiene tabla de aforo'; end if;
  v_h := case when v_medida = 'vacio' then v_total - p_cm else p_cm end;
  if v_h < v_min or v_h > v_max then
    raise exception 'La medida de % cm queda fuera de la tabla de aforo (% a % cm de %)', p_cm,
      case when v_medida = 'vacio' then v_total - v_max else v_min end,
      case when v_medida = 'vacio' then v_total - v_min else v_max end,
      case when v_medida = 'vacio' then 'vacío' else 'altura' end;
  end if;
  select altura_cm, litros into a from vasijas_aforo where vasija_id = p_vasija and altura_cm <= v_h order by altura_cm desc limit 1;
  select altura_cm, litros into b from vasijas_aforo where vasija_id = p_vasija and altura_cm >= v_h order by altura_cm limit 1;
  if a.altura_cm = b.altura_cm then return a.litros; end if;
  return round(a.litros + (b.litros - a.litros) * (v_h - a.altura_cm) / (b.altura_cm - a.altura_cm), 2);
end $$;

revoke execute on function guardar_aforo(uuid, jsonb), litros_aforo(uuid, numeric) from public, anon, authenticated;
grant execute on function guardar_aforo(uuid, jsonb), litros_aforo(uuid, numeric) to authenticated;
