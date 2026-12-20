-- =====================================================================
-- 0030 · Bodega: liquidaciones de uva y cambio de dueño del vino (fase 1B, parte 2)
--   acuerdos_uva_precios  precio_kg (compra), precio_servicio + unidad (elaboración,
--                         por kg de uva o por litro elaborado). Solo internos.
--   cambiar_dueno_vino()  el vino pasa de un dueño a otro (de un productor a la
--                         bodega, p. ej. como pago en vino, o al revés): sale del
--                         lote y entra a un sublote nuevo del nuevo dueño, en la
--                         misma vasija (si pasa todo lo que hay) o en otra. Es un
--                         movimiento 'cambio_dueno' con los controles de siempre
--                         (nunca dos dueños en una vasija) y se anula igual.
--   liquidar_uva()        compra: factura del productor en cc_proveedores (le
--                         debemos). elaboración: el servicio queda como ajuste
--                         negativo (nos debe) y, si paga con vino, el valor del
--                         vino recibido como ajuste positivo. Cada pesada se
--                         liquida una sola vez.
--   anular_liquidacion_uva() borra sus movimientos de cuenta si no tienen pagos.
--   Las liquidaciones son solo de internos (el enólogo no ve plata).
-- Aditiva: la versión anterior de la app no usa estas columnas ni tablas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Precios de los acuerdos: tabla aparte, solo internos (el enólogo no ve plata)
-- ---------------------------------------------------------------------
create table if not exists acuerdos_uva_precios (
  acuerdo_id      uuid primary key references acuerdos_uva(id) on delete cascade,
  precio_kg       numeric(14,2) check (precio_kg is null or precio_kg > 0),         -- compra
  precio_servicio numeric(14,2) check (precio_servicio is null or precio_servicio > 0), -- elaboración
  unidad_servicio text not null default 'kg' check (unidad_servicio in ('kg','litro')),
  actualizado_por uuid references perfiles(id) default auth.uid(),
  actualizado_en  timestamptz not null default now()
);
alter table acuerdos_uva_precios enable row level security;
create policy internos on acuerdos_uva_precios for all to authenticated using (es_interno()) with check (es_interno());
revoke all on acuerdos_uva_precios from anon, authenticated;
grant select, insert, update, delete on acuerdos_uva_precios to authenticated;

-- ---------------------------------------------------------------------
-- Movimiento nuevo: cambio de dueño
-- ---------------------------------------------------------------------
alter table movimientos_vino drop constraint if exists movimientos_vino_tipo_check;
alter table movimientos_vino add constraint movimientos_vino_tipo_check
  check (tipo in ('saldo_inicial','ingreso','trasiego','corte','division','tratamiento','merma','ajuste','salida',
                  'anulacion','cambio_dueno'));

--   p = { lote_id, nuevo_dueno (uuid de proveedor | null = la bodega), nombre?, motivo, fecha?, id_cliente?,
--         items: [{vasija_id, litros, destino_vasija_id?}] }   (destino vacío = la misma vasija)
create or replace function cambiar_dueno_vino(p jsonb, p_confirmar boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l lotes_vino%rowtype; v_dueno uuid := nullif(p->>'nuevo_dueno', '')::uuid;
  v_mov movimientos_vino%rowtype; v_nuevo uuid; it jsonb; v_litros numeric; v_total numeric := 0;
begin
  if not es_enologo() then raise exception 'El cambio de dueño del vino lo registra el enólogo'; end if;
  if coalesce(btrim(p->>'motivo'), '') = '' then raise exception 'Indicá el motivo (pago en vino, compra, devolución…)'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then
    raise exception 'Indicá de qué vasijas y cuántos litros cambian de dueño';
  end if;
  select * into l from lotes_vino where id = (p->>'lote_id')::uuid for update;
  if not found then raise exception 'El lote no existe'; end if;
  if l.propietario_id is not distinct from v_dueno then raise exception 'El vino ya es de ese dueño'; end if;
  if v_dueno is not null and not exists (select 1 from proveedores where id = v_dueno) then
    raise exception 'El nuevo dueño no existe';
  end if;

  if nullif(p->>'id_cliente', '') is not null then
    select * into v_mov from movimientos_vino where id_cliente = p->>'id_cliente';
    if found then
      if v_mov.creado_por is distinct from auth.uid() then raise exception 'Identificador de carga repetido'; end if;
      return jsonb_build_object('id', v_mov.id, 'numero', v_mov.numero, 'estado', v_mov.estado, 'repetido', true,
        'lote_id', (select i.lote_id from movimiento_vino_items i where i.movimiento_id = v_mov.id and i.litros > 0 limit 1));
    end if;
  end if;

  insert into movimientos_vino (tipo, fecha_efecto, id_cliente, motivo, notas, detalle)
  values ('cambio_dueno', coalesce((p->>'fecha')::date, current_date), nullif(p->>'id_cliente', ''),
          btrim(p->>'motivo'), nullif(btrim(p->>'notas'), ''),
          jsonb_build_object('de', l.propietario_id, 'a', v_dueno, 'lote_origen', l.id))
  returning * into v_mov;

  insert into lotes_vino (nombre, tipo, genealogia_id, lote_padre_id, propietario_id, regimen, estado, color, tipificacion)
  values (coalesce(nullif(btrim(p->>'nombre'), ''), l.nombre), 'sublote', l.genealogia_id, l.id, v_dueno,
          case when v_dueno is null then 'compra' else 'terceros' end, l.estado, l.color, l.tipificacion)
  returning id into v_nuevo;

  for it in select * from jsonb_array_elements(p->'items') loop
    v_litros := (it->>'litros')::numeric;
    if v_litros is null or v_litros <= 0 then raise exception 'Hay un renglón sin litros'; end if;
    if not exists (select 1 from vasijas where id = (it->>'vasija_id')::uuid) then raise exception 'La vasija no existe'; end if;
    insert into movimiento_vino_items (movimiento_id, lote_id, vasija_id, litros)
    values (v_mov.id, l.id, (it->>'vasija_id')::uuid, -v_litros),
           (v_mov.id, v_nuevo, coalesce(nullif(it->>'destino_vasija_id', ''), it->>'vasija_id')::uuid, v_litros);
    v_total := v_total + v_litros;
  end loop;

  insert into lote_padres (lote_id, padre_id, litros) values (v_nuevo, l.id, v_total);
  insert into lote_composicion (lote_id, varietal, anada, origen, pct)
  select v_nuevo, varietal, anada, origen, pct from lote_composicion where lote_id = l.id;

  perform _controlar_movimiento_vino(v_mov.id, p_confirmar);
  select * into v_mov from movimientos_vino where id = v_mov.id;
  return jsonb_build_object('id', v_mov.id, 'numero', v_mov.numero, 'estado', v_mov.estado, 'lote_id', v_nuevo, 'litros', v_total);
end $$;

-- ---------------------------------------------------------------------
-- Liquidaciones
-- ---------------------------------------------------------------------
create table if not exists liquidaciones_uva (
  id                 uuid primary key default gen_random_uuid(),
  numero             bigint generated always as identity,
  tipo               text not null check (tipo in ('compra','elaboracion')),
  proveedor_id       uuid not null references proveedores(id),
  campania           int not null,
  fecha              date not null default current_date,
  unidad             text not null check (unidad in ('kg','litro')),
  cantidad           numeric(14,2) not null check (cantidad > 0),    -- kg o litros liquidados
  precio             numeric(14,2) not null check (precio > 0),
  importe            numeric(14,2) not null check (importe > 0),     -- compra: a pagar; elaboración: servicio a cobrar
  vino_movimiento_id uuid references movimientos_vino(id),           -- pago en vino (cambio de dueño)
  vino_litros        numeric(14,2),
  vino_precio_l      numeric(14,2),
  vino_importe       numeric(14,2),
  comprobante        text,
  vencimiento        date,
  notas              text,
  cc_principal_id    uuid references cc_proveedores(id),
  cc_vino_id         uuid references cc_proveedores(id),
  anulada            boolean not null default false,
  motivo_anulacion   text,
  anulada_en         timestamptz,
  creado_por         uuid references perfiles(id) default auth.uid(),
  created_at         timestamptz not null default now(),
  constraint liquidacion_vino_solo_elaboracion check (vino_movimiento_id is null or tipo = 'elaboracion')
);
create unique index if not exists liquidaciones_uva_numero on liquidaciones_uva (numero);
create index if not exists liquidaciones_uva_proveedor on liquidaciones_uva (proveedor_id, campania);
create unique index if not exists liquidaciones_uva_vino on liquidaciones_uva (vino_movimiento_id)
  where vino_movimiento_id is not null and not anulada;

create table if not exists liquidacion_uva_recepciones (
  liquidacion_id uuid not null references liquidaciones_uva(id) on delete cascade,
  recepcion_id   uuid not null references recepciones_uva(id),
  cantidad       numeric(14,2) not null,
  importe        numeric(14,2) not null,
  primary key (liquidacion_id, recepcion_id)
);
create index if not exists liquidacion_uva_recepciones_recepcion on liquidacion_uva_recepciones (recepcion_id);

alter table liquidaciones_uva enable row level security;
alter table liquidacion_uva_recepciones enable row level security;
create policy lee on liquidaciones_uva for select to authenticated using (es_interno());
create policy lee on liquidacion_uva_recepciones for select to authenticated using (es_interno());
revoke all on liquidaciones_uva, liquidacion_uva_recepciones from anon, authenticated;
grant select on liquidaciones_uva, liquidacion_uva_recepciones to authenticated;

-- Litros elaborados que le tocan a cada pesada (parte de su encubado, por kg).
create or replace view v_uva_a_liquidar with (security_invoker = on) as
select r.id, r.numero, r.fecha, r.campania, r.regimen, r.proveedor_id, r.productor, r.acuerdo_id,
       r.varietal, r.origen, r.neto_kg, r.estado, r.lote_codigo,
       (select round(e.litros * r.neto_kg / e.kg, 2) from v_encubados e where e.id = r.encubado_id) as litros,
       a.precio_kg, a.precio_servicio, a.unidad_servicio
from v_recepciones r
left join acuerdos_uva_precios a on a.acuerdo_id = r.acuerdo_id
where r.regimen in ('compra','terceros') and not r.anulada
  and not exists (select 1 from liquidacion_uva_recepciones lr join liquidaciones_uva lq on lq.id = lr.liquidacion_id
                   where lr.recepcion_id = r.id and not lq.anulada);

create or replace view v_liquidaciones_uva with (security_invoker = on) as
select q.*, p.razon_social as productor,
       q.importe - coalesce(q.vino_importe, 0) as saldo,             -- elaboración: lo que queda por cobrar
       nombre_perfil(q.creado_por) as creado_por_nombre,
       (select string_agg('#' || r.numero, ', ' order by r.numero)
          from liquidacion_uva_recepciones lr join recepciones_uva r on r.id = lr.recepcion_id
         where lr.liquidacion_id = q.id) as recepciones,
       (select m.numero from movimientos_vino m where m.id = q.vino_movimiento_id) as vino_movimiento_numero
from liquidaciones_uva q
join proveedores p on p.id = q.proveedor_id;

-- Vino recibido de productores (cambios de dueño a la bodega) que todavía no se usó como pago.
create or replace view v_vino_recibido_sin_liquidar with (security_invoker = on) as
select m.id, m.numero, m.fecha_efecto, m.motivo, (m.detalle->>'de')::uuid as proveedor_id,
       (select sum(i.litros) from movimiento_vino_items i where i.movimiento_id = m.id and i.litros > 0) as litros,
       (select string_agg(distinct l.codigo, ', ') from movimiento_vino_items i join lotes_vino l on l.id = i.lote_id
         where i.movimiento_id = m.id and i.litros > 0) as lote
from movimientos_vino m
where m.tipo = 'cambio_dueno' and m.estado = 'confirmado' and m.anulado_por_mov is null
  and m.detalle->>'de' is not null and m.detalle->>'a' is null
  and not exists (select 1 from liquidaciones_uva q where q.vino_movimiento_id = m.id and not q.anulada);

grant select on v_uva_a_liquidar, v_liquidaciones_uva, v_vino_recibido_sin_liquidar to authenticated;
revoke all on v_uva_a_liquidar, v_liquidaciones_uva, v_vino_recibido_sin_liquidar from anon;

--   p = { tipo, proveedor_id, recepciones: [uuid], fecha?, precio?, unidad? ('kg'|'litro', solo elaboración),
--         comprobante?, vencimiento?, notas?, vino_movimiento_id?, vino_precio_l? }
create or replace function liquidar_uva(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_tipo text := p->>'tipo'; v_prov uuid := (p->>'proveedor_id')::uuid;
  v_ids uuid[]; v_n int; v_precio numeric; v_unidad text; v_cant numeric; v_importe numeric;
  v_fecha date := coalesce((p->>'fecha')::date, current_date); v_dias int; v_camp int;
  v_vino uuid := nullif(p->>'vino_movimiento_id', '')::uuid; v_vino_l numeric; v_vino_p numeric; v_vino_imp numeric;
  q liquidaciones_uva%rowtype; v_cc uuid; v_cc_vino uuid; v_acuerdos int; v_ac acuerdos_uva_precios%rowtype;
begin
  if not es_interno() then raise exception 'Las liquidaciones las hace el equipo interno'; end if;
  if v_tipo not in ('compra','elaboracion') then raise exception 'Tipo de liquidación inválido'; end if;
  select dias_pago into v_dias from proveedores where id = v_prov;
  if not found then raise exception 'El productor no existe'; end if;
  if jsonb_typeof(p->'recepciones') is distinct from 'array' or jsonb_array_length(p->'recepciones') = 0 then
    raise exception 'Elegí las pesadas que se liquidan';
  end if;
  select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(p->'recepciones') x;

  perform 1 from recepciones_uva where id = any(v_ids) order by id for update;
  select count(*), count(distinct acuerdo_id), min(campania) into v_n, v_acuerdos, v_camp
    from recepciones_uva where id = any(v_ids);
  if v_n <> cardinality(v_ids) then raise exception 'Alguna de las pesadas no existe'; end if;
  if exists (select 1 from recepciones_uva where id = any(v_ids)
             and (anulada or proveedor_id is distinct from v_prov
                  or regimen <> case v_tipo when 'compra' then 'compra' else 'terceros' end)) then
    raise exception 'Todas las pesadas tienen que ser de este productor, no anuladas y de %',
      case v_tipo when 'compra' then 'uva comprada' else 'uva elaborada a su nombre' end;
  end if;
  if exists (select 1 from liquidacion_uva_recepciones lr join liquidaciones_uva lq on lq.id = lr.liquidacion_id
             where lr.recepcion_id = any(v_ids) and not lq.anulada) then
    raise exception 'Alguna de las pesadas ya está liquidada';
  end if;

  -- precio: el indicado o el del acuerdo (si todas comparten uno)
  if v_acuerdos = 1 and not exists (select 1 from recepciones_uva where id = any(v_ids) and acuerdo_id is null) then
    select a.* into v_ac from acuerdos_uva_precios a where a.acuerdo_id = (select acuerdo_id from recepciones_uva where id = v_ids[1]);
  end if;
  v_unidad := case when v_tipo = 'compra' then 'kg'
                   else coalesce(nullif(p->>'unidad', ''), v_ac.unidad_servicio, 'kg') end;
  v_precio := coalesce(nullif(p->>'precio', '')::numeric,
                       case v_tipo when 'compra' then v_ac.precio_kg else v_ac.precio_servicio end);
  if v_precio is null or v_precio <= 0 then raise exception 'Indicá el precio (o cargalo en el acuerdo)'; end if;
  if v_unidad not in ('kg','litro') then raise exception 'Unidad inválida'; end if;

  if to_regclass('pg_temp._liq_rec') is null then
    create temp table _liq_rec (recepcion_id uuid, cantidad numeric) on commit drop;
  end if;
  delete from _liq_rec;
  if v_unidad = 'kg' then
    insert into _liq_rec select id, neto_kg from recepciones_uva where id = any(v_ids);
  else
    if exists (select 1 from v_uva_a_liquidar where id = any(v_ids) and litros is null) then
      raise exception 'Para liquidar por litro las pesadas tienen que estar encubadas';
    end if;
    insert into _liq_rec select id, litros from v_uva_a_liquidar where id = any(v_ids);
  end if;
  select sum(cantidad) into v_cant from _liq_rec;
  v_importe := round(v_cant * v_precio, 2);

  -- pago en vino
  if v_vino is not null then
    if v_tipo <> 'elaboracion' then raise exception 'El pago en vino es para el servicio de elaboración'; end if;
    select litros into v_vino_l from v_vino_recibido_sin_liquidar where id = v_vino and proveedor_id = v_prov;
    if not found then raise exception 'Ese cambio de dueño no es vino recibido de este productor (o ya se usó)'; end if;
    v_vino_p := nullif(p->>'vino_precio_l', '')::numeric;
    if v_vino_p is null or v_vino_p <= 0 then raise exception 'Indicá a qué precio por litro se toma el vino'; end if;
    v_vino_imp := round(v_vino_l * v_vino_p, 2);
  end if;

  insert into liquidaciones_uva (tipo, proveedor_id, campania, fecha, unidad, cantidad, precio, importe,
                                 vino_movimiento_id, vino_litros, vino_precio_l, vino_importe,
                                 comprobante, vencimiento, notas)
  values (v_tipo, v_prov, v_camp, v_fecha, v_unidad, v_cant, v_precio, v_importe,
          v_vino, v_vino_l, v_vino_p, v_vino_imp,
          nullif(btrim(p->>'comprobante'), ''), nullif(p->>'vencimiento', '')::date, nullif(btrim(p->>'notas'), ''))
  returning * into q;
  insert into liquidacion_uva_recepciones (liquidacion_id, recepcion_id, cantidad, importe)
  select q.id, recepcion_id, cantidad, round(cantidad * v_precio, 2) from _liq_rec;

  -- cuenta corriente del productor (importe > 0 = le debemos)
  if v_tipo = 'compra' then
    insert into cc_proveedores (proveedor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, created_by)
    values (v_prov, v_fecha, 'factura', v_importe, coalesce(q.vencimiento, v_fecha + coalesce(v_dias, 0)),
            coalesce(q.comprobante, 'LIQ-UVA-' || q.numero),
            'Compra de uva · liquidación ' || q.numero || ' · ' || trim(to_char(v_cant, 'FM999G999G990D0')) || ' kg', auth.uid())
    returning id into v_cc;
  else
    insert into cc_proveedores (proveedor_id, fecha, tipo, importe, comprobante, descripcion, created_by)
    values (v_prov, v_fecha, 'ajuste', -v_importe, coalesce(q.comprobante, 'LIQ-ELAB-' || q.numero),
            'Servicio de elaboración · liquidación ' || q.numero || ' · ' || trim(to_char(v_cant, 'FM999G999G990D0')) || ' ' || v_unidad,
            auth.uid())
    returning id into v_cc;
    if v_vino is not null then
      insert into cc_proveedores (proveedor_id, fecha, tipo, importe, comprobante, descripcion, created_by)
      values (v_prov, v_fecha, 'ajuste', v_vino_imp, 'LIQ-ELAB-' || q.numero || '-VINO',
              'Pago en vino · ' || trim(to_char(v_vino_l, 'FM999G999G990D0')) || ' L a ' || v_vino_p || ' por litro', auth.uid())
      returning id into v_cc_vino;
    end if;
  end if;
  update liquidaciones_uva set cc_principal_id = v_cc, cc_vino_id = v_cc_vino where id = q.id;

  return jsonb_build_object('id', q.id, 'numero', q.numero, 'importe', v_importe, 'vino_importe', v_vino_imp);
end $$;

create or replace function anular_liquidacion_uva(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare q liquidaciones_uva%rowtype;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indicá el motivo de la anulación'; end if;
  select * into q from liquidaciones_uva where id = p_id for update;
  if not found then raise exception 'La liquidación no existe'; end if;
  if q.anulada then raise exception 'La liquidación % ya está anulada', q.numero; end if;
  if q.tipo = 'compra' and q.cc_principal_id is not null then
    if exists (select 1 from aplicaciones_pago where factura_id = q.cc_principal_id) then
      raise exception 'La liquidación % ya tiene pagos aplicados: no se puede anular', q.numero;
    end if;
  end if;
  update liquidaciones_uva set cc_principal_id = null, cc_vino_id = null, anulada = true,
         motivo_anulacion = btrim(p_motivo), anulada_en = now() where id = p_id;
  delete from cc_proveedores where id in (q.cc_principal_id, q.cc_vino_id);
end $$;

revoke execute on function cambiar_dueno_vino(jsonb, boolean), liquidar_uva(jsonb),
  anular_liquidacion_uva(uuid, text) from public, anon, authenticated;
grant execute on function cambiar_dueno_vino(jsonb, boolean), liquidar_uva(jsonb), anular_liquidacion_uva(uuid, text)
  to authenticated;
