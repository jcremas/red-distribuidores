-- =====================================================================
-- 0043 · Costo por lote de vino (bodega)
--   El costo del vino se arma en la bodega y llega hasta el litro de cada
--   lote. Los insumos secos (botella, tapón, etiqueta, caja) siguen en la
--   receta del producto, en la Red: una bodega puede no embotellar, o
--   contratar el embotellado, y hay productos 100 % a façón.
--   · Ámbito de los insumos: categorias_insumo.ambito = red | bodega. Los
--     enológicos (levaduras, SO2, taninos, clarificantes…) son de bodega.
--   · Conceptos del costo de un lote:
--       origen      uva propia (precio por kg por campaña que carga la
--                   administración), uva comprada (liquidación o precio del
--                   acuerdo), vino comprado a granel (precio de la muestra
--                   o el que se cargue), saldos iniciales (a mano);
--       insumos     usos de insumos enológicos (usos_insumo_bodega), al costo
--                   del insumo a la fecha;
--       elaboracion tarifa por kg de uva encubada;
--       guarda      tarifa por litro por mes (una para barricas, que incluye
--                   su amortización, y otra para el resto de las vasijas);
--       financiero  tasa anual sobre el capital inmovilizado (el costo
--                   acumulado del lote) por el tiempo que el vino está guardado;
--       otros       cargos a mano.
--   · El costo viaja con el vino: una merma o un ajuste no bajan el costo
--     (sube el costo por litro); trasiegos no cambian nada; división, corte y
--     cambio de dueño pasan el costo proporcional a los litros; una salida
--     (y el embotellado) se lleva su parte.
--   · El cálculo se rehace en el momento, recorriendo los movimientos
--     confirmados en orden (_calcular_costos_bodega): nada queda guardado que
--     pueda desincronizarse. Los movimientos anulados y sus contramovimientos
--     no cuentan.
--   · Solo los internos (admin y vendedores) ven costos. El enólogo y el
--     operario registran los usos de insumos sin ver plata.
--   · El costo del vino por botella de cada embotellado se muestra como
--     sugerencia en Costos de la Red; el costo del producto se sigue
--     cargando a mano.
-- Aditiva: la versión anterior de la app sigue funcionando.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Ámbito de las categorías de insumos
-- ---------------------------------------------------------------------
alter table categorias_insumo add column if not exists ambito text not null default 'red';
alter table categorias_insumo drop constraint if exists categorias_insumo_ambito_chk;
alter table categorias_insumo add constraint categorias_insumo_ambito_chk check (ambito in ('red', 'bodega'));

insert into categorias_insumo (nombre, orden, ambito)
select n, o, 'bodega'
from (values ('Levaduras y nutrientes', 200), ('Sulfitos (SO₂)', 210), ('Taninos', 220), ('Clarificantes', 230),
             ('Enzimas', 240), ('Ácidos y correctores', 250), ('Otros enológicos', 260)) as v(n, o)
where not exists (select 1 from categorias_insumo c where lower(btrim(c.nombre)) = lower(btrim(v.n)));

-- ---------------------------------------------------------------------
-- Configuración y tarifas
-- ---------------------------------------------------------------------
create table if not exists config_costos_bodega (
  id                   boolean primary key default true check (id),
  deposito_insumos_id  uuid references depositos(id),
  actualizado_en       timestamptz not null default now()
);
insert into config_costos_bodega (id) values (true) on conflict do nothing;
alter table config_costos_bodega enable row level security;
drop policy if exists interno_lee on config_costos_bodega;
create policy interno_lee on config_costos_bodega for select using (es_interno());
drop policy if exists interno_edita on config_costos_bodega;
create policy interno_edita on config_costos_bodega for update using (es_interno()) with check (es_interno());
revoke all on config_costos_bodega from public, anon, authenticated;
grant select, update (deposito_insumos_id, actualizado_en) on config_costos_bodega to authenticated;

create table if not exists tarifas_costo_bodega (
  id                        uuid primary key default gen_random_uuid(),
  vigente_desde             date not null unique,
  elaboracion_kg            numeric(14,4) not null default 0 check (elaboracion_kg >= 0),
  guarda_litro_mes          numeric(14,4) not null default 0 check (guarda_litro_mes >= 0),
  guarda_barrica_litro_mes  numeric(14,4) not null default 0 check (guarda_barrica_litro_mes >= 0),
  tasa_anual                numeric(7,3)  not null default 0 check (tasa_anual >= 0 and tasa_anual <= 1000),
  notas                     text,
  creado_por                uuid default auth.uid() references perfiles(id),
  created_at                timestamptz not null default now()
);
alter table tarifas_costo_bodega enable row level security;
drop policy if exists interno_todo on tarifas_costo_bodega;
create policy interno_todo on tarifas_costo_bodega for all using (es_interno()) with check (es_interno());
revoke all on tarifas_costo_bodega from public, anon, authenticated;
grant select, insert, update, delete on tarifas_costo_bodega to authenticated;

-- Precio de la uva propia por campaña (varietal '' = para todos los que no tengan uno propio)
create table if not exists costos_uva_propia (
  campania    integer not null check (campania between 1900 and 2100),
  varietal    text not null default '',
  precio_kg   numeric(14,4) not null check (precio_kg >= 0),
  actualizado_por uuid default auth.uid() references perfiles(id),
  actualizado_en  timestamptz not null default now(),
  primary key (campania, varietal)
);
alter table costos_uva_propia enable row level security;
drop policy if exists interno_todo on costos_uva_propia;
create policy interno_todo on costos_uva_propia for all using (es_interno()) with check (es_interno());
revoke all on costos_uva_propia from public, anon, authenticated;
grant select, insert, update, delete on costos_uva_propia to authenticated;

-- Precio por litro del vino que entra sin uva (saldo inicial, compra a granel, cambio de dueño sin liquidación)
create table if not exists costos_origen_lote (
  lote_id      uuid primary key references lotes_vino(id) on delete cascade,
  precio_litro numeric(14,4) not null check (precio_litro >= 0),
  notas        text,
  actualizado_por uuid default auth.uid() references perfiles(id),
  actualizado_en  timestamptz not null default now()
);
alter table costos_origen_lote enable row level security;
drop policy if exists interno_todo on costos_origen_lote;
create policy interno_todo on costos_origen_lote for all using (es_interno()) with check (es_interno());
revoke all on costos_origen_lote from public, anon, authenticated;
grant select, insert, update, delete on costos_origen_lote to authenticated;

-- Cargos a mano sobre un lote (análisis externos, fletes, un servicio…)
create table if not exists costos_lote_cargos (
  id          uuid primary key default gen_random_uuid(),
  lote_id     uuid not null references lotes_vino(id) on delete cascade,
  fecha       date not null default current_date,
  concepto    text not null check (concepto in ('origen', 'insumos', 'elaboracion', 'guarda', 'otros')),
  importe     numeric(16,2) not null check (importe <> 0),
  descripcion text not null check (btrim(descripcion) <> ''),
  creado_por  uuid default auth.uid() references perfiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists costos_lote_cargos_lote on costos_lote_cargos (lote_id);
alter table costos_lote_cargos enable row level security;
drop policy if exists interno_todo on costos_lote_cargos;
create policy interno_todo on costos_lote_cargos for all using (es_interno()) with check (es_interno());
revoke all on costos_lote_cargos from public, anon, authenticated;
grant select, insert, delete on costos_lote_cargos to authenticated;

-- ---------------------------------------------------------------------
-- Usos de insumos enológicos
-- ---------------------------------------------------------------------
create table if not exists usos_insumo_bodega (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity,
  fecha            date not null default current_date,
  lote_id          uuid not null references lotes_vino(id),
  movimiento_id    uuid references movimientos_vino(id),
  insumo_id        uuid not null references insumos(id),
  insumo_nombre    text not null,                -- copiado: el enólogo no lee insumos
  unidad           text not null,
  cantidad         numeric(14,4) not null check (cantidad > 0),
  deposito_id      uuid references depositos(id),
  mov_deposito_id  uuid references movimientos_deposito(id),
  notas            text,
  anulado          boolean not null default false,
  motivo_anulacion text,
  anulado_por      uuid references perfiles(id),
  anulado_en       timestamptz,
  creado_por       uuid default auth.uid() references perfiles(id),
  created_at       timestamptz not null default now()
);
create index if not exists usos_insumo_bodega_lote on usos_insumo_bodega (lote_id);
create index if not exists usos_insumo_bodega_mov on usos_insumo_bodega (movimiento_id);
alter table usos_insumo_bodega enable row level security;
drop policy if exists bodega_lee on usos_insumo_bodega;
create policy bodega_lee on usos_insumo_bodega for select using (ve_bodega());
revoke all on usos_insumo_bodega from public, anon, authenticated;
grant select on usos_insumo_bodega to authenticated;
revoke all on sequence usos_insumo_bodega_numero_seq from public, anon, authenticated;

-- Insumos de bodega para elegir (sin costos) y su stock en el depósito de insumos de bodega
create or replace function insumos_bodega()
returns table (id uuid, codigo text, nombre text, unidad text, categoria text, stock numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_dep uuid;
begin
  if not ve_bodega() then raise exception 'Sin permiso'; end if;
  select deposito_insumos_id into v_dep from config_costos_bodega;
  return query
  select i.id, i.codigo, i.nombre, i.unidad, c.nombre,
         case when v_dep is null then null::numeric
              else coalesce((select sum(md.cantidad) from movimientos_deposito md where md.deposito_id = v_dep and md.insumo_id = i.id), 0) end
  from insumos i join categorias_insumo c on c.id = i.categoria_id
  where i.activo and c.ambito = 'bodega'
  order by c.orden, c.nombre, i.nombre;
end $$;

create or replace function registrar_uso_insumo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ins insumos%rowtype; v_amb text; v_cant numeric := (p->>'cantidad')::numeric;
  v_mov uuid := nullif(p->>'movimiento_id', '')::uuid; v_lote uuid := nullif(p->>'lote_id', '')::uuid;
  v_fecha date := nullif(p->>'fecha', '')::date; v_dep uuid; m movimientos_vino%rowtype;
  v_tot numeric; v_n int := 0; r record; v_parte numeric; v_md uuid; v_uso uuid; v_nro bigint; v_nros text := '';
begin
  if not opera_bodega() then raise exception 'Sin permiso'; end if;
  select * into v_ins from insumos where id = nullif(p->>'insumo_id', '')::uuid;
  if not found or not v_ins.activo then raise exception 'Elegí un insumo de bodega activo'; end if;
  select ambito into v_amb from categorias_insumo where id = v_ins.categoria_id;
  if coalesce(v_amb, 'red') <> 'bodega' then raise exception 'El insumo % no es de bodega (su categoría es de la Red)', v_ins.nombre; end if;
  if v_cant is null or v_cant <= 0 then raise exception 'Indicá la cantidad usada'; end if;
  if v_fecha is not null and v_fecha > current_date then raise exception 'La fecha no puede ser futura'; end if;
  select deposito_insumos_id into v_dep from config_costos_bodega;

  if to_regclass('pg_temp._uso_lotes') is null then create temp table _uso_lotes (lote_id uuid, peso numeric) on commit drop; end if;
  truncate _uso_lotes;
  if v_mov is not null then
    select * into m from movimientos_vino where id = v_mov;
    if not found then raise exception 'No existe el movimiento'; end if;
    if m.tipo <> 'tratamiento' then raise exception 'Los insumos se asocian a un movimiento de tratamiento'; end if;
    if m.estado = 'anulado' or m.anulado_por_mov is not null then raise exception 'El movimiento está anulado'; end if;
    v_fecha := coalesce(v_fecha, m.fecha_efecto);
    insert into _uso_lotes
    select i.lote_id, greatest(coalesce((select sum(e.saldo) from v_existencias e where e.lote_id = i.lote_id), 0), 0)
    from (select distinct lote_id from movimiento_vino_items where movimiento_id = v_mov) i;
  elsif v_lote is not null then
    if not exists (select 1 from lotes_vino where id = v_lote) then raise exception 'No existe el lote'; end if;
    insert into _uso_lotes values (v_lote, 1);
  else
    raise exception 'Indicá el lote o el movimiento de tratamiento';
  end if;
  select sum(peso), count(*) into v_tot, v_n from _uso_lotes;
  if v_n = 0 then raise exception 'El movimiento no tiene lotes'; end if;
  if coalesce(v_tot, 0) = 0 then update _uso_lotes set peso = 1; v_tot := v_n; end if;

  for r in select * from _uso_lotes order by lote_id loop
    v_parte := round(v_cant * r.peso / v_tot, 4);
    continue when v_parte <= 0;
    v_md := null;
    insert into usos_insumo_bodega (fecha, lote_id, movimiento_id, insumo_id, insumo_nombre, unidad, cantidad, deposito_id, notas)
    values (coalesce(v_fecha, current_date), r.lote_id, v_mov, v_ins.id, v_ins.nombre, v_ins.unidad, v_parte, v_dep,
            nullif(btrim(p->>'notas'), ''))
    returning id, numero into v_uso, v_nro;
    if v_dep is not null then
      insert into movimientos_deposito (deposito_id, fecha, insumo_id, cantidad, tipo, nota, created_by)
      values (v_dep, coalesce(v_fecha, current_date), v_ins.id, -v_parte, 'consumo', 'Uso en bodega Nº ' || v_nro, auth.uid())
      returning id into v_md;
      update usos_insumo_bodega set mov_deposito_id = v_md where id = v_uso;
    end if;
    v_nros := v_nros || case when v_nros = '' then '' else ', ' end || v_nro;
  end loop;
  if v_dep is not null then perform verificar_stock_deposito(v_dep); end if;
  return jsonb_build_object('usos', v_n, 'numeros', v_nros);
end $$;

create or replace function _anular_uso_insumo(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare u usos_insumo_bodega%rowtype;
begin
  select * into u from usos_insumo_bodega where id = p_id for update;
  if not found or u.anulado then return; end if;
  update usos_insumo_bodega set anulado = true, motivo_anulacion = p_motivo, anulado_por = auth.uid(), anulado_en = now()
   where id = p_id;
  if u.mov_deposito_id is not null then
    insert into movimientos_deposito (deposito_id, fecha, insumo_id, cantidad, tipo, nota, created_by)
    values (u.deposito_id, current_date, u.insumo_id, u.cantidad, 'anulacion', 'Anulación del uso en bodega Nº ' || u.numero, auth.uid());
  end if;
end $$;

create or replace function anular_uso_insumo(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_enologo() then raise exception 'Solo el enólogo anula un uso de insumo'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Indicá el motivo'; end if;
  if not exists (select 1 from usos_insumo_bodega where id = p_id and not anulado) then
    raise exception 'El uso no existe o ya está anulado';
  end if;
  perform _anular_uso_insumo(p_id, btrim(p_motivo));
end $$;

-- Si se anula el movimiento de tratamiento, se anulan sus usos (y vuelve el stock)
create or replace function despues_anular_mov_usos() returns trigger
language plpgsql security definer set search_path = public as $$
declare u record;
begin
  if (new.estado = 'anulado' and old.estado <> 'anulado') or (new.anulado_por_mov is not null and old.anulado_por_mov is null) then
    for u in select id from usos_insumo_bodega where movimiento_id = new.id and not anulado loop
      perform _anular_uso_insumo(u.id, 'Se anuló el movimiento Nº ' || new.numero);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists despues_anular_mov_usos on movimientos_vino;
create trigger despues_anular_mov_usos after update of estado, anulado_por_mov on movimientos_vino
  for each row execute function despues_anular_mov_usos();

-- ---------------------------------------------------------------------
-- Cálculo del costo: recorre los hechos en orden y deja el resultado en
-- dos tablas temporales (_cb_lote: estado de cada lote; _cb_salida: el
-- costo que se fue con cada salida). Interna: no es ejecutable.
-- ---------------------------------------------------------------------
create or replace function _cb_devengar(p_desde date, p_hasta date) returns void
language plpgsql security definer set search_path = public as $$
declare t tarifas_costo_bodega%rowtype; v_dias numeric := p_hasta - p_desde;
begin
  if v_dias <= 0 then return; end if;
  select * into t from tarifas_costo_bodega where vigente_desde <= p_desde order by vigente_desde desc limit 1;
  if not found then return; end if;
  update _cb_lote set
    guarda = guarda + v_dias / 30.0 * (greatest(litros_barrica, 0) * t.guarda_barrica_litro_mes
                                       + greatest(litros - litros_barrica, 0) * t.guarda_litro_mes),
    financiero = financiero + (origen + insumos + elaboracion + guarda + otros) * t.tasa_anual / 100.0 * v_dias / 365.0
  where propio and litros > 0;
end $$;

create or replace function _cb_precio_recepcion(p_rec uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case r.regimen
    when 'propio' then r.neto_kg * coalesce(
      (select precio_kg from costos_uva_propia c where c.campania = r.campania and lower(btrim(c.varietal)) = lower(btrim(r.varietal))),
      (select precio_kg from costos_uva_propia c where c.campania = r.campania and c.varietal = ''))
    when 'compra' then coalesce(
      (select sum(lr.importe) from liquidacion_uva_recepciones lr join liquidaciones_uva lq on lq.id = lr.liquidacion_id
        where lr.recepcion_id = r.id and lq.tipo = 'compra' and not lq.anulada having count(*) > 0),
      r.neto_kg * (select ap.precio_kg from acuerdos_uva_precios ap where ap.acuerdo_id = r.acuerdo_id))
    else 0 end
  from recepciones_uva r where r.id = p_rec
$$;

create or replace function _calcular_costos_bodega(p_hasta date) returns void
language plpgsql security definer set search_path = public as $$
declare
  ev record; m movimientos_vino%rowtype; x record; v_prev date; v_in numeric; v_fuente boolean; v_inc boolean;
  v_o numeric; v_i numeric; v_e numeric; v_g numeric; v_f numeric; v_ot numeric;
  v_precio numeric; v_uva numeric; v_elab numeric; v_tarifa numeric; u record; c record; v_imp numeric;
begin
  if to_regclass('pg_temp._cb_lote') is null then create temp table _cb_lote (
    lote_id uuid primary key, propio boolean, litros numeric not null default 0, litros_barrica numeric not null default 0,
    origen numeric not null default 0, insumos numeric not null default 0, elaboracion numeric not null default 0,
    guarda numeric not null default 0, financiero numeric not null default 0, otros numeric not null default 0,
    incompleto boolean not null default false) on commit drop; end if;
  if to_regclass('pg_temp._cb_salida') is null then create temp table _cb_salida (
    movimiento_id uuid, lote_id uuid, litros numeric, origen numeric, insumos numeric, elaboracion numeric,
    guarda numeric, financiero numeric, otros numeric, incompleto boolean) on commit drop; end if;
  if to_regclass('pg_temp._cb_mov') is null then create temp table _cb_mov (
    lote_id uuid primary key, neto numeric, neto_barrica numeric, propio boolean, antes numeric, f numeric) on commit drop; end if;
  truncate _cb_lote; truncate _cb_salida;
  insert into _cb_lote (lote_id, propio) select id, propietario_id is null from lotes_vino;

  for ev in
    select * from (
      select t.vigente_desde as fecha, 0 as orden, t.created_at as ts, 0::bigint as nro, 'tarifa'::text as k, t.id
        from tarifas_costo_bodega t where t.vigente_desde <= p_hasta
      union all
      select mv.fecha_efecto, 1, mv.created_at, mv.numero, 'mov', mv.id from movimientos_vino mv
       where mv.estado = 'confirmado' and mv.anulado_por_mov is null and mv.tipo <> 'anulacion' and mv.fecha_efecto <= p_hasta
      union all
      select cg.fecha, 1, cg.created_at, 0::bigint, 'cargo', cg.id from costos_lote_cargos cg where cg.fecha <= p_hasta
      union all
      select us.fecha, 1, us.created_at, us.numero, 'uso', us.id from usos_insumo_bodega us
        left join movimientos_vino mu on mu.id = us.movimiento_id
       where not us.anulado and us.fecha <= p_hasta
         and (us.movimiento_id is null or (mu.estado = 'confirmado' and mu.anulado_por_mov is null))
    ) e order by fecha, orden, ts, k, nro
  loop
    if v_prev is not null and ev.fecha > v_prev then perform _cb_devengar(v_prev, ev.fecha); end if;
    v_prev := ev.fecha;

    if ev.k = 'cargo' then
      select * into c from costos_lote_cargos where id = ev.id;
      update _cb_lote set
        origen = origen + case when c.concepto = 'origen' then c.importe else 0 end,
        insumos = insumos + case when c.concepto = 'insumos' then c.importe else 0 end,
        elaboracion = elaboracion + case when c.concepto = 'elaboracion' then c.importe else 0 end,
        guarda = guarda + case when c.concepto = 'guarda' then c.importe else 0 end,
        otros = otros + case when c.concepto = 'otros' then c.importe else 0 end
      where lote_id = c.lote_id and propio;

    elsif ev.k = 'uso' then
      select * into u from usos_insumo_bodega where id = ev.id;
      v_imp := u.cantidad * coalesce(
        (select costo from historial_costos_insumos h where h.insumo_id = u.insumo_id and h.vigente_desde <= u.fecha order by h.vigente_desde desc limit 1),
        (select costo from historial_costos_insumos h where h.insumo_id = u.insumo_id order by h.vigente_desde limit 1));
      update _cb_lote set insumos = insumos + coalesce(v_imp, 0), incompleto = incompleto or v_imp is null
      where lote_id = u.lote_id and propio;

    elsif ev.k = 'mov' then
      select * into m from movimientos_vino where id = ev.id;
      truncate _cb_mov;
      insert into _cb_mov (lote_id, neto, neto_barrica, f)
      select i.lote_id, sum(i.litros), sum(case when v.tipo = 'barrica' then i.litros else 0 end), 0
      from movimiento_vino_items i join vasijas v on v.id = i.vasija_id
      where i.movimiento_id = m.id group by i.lote_id;
      update _cb_mov x2 set propio = l.propio, antes = l.litros from _cb_lote l where l.lote_id = x2.lote_id;

      select coalesce(sum(neto), 0) into v_in from _cb_mov where neto > 0 and propio;
      v_o := 0; v_i := 0; v_e := 0; v_g := 0; v_f := 0; v_ot := 0; v_inc := false; v_fuente := false;

      -- Lo que sale se lleva su parte del costo (merma, ajuste, trasiego y tratamiento no lo mueven)
      if m.tipo not in ('merma', 'ajuste', 'trasiego', 'tratamiento') then
        update _cb_mov set f = case when antes > 0 then least(1, -neto / antes) else 0 end where neto < 0 and propio;
        select coalesce(sum(l.origen * x2.f), 0), coalesce(sum(l.insumos * x2.f), 0), coalesce(sum(l.elaboracion * x2.f), 0),
               coalesce(sum(l.guarda * x2.f), 0), coalesce(sum(l.financiero * x2.f), 0), coalesce(sum(l.otros * x2.f), 0),
               coalesce(bool_or(l.incompleto), false), count(*) > 0
          into v_o, v_i, v_e, v_g, v_f, v_ot, v_inc, v_fuente
          from _cb_mov x2 join _cb_lote l on l.lote_id = x2.lote_id where x2.neto < 0 and x2.propio;
        if v_in = 0 then
          insert into _cb_salida
          select m.id, l.lote_id, -x2.neto, l.origen * x2.f, l.insumos * x2.f, l.elaboracion * x2.f, l.guarda * x2.f,
                 l.financiero * x2.f, l.otros * x2.f, l.incompleto
          from _cb_mov x2 join _cb_lote l on l.lote_id = x2.lote_id where x2.neto < 0 and x2.propio;
        end if;
        update _cb_lote l set origen = origen * (1 - x2.f), insumos = insumos * (1 - x2.f), elaboracion = elaboracion * (1 - x2.f),
               guarda = guarda * (1 - x2.f), financiero = financiero * (1 - x2.f), otros = otros * (1 - x2.f)
          from _cb_mov x2 where x2.lote_id = l.lote_id and x2.neto < 0 and x2.propio;
      end if;

      if v_in > 0 then
        if v_fuente then
          -- corte, división, cambio de dueño entre lotes propios: el costo pasa en proporción a los litros
          update _cb_lote l set origen = origen + v_o * x2.neto / v_in, insumos = insumos + v_i * x2.neto / v_in,
                 elaboracion = elaboracion + v_e * x2.neto / v_in, guarda = guarda + v_g * x2.neto / v_in,
                 financiero = financiero + v_f * x2.neto / v_in, otros = otros + v_ot * x2.neto / v_in,
                 incompleto = incompleto or v_inc
            from _cb_mov x2 where x2.lote_id = l.lote_id and x2.neto > 0 and x2.propio;
        elsif m.tipo in ('saldo_inicial', 'ingreso', 'cambio_dueno') then
          -- vino que entra a la bodega: costo de origen
          select coalesce(elaboracion_kg, 0) into v_tarifa from tarifas_costo_bodega where vigente_desde <= m.fecha_efecto
           order by vigente_desde desc limit 1;
          for x in select * from _cb_mov where neto > 0 and propio loop
            if m.tipo = 'ingreso' and exists (select 1 from encubados e where e.movimiento_id = m.id and e.lote_id = x.lote_id) then
              select sum(_cb_precio_recepcion(er.recepcion_id)), bool_or(_cb_precio_recepcion(er.recepcion_id) is null)
                into v_uva, v_inc
                from encubados e join encubado_recepciones er on er.encubado_id = e.id
               where e.movimiento_id = m.id and e.lote_id = x.lote_id;
              select sum(e.kg) into v_elab from encubados e where e.movimiento_id = m.id and e.lote_id = x.lote_id;
              update _cb_lote set origen = origen + coalesce(v_uva, 0), elaboracion = elaboracion + coalesce(v_elab, 0) * coalesce(v_tarifa, 0),
                     incompleto = incompleto or coalesce(v_inc, true)
               where lote_id = x.lote_id;
            else
              v_precio := null;
              if m.tipo = 'cambio_dueno' then
                select lq.vino_precio_l into v_precio from liquidaciones_uva lq
                 where lq.vino_movimiento_id = m.id and not lq.anulada and lq.vino_precio_l is not null
                 order by lq.created_at desc limit 1;
              end if;
              v_precio := coalesce(v_precio, (select precio_litro from costos_origen_lote where lote_id = x.lote_id));
              if v_precio is null then
                select mp.precio_litro into v_precio from muestras_vino mu join muestras_vino_precios mp on mp.muestra_id = mu.id
                 where mu.lote_id = x.lote_id and mu.estado = 'comprada' and coalesce(mp.moneda, 'ARS') = 'ARS'
                 order by mp.updated_at desc limit 1;
              end if;
              update _cb_lote set origen = origen + x.neto * coalesce(v_precio, 0), incompleto = incompleto or v_precio is null
               where lote_id = x.lote_id;
            end if;
          end loop;
        end if;
      end if;

      update _cb_lote l set litros = l.litros + x2.neto, litros_barrica = l.litros_barrica + x2.neto_barrica
        from _cb_mov x2 where x2.lote_id = l.lote_id;
    end if;
  end loop;
  if v_prev is not null and p_hasta > v_prev then perform _cb_devengar(v_prev, p_hasta); end if;
end $$;

-- ---------------------------------------------------------------------
-- Funciones expuestas (solo internos)
-- ---------------------------------------------------------------------
create or replace function costos_lotes(p_hasta date default current_date, p_lote uuid default null)
returns table (lote_id uuid, codigo text, nombre text, estado text, regimen text, color text, litros numeric,
               origen numeric, insumos numeric, elaboracion numeric, guarda numeric, financiero numeric, otros numeric,
               total numeric, costo_litro numeric, incompleto boolean)
language plpgsql volatile security definer set search_path = public as $$
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  perform _calcular_costos_bodega(coalesce(p_hasta, current_date));
  return query
  select l.id, l.codigo, l.nombre, l.estado, l.regimen, l.color, round(c.litros, 2),
         round(c.origen, 2), round(c.insumos, 2), round(c.elaboracion, 2), round(c.guarda, 2), round(c.financiero, 2), round(c.otros, 2),
         round(c.origen + c.insumos + c.elaboracion + c.guarda + c.financiero + c.otros, 2),
         case when c.litros > 0.005 then round((c.origen + c.insumos + c.elaboracion + c.guarda + c.financiero + c.otros) / c.litros, 4) end,
         c.incompleto
  from _cb_lote c join lotes_vino l on l.id = c.lote_id
  where c.propio and (case when p_lote is null then c.litros > 0.005 else c.lote_id = p_lote end)
  order by l.codigo;
end $$;

create or replace function costos_embotellados(p_producto uuid default null)
returns table (embotellado_id uuid, codigo text, fecha date, lote_id uuid, lote_codigo text, producto_id uuid,
               producto_nombre text, formato_ml integer, botellas integer, litros numeric, costo_vino numeric,
               costo_litro numeric, costo_botella numeric, incompleto boolean)
language plpgsql volatile security definer set search_path = public as $$
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  perform _calcular_costos_bodega(current_date);
  return query
  select e.id, e.codigo, e.fecha, e.lote_id, l.codigo, e.producto_id, e.producto_nombre, e.formato_ml, e.botellas,
         round(sum(s.litros), 2),
         round(sum(s.origen + s.insumos + s.elaboracion + s.guarda + s.financiero + s.otros), 2),
         round(sum(s.origen + s.insumos + s.elaboracion + s.guarda + s.financiero + s.otros) / nullif(sum(s.litros), 0), 4),
         round(sum(s.origen + s.insumos + s.elaboracion + s.guarda + s.financiero + s.otros) / nullif(e.botellas, 0), 2),
         bool_or(s.incompleto)
  from embotellados e
  join lotes_vino l on l.id = e.lote_id
  join _cb_salida s on s.movimiento_id = e.movimiento_id
  where e.estado = 'embotellado' and (p_producto is null or e.producto_id = p_producto)
  group by e.id, l.codigo
  order by e.fecha desc, e.codigo desc;
end $$;

-- Sugerencia para la composición del costo de un producto en la Red: el vino del último embotellado
create or replace function costo_vino_sugerido(p_producto uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare r record;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into r from costos_embotellados(p_producto) limit 1;
  if not found then return null; end if;
  return jsonb_build_object('embotellado_id', r.embotellado_id, 'codigo', r.codigo, 'fecha', r.fecha, 'lote', r.lote_codigo,
    'botellas', r.botellas, 'costo_litro', r.costo_litro, 'costo_botella', r.costo_botella, 'incompleto', r.incompleto);
end $$;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function _anular_uso_insumo(uuid, text), despues_anular_mov_usos(), _cb_devengar(date, date),
  _cb_precio_recepcion(uuid), _calcular_costos_bodega(date) from public, anon, authenticated;
revoke execute on function insumos_bodega(), registrar_uso_insumo(jsonb), anular_uso_insumo(uuid, text),
  costos_lotes(date, uuid), costos_embotellados(uuid), costo_vino_sugerido(uuid) from public, anon, authenticated;
grant execute on function insumos_bodega(), registrar_uso_insumo(jsonb), anular_uso_insumo(uuid, text),
  costos_lotes(date, uuid), costos_embotellados(uuid), costo_vino_sugerido(uuid) to authenticated;
