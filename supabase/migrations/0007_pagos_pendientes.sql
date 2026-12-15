-- =====================================================================
-- 0007 · Pendientes de pago, aplicación de pagos y cartera de cheques
--
-- * pendientes_pago: obligaciones sin factura (sueldos, impuestos,
--   alquiler, préstamos…) con vencimiento; se cargan sueltas o en serie
--   (cuotas / recurrencia) con crear_pendientes().
-- * pagos_proveedores pasa a ser el libro de TODOS los pagos que hacemos
--   ("pagos emitidos"): el proveedor es opcional (beneficiario libre).
-- * aplicaciones_pago: a qué se aplica cada pago, en una o varias partes:
--   facturas de proveedores, "a cuenta" de un proveedor, pendientes de
--   pago o gastos internos sin factura. Lo no aplicado queda "sin aplicar".
-- * cheques: cartera de cheques de terceros (recibidos de distribuidores,
--   se depositan o se endosan para pagar) y cheques propios emitidos.
--
-- Aditiva: no borra ni modifica datos existentes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Pagos emitidos: proveedor opcional
-- ---------------------------------------------------------------------
alter table pagos_proveedores alter column proveedor_id drop not null;
alter table pagos_proveedores
  add column beneficiario     text,
  add column cheques_terceros boolean not null default false;   -- pagado endosando cheques de la cartera

-- ---------------------------------------------------------------------
-- 2. Pendientes de pago (sin factura)
-- ---------------------------------------------------------------------
create table pendientes_pago (
  id           uuid primary key default gen_random_uuid(),
  concepto     text not null check (trim(concepto) <> ''),
  categoria    text not null default 'otro'
               check (categoria in ('sueldos','cargas_sociales','impuestos','alquiler','servicios','prestamo',
                                    'tarjeta','honorarios','flete','comisiones','bancarios','retiro','otro')),
  beneficiario text,
  importe      numeric(14,2) not null check (importe > 0),
  vencimiento  date not null,
  serie_id     uuid,          -- agrupa las cuotas / repeticiones
  cuota        int,
  cuotas       int,
  anulado      boolean not null default false,
  notas        text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);
create index on pendientes_pago (vencimiento);
create index on pendientes_pago (serie_id);

-- ---------------------------------------------------------------------
-- 3. Cheques (cartera de terceros y propios)
-- ---------------------------------------------------------------------
create table cheques (
  id               uuid primary key default gen_random_uuid(),
  tipo             text not null check (tipo in ('tercero','propio')),
  echeq            boolean not null default false,
  numero           text not null,
  banco            text,
  librador         text,                 -- quién lo firmó (terceros)
  importe          numeric(14,2) not null check (importe > 0),
  fecha_emision    date,
  fecha_pago       date not null,        -- desde cuándo se puede cobrar
  estado           text not null,
  fecha_estado     date,
  distribuidor_id  uuid references distribuidores(id),
  pago_recibido_id uuid unique references pagos(id),
  pago_emitido_id  uuid references pagos_proveedores(id),
  notas            text,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  check ((tipo = 'tercero' and estado in ('en_cartera','depositado','acreditado','endosado','rechazado'))
      or (tipo = 'propio'  and estado in ('emitido','debitado')))
);
create index on cheques (tipo, estado, fecha_pago);

-- ---------------------------------------------------------------------
-- 4. Aplicaciones de pagos
-- ---------------------------------------------------------------------
create table aplicaciones_pago (
  id              uuid primary key default gen_random_uuid(),
  pago_id         uuid not null references pagos_proveedores(id),
  importe         numeric(14,2) not null check (importe > 0),
  factura_id      uuid references cc_proveedores(id),
  proveedor_id    uuid references proveedores(id),        -- a cuenta de un proveedor, sin factura
  pendiente_id    uuid references pendientes_pago(id),
  categoria_gasto text check (categoria_gasto in ('sueldos','cargas_sociales','impuestos','alquiler','servicios','prestamo',
                                    'tarjeta','honorarios','flete','comisiones','bancarios','retiro','otro')),
  descripcion     text,
  fecha           date not null default current_date,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  check (num_nonnulls(factura_id, proveedor_id, pendiente_id, categoria_gasto) = 1)
);
create index on aplicaciones_pago (pago_id);
create index on aplicaciones_pago (factura_id);
create index on aplicaciones_pago (pendiente_id);

-- El movimiento de cuenta corriente que genera aplicar a un proveedor un
-- pago que se cargó sin proveedor. Se borra junto con la aplicación.
alter table cc_proveedores add column aplicacion_id uuid references aplicaciones_pago(id) on delete cascade;

-- ---------------------------------------------------------------------
-- 5. Triggers de pagos emitidos
-- ---------------------------------------------------------------------
create or replace function antes_pago_proveedor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by   := auth.uid();
  new.numero       := nullif(trim(new.numero), '');
  new.banco        := nullif(trim(new.banco), '');
  new.beneficiario := nullif(trim(new.beneficiario), '');
  -- Solo registrar_pago_emitido() marca un pago como endoso de cheques de terceros
  new.cheques_terceros := coalesce(current_setting('app.endoso', true), '') = 'on';
  if new.proveedor_id is null and new.beneficiario is null then
    raise exception 'Indicá el proveedor o a quién se le paga.';
  end if;
  if new.medio::text in ('cheque', 'echeq') then
    if new.numero is null then raise exception 'Para un cheque o eCheq indicá el número.'; end if;
    if new.fecha_acreditacion is null then raise exception 'Para un cheque o eCheq indicá la fecha de vencimiento (cobro).'; end if;
  end if;
  return new;
end $$;

create or replace function despues_pago_proveedor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.proveedor_id is not null then
    insert into cc_proveedores (proveedor_id, fecha, tipo, importe, comprobante, descripcion, pago_id, created_by)
    values (new.proveedor_id, new.fecha, 'pago', -new.importe,
            etiqueta_medio(new.medio) || coalesce(' ' || new.numero, ''),
            'Pago ' || etiqueta_medio(new.medio)
              || case when new.cheques_terceros then ' de terceros (endoso)' else '' end
              || coalesce(' — ' || new.banco, '')
              || coalesce(' — vence ' || to_char(new.fecha_acreditacion, 'DD/MM/YYYY'), ''),
            new.id, auth.uid());
  end if;
  -- Cheque / eCheq propio: queda en la lista de cheques emitidos (para el cashflow)
  if new.medio::text in ('cheque', 'echeq') and not new.cheques_terceros then
    insert into cheques (tipo, echeq, numero, banco, importe, fecha_emision, fecha_pago, estado, pago_emitido_id, created_by)
    values ('propio', new.medio::text = 'echeq', new.numero, new.banco, new.importe, new.fecha,
            new.fecha_acreditacion, 'emitido', new.id, auth.uid());
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 6. Cheques recibidos de distribuidores → cartera
-- ---------------------------------------------------------------------
create or replace function cheque_recibido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'confirmado' and new.medio::text in ('cheque', 'echeq')
     and (tg_op = 'INSERT' or old.estado <> 'confirmado') then
    insert into cheques (tipo, echeq, numero, banco, importe, fecha_emision, fecha_pago, estado,
                         distribuidor_id, pago_recibido_id, created_by)
    values ('tercero', new.medio::text = 'echeq', coalesce(new.numero, 's/n'), new.banco, new.importe, new.fecha,
            coalesce(new.fecha_acreditacion, new.fecha), 'en_cartera', new.distribuidor_id, new.id, auth.uid())
    on conflict (pago_recibido_id) do nothing;
  end if;
  return new;
end $$;
create trigger t_cheque_recibido after insert or update on pagos
  for each row execute function cheque_recibido();

-- Cheques confirmados antes de esta versión: los que todavía no vencieron
-- entran en cartera; los ya vencidos se suponen acreditados.
create or replace function incorporar_cheques_recibidos() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  insert into cheques (tipo, echeq, numero, banco, importe, fecha_emision, fecha_pago, estado, fecha_estado,
                       distribuidor_id, pago_recibido_id, created_by)
  select 'tercero', p.medio::text = 'echeq', coalesce(p.numero, 's/n'), p.banco, p.importe, p.fecha,
         coalesce(p.fecha_acreditacion, p.fecha),
         case when coalesce(p.fecha_acreditacion, p.fecha) >= current_date then 'en_cartera' else 'acreditado' end,
         case when coalesce(p.fecha_acreditacion, p.fecha) < current_date then coalesce(p.fecha_acreditacion, p.fecha) end,
         p.distribuidor_id, p.id, auth.uid()
  from pagos p
  where p.estado = 'confirmado' and p.medio::text in ('cheque', 'echeq')
    and not exists (select 1 from cheques c where c.pago_recibido_id = p.id);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function cambiar_estado_cheque(p_cheque uuid, p_estado text, p_fecha date default null, p_notas text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare c cheques%rowtype;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into c from cheques where id = p_cheque for update;
  if not found then raise exception 'Cheque inexistente'; end if;
  if not (
       (c.tipo = 'tercero' and c.estado = 'en_cartera' and p_estado in ('depositado', 'rechazado'))
    or (c.tipo = 'tercero' and c.estado = 'depositado' and p_estado in ('acreditado', 'rechazado', 'en_cartera'))
    or (c.tipo = 'tercero' and c.estado = 'endosado'   and p_estado = 'rechazado')
    or (c.tipo = 'propio'  and c.estado = 'emitido'    and p_estado = 'debitado')
    or (c.tipo = 'propio'  and c.estado = 'debitado'   and p_estado = 'emitido')
  ) then
    raise exception 'No se puede pasar un cheque % de "%" a "%".', c.tipo, c.estado, p_estado;
  end if;
  update cheques set estado = p_estado, fecha_estado = coalesce(p_fecha, current_date),
         notas = coalesce(nullif(trim(p_notas), ''), notas)
   where id = p_cheque;
end $$;

-- ---------------------------------------------------------------------
-- 7. Registrar un pago emitido (con o sin cheques de la cartera)
-- ---------------------------------------------------------------------
create or replace function registrar_pago_emitido(
  p_fecha date, p_medio medio_pago, p_importe numeric, p_numero text, p_banco text,
  p_vencimiento date, p_proveedor uuid, p_beneficiario text, p_notas text, p_cheques uuid[] default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_total numeric; v_nros text; v_vto date; v_echeq boolean; v_n int; v_malo text;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  p_fecha := coalesce(p_fecha, current_date);

  if coalesce(array_length(p_cheques, 1), 0) > 0 then
    perform 1 from cheques where id = any(p_cheques) for update;
    select numero into v_malo from cheques
     where id = any(p_cheques) and (tipo <> 'tercero' or estado <> 'en_cartera') limit 1;
    if found then raise exception 'El cheque % ya no está en cartera.', v_malo; end if;
    select count(*), sum(importe), string_agg(numero, ', ' order by fecha_pago), min(fecha_pago), bool_and(echeq)
      into v_n, v_total, v_nros, v_vto, v_echeq
      from cheques where id = any(p_cheques);
    if v_n <> array_length(p_cheques, 1) then raise exception 'Cheque inexistente'; end if;

    perform set_config('app.endoso', 'on', true);
    insert into pagos_proveedores (proveedor_id, beneficiario, fecha, importe, medio, numero, fecha_acreditacion, notas)
    values (p_proveedor, p_beneficiario, p_fecha, v_total,
            case when v_echeq then 'echeq' else 'cheque' end::medio_pago, v_nros, v_vto, nullif(trim(p_notas), ''))
    returning id into v_id;
    perform set_config('app.endoso', 'off', true);

    update cheques set estado = 'endosado', fecha_estado = p_fecha, pago_emitido_id = v_id
     where id = any(p_cheques);
  else
    if coalesce(p_importe, 0) <= 0 then raise exception 'El importe debe ser mayor a cero.'; end if;
    insert into pagos_proveedores (proveedor_id, beneficiario, fecha, importe, medio, numero, banco, fecha_acreditacion, notas)
    values (p_proveedor, p_beneficiario, p_fecha, p_importe, p_medio, p_numero, p_banco, p_vencimiento, nullif(trim(p_notas), ''))
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 8. Aplicaciones: validación y efecto en la cuenta del proveedor
-- ---------------------------------------------------------------------
create or replace function antes_aplicacion() returns trigger
language plpgsql security definer set search_path = public as $$
declare p pagos_proveedores%rowtype; f cc_proveedores%rowtype; pe pendientes_pago%rowtype; v_usado numeric;
begin
  new.created_by  := auth.uid();
  new.descripcion := nullif(trim(new.descripcion), '');
  select * into p from pagos_proveedores where id = new.pago_id for update;
  if not found then raise exception 'Pago inexistente'; end if;

  select coalesce(sum(importe), 0) into v_usado from aplicaciones_pago where pago_id = new.pago_id;
  if v_usado + new.importe > p.importe then
    raise exception 'El pago es de %: ya hay % aplicado, quedan % para aplicar.',
      fmt_ars(p.importe), fmt_ars(v_usado), fmt_ars(p.importe - v_usado);
  end if;

  if new.factura_id is not null then
    select * into f from cc_proveedores where id = new.factura_id for update;
    if not found or f.tipo <> 'factura' then raise exception 'Solo se puede aplicar a facturas de proveedores.'; end if;
    if p.proveedor_id is not null and f.proveedor_id <> p.proveedor_id then
      raise exception 'La factura % es de otro proveedor.', f.comprobante;
    end if;
    select coalesce(sum(importe), 0) into v_usado from aplicaciones_pago where factura_id = new.factura_id;
    if v_usado + new.importe > f.importe then
      raise exception 'La factura % es de % y ya tiene % aplicado.', f.comprobante, fmt_ars(f.importe), fmt_ars(v_usado);
    end if;
  elsif p.proveedor_id is not null then
    raise exception 'Este pago se hizo a un proveedor: solo se aplica a sus facturas (lo que no se aplica queda a cuenta).';
  elsif new.pendiente_id is not null then
    select * into pe from pendientes_pago where id = new.pendiente_id for update;
    if not found then raise exception 'Pendiente inexistente'; end if;
    if pe.anulado then raise exception 'El pendiente "%" está anulado.', pe.concepto; end if;
    select coalesce(sum(importe), 0) into v_usado from aplicaciones_pago where pendiente_id = new.pendiente_id;
    if v_usado + new.importe > pe.importe then
      raise exception '"%" es de % y ya tiene % pagado.', pe.concepto, fmt_ars(pe.importe), fmt_ars(v_usado);
    end if;
  end if;
  return new;
end $$;
create trigger t_antes_aplicacion before insert on aplicaciones_pago
  for each row execute function antes_aplicacion();

create or replace function despues_aplicacion() returns trigger
language plpgsql security definer set search_path = public as $$
declare p pagos_proveedores%rowtype; v_prov uuid; v_comp text;
begin
  select * into p from pagos_proveedores where id = new.pago_id;
  if p.proveedor_id is null and (new.factura_id is not null or new.proveedor_id is not null) then
    if new.factura_id is not null then
      select proveedor_id, comprobante into v_prov, v_comp from cc_proveedores where id = new.factura_id;
    else
      v_prov := new.proveedor_id;
    end if;
    insert into cc_proveedores (proveedor_id, fecha, tipo, importe, comprobante, descripcion, pago_id, aplicacion_id, created_by)
    values (v_prov, p.fecha, 'pago', -new.importe,
            etiqueta_medio(p.medio) || coalesce(' ' || p.numero, ''),
            'Pago ' || etiqueta_medio(p.medio)
              || case when p.cheques_terceros then ' de terceros (endoso)' else '' end
              || coalesce(' — aplicado a factura ' || v_comp, ' — a cuenta'),
            p.id, new.id, auth.uid());
  end if;
  return new;
end $$;
create trigger t_despues_aplicacion after insert on aplicaciones_pago
  for each row execute function despues_aplicacion();

-- Varias aplicaciones de una vez:
-- [{"factura_id": "…", "importe": 100}, {"pendiente_id": "…", "importe": 50},
--  {"proveedor_id": "…", "importe": 10}, {"categoria_gasto": "servicios", "descripcion": "Luz", "importe": 20}]
create or replace function aplicar_pago(p_pago uuid, p_items jsonb, p_fecha date default null) returns int
language plpgsql security definer set search_path = public as $$
declare i jsonb; n int := 0;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  for i in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce((i->>'importe')::numeric, 0) <= 0 then continue; end if;
    insert into aplicaciones_pago (pago_id, importe, factura_id, proveedor_id, pendiente_id, categoria_gasto, descripcion, fecha)
    values (p_pago, (i->>'importe')::numeric, (i->>'factura_id')::uuid, (i->>'proveedor_id')::uuid,
            (i->>'pendiente_id')::uuid, nullif(i->>'categoria_gasto', ''), i->>'descripcion',
            coalesce(p_fecha, current_date));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Indicá al menos un importe a aplicar.'; end if;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 9. Pendientes: alta en serie y control de edición
-- ---------------------------------------------------------------------
create or replace function crear_pendientes(
  p_concepto text, p_categoria text, p_beneficiario text, p_importe numeric, p_vencimiento date,
  p_frecuencia text default 'unica', p_cantidad int default 1, p_notas text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_serie uuid := gen_random_uuid(); v_paso interval; v_n int; k int;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if coalesce(p_importe, 0) <= 0 then raise exception 'El importe debe ser mayor a cero.'; end if;
  if p_vencimiento is null then raise exception 'Indicá el vencimiento.'; end if;
  v_paso := case p_frecuencia
    when 'unica' then null when 'semanal' then interval '7 days' when 'quincenal' then interval '14 days'
    when 'mensual' then interval '1 month' when 'bimestral' then interval '2 months'
    when 'trimestral' then interval '3 months' when 'semestral' then interval '6 months'
    when 'anual' then interval '1 year'
    else null end;
  if p_frecuencia not in ('unica','semanal','quincenal','mensual','bimestral','trimestral','semestral','anual') then
    raise exception 'Frecuencia desconocida: %', p_frecuencia;
  end if;
  v_n := case when v_paso is null then 1 else coalesce(p_cantidad, 1) end;
  if v_n < 1 or v_n > 120 then raise exception 'La cantidad de cuotas debe estar entre 1 y 120.'; end if;
  for k in 0 .. v_n - 1 loop
    insert into pendientes_pago (concepto, categoria, beneficiario, importe, vencimiento, serie_id, cuota, cuotas, notas, created_by)
    values (trim(p_concepto), coalesce(nullif(p_categoria, ''), 'otro'), nullif(trim(p_beneficiario), ''), p_importe,
            -- siempre desde el primer vencimiento: 31/01 + 1 mes = 28/02, + 2 meses = 31/03
            (p_vencimiento + coalesce(v_paso * k, interval '0'))::date,
            v_serie, case when v_n > 1 then k + 1 end, case when v_n > 1 then v_n end,
            nullif(trim(p_notas), ''), auth.uid());
  end loop;
  return v_serie;
end $$;

create or replace function antes_editar_pendiente() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pagado numeric;
begin
  select coalesce(sum(importe), 0) into v_pagado from aplicaciones_pago where pendiente_id = new.id;
  if new.importe < v_pagado then
    raise exception 'Ya hay % pagado de "%": el importe no puede ser menor.', fmt_ars(v_pagado), new.concepto;
  end if;
  new.serie_id := old.serie_id; new.cuota := old.cuota; new.cuotas := old.cuotas;
  new.created_by := old.created_by; new.created_at := old.created_at;
  return new;
end $$;
create trigger t_antes_editar_pendiente before update on pendientes_pago
  for each row execute function antes_editar_pendiente();

-- ---------------------------------------------------------------------
-- 10. Vistas
-- ---------------------------------------------------------------------
-- Facturas de proveedores: primero lo aplicado a mano a cada factura; el
-- resto de los créditos (pagos a cuenta, notas de crédito, ajustes) se
-- imputa por vencimiento, como antes.
create or replace view v_facturas_proveedores with (security_invoker = on) as
with man as (
  select factura_id, sum(importe) as manual from aplicaciones_pago where factura_id is not null group by factura_id
),
deb as (
  select c.id, c.proveedor_id, c.fecha, c.tipo, c.comprobante, c.descripcion, c.importe,
         coalesce(c.vencimiento, c.fecha) as vencimiento,
         coalesce(man.manual, 0) as manual,
         c.importe - coalesce(man.manual, 0) as resto,
         sum(c.importe - coalesce(man.manual, 0)) over (partition by c.proveedor_id
                              order by coalesce(c.vencimiento, c.fecha), c.fecha, c.created_at, c.id) as acumulado
  from cc_proveedores c left join man on man.factura_id = c.id
  where c.importe > 0
),
cre as (
  select proveedor_id, -sum(importe) as creditos from cc_proveedores where importe < 0 group by proveedor_id
),
mtot as (
  select proveedor_id, sum(manual) as manual from deb group by proveedor_id
),
x as (
  select deb.*,
         deb.manual + least(deb.resto, greatest(0,
           coalesce(cre.creditos, 0) - coalesce(mtot.manual, 0) - (deb.acumulado - deb.resto))) as cancelado
  from deb left join cre on cre.proveedor_id = deb.proveedor_id
           left join mtot on mtot.proveedor_id = deb.proveedor_id
)
select x.id, x.proveedor_id, p.razon_social as proveedor, x.fecha, x.tipo, x.comprobante, x.descripcion,
       x.vencimiento, x.importe, x.cancelado, x.importe - x.cancelado as pendiente,
       case
         when x.importe - x.cancelado <= 0 then 'pagada'
         when x.vencimiento < current_date then 'vencida'
         when x.cancelado > 0 then 'parcial'
         else 'pendiente'
       end as estado,
       case when x.importe - x.cancelado > 0 and x.vencimiento < current_date then current_date - x.vencimiento end as dias_vencida,
       x.manual as aplicado_manual
from x join proveedores p on p.id = x.proveedor_id;

-- Lo vencido sale de las facturas (respeta lo aplicado a mano)
create or replace view v_saldos_proveedores with (security_invoker = on) as
select p.id as proveedor_id, p.razon_social as proveedor, p.rubro, p.dias_pago, p.activo,
       coalesce((select sum(c.importe) from cc_proveedores c where c.proveedor_id = p.id), 0) as saldo,
       coalesce((select sum(f.pendiente) from v_facturas_proveedores f
                  where f.proveedor_id = p.id and f.vencimiento < current_date), 0) as vencido,
       (select max(c.fecha) from cc_proveedores c where c.proveedor_id = p.id and c.tipo = 'pago') as ultimo_pago
from proveedores p;

create view v_pendientes_pago with (security_invoker = on) as
select pe.*, coalesce(a.pagado, 0) as pagado,
       case when pe.anulado then 0 else pe.importe - coalesce(a.pagado, 0) end as saldo,
       case
         when pe.anulado then 'anulado'
         when pe.importe - coalesce(a.pagado, 0) <= 0 then 'pagado'
         when pe.vencimiento < current_date then 'vencido'
         when coalesce(a.pagado, 0) > 0 then 'parcial'
         else 'pendiente'
       end as estado,
       case when not pe.anulado and pe.importe - coalesce(a.pagado, 0) > 0 and pe.vencimiento < current_date
            then current_date - pe.vencimiento end as dias_vencido
from pendientes_pago pe
left join (select pendiente_id, sum(importe) as pagado from aplicaciones_pago
            where pendiente_id is not null group by pendiente_id) a on a.pendiente_id = pe.id;

create view v_pagos_emitidos with (security_invoker = on) as
select pp.*, pr.razon_social as proveedor,
       coalesce(pr.razon_social, pp.beneficiario) as destinatario,
       coalesce(a.aplicado, 0) as aplicado,
       pp.importe - coalesce(a.aplicado, 0) as sin_aplicar
from pagos_proveedores pp
left join proveedores pr on pr.id = pp.proveedor_id
left join (select pago_id, sum(importe) as aplicado from aplicaciones_pago group by pago_id) a on a.pago_id = pp.id;

create view v_aplicaciones_pago with (security_invoker = on) as
select a.*, pp.fecha as fecha_pago, pp.medio, pp.numero, coalesce(pr.razon_social, pp.beneficiario) as pagado_a,
       case when a.factura_id is not null then 'factura'
            when a.proveedor_id is not null then 'a_cuenta'
            when a.pendiente_id is not null then 'pendiente'
            else 'gasto' end as destino,
       coalesce('Factura ' || f.comprobante || ' · ' || fp.razon_social,
                'A cuenta · ' || ap.razon_social,
                pe.concepto || coalesce(' (' || pe.cuota || '/' || pe.cuotas || ')', ''),
                coalesce(a.descripcion, a.categoria_gasto)) as detalle
from aplicaciones_pago a
join pagos_proveedores pp on pp.id = a.pago_id
left join proveedores pr on pr.id = pp.proveedor_id
left join cc_proveedores f on f.id = a.factura_id
left join proveedores fp on fp.id = f.proveedor_id
left join proveedores ap on ap.id = a.proveedor_id
left join pendientes_pago pe on pe.id = a.pendiente_id;

create view v_cheques with (security_invoker = on) as
select c.*, d.razon_social as distribuidor,
       coalesce(pr.razon_social, pp.beneficiario) as entregado_a,
       c.fecha_pago - current_date as dias
from cheques c
left join distribuidores d on d.id = c.distribuidor_id
left join pagos_proveedores pp on pp.id = c.pago_emitido_id
left join proveedores pr on pr.id = pp.proveedor_id;

-- ---------------------------------------------------------------------
-- 11. Seguridad
-- ---------------------------------------------------------------------
alter table pendientes_pago   enable row level security;
alter table cheques           enable row level security;
alter table aplicaciones_pago enable row level security;

create policy interno_lee    on pendientes_pago for select to authenticated using (es_interno());
create policy interno_edita  on pendientes_pago for update to authenticated using (es_interno()) with check (es_interno());
create policy interno_lee    on cheques for select to authenticated using (es_interno());
-- Cheque de terceros recibido por fuera de la app (de un cliente directo, etc.)
create policy interno_carga  on cheques for insert to authenticated
  with check (es_interno() and tipo = 'tercero' and estado = 'en_cartera'
              and pago_emitido_id is null and pago_recibido_id is null);
create policy interno_lee    on aplicaciones_pago for select to authenticated using (es_interno());
create policy interno_crea   on aplicaciones_pago for insert to authenticated with check (es_interno());
create policy interno_quita  on aplicaciones_pago for delete to authenticated using (es_interno());

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, authenticated, public;
grant execute on function entregar_pedido(uuid, date, text), anular_venta(uuid), aprobar_devolucion(uuid),
  aprobar_conteo(uuid), ajustar_stock(uuid, uuid, modalidad_stock, int, text),
  crear_pedido(uuid, modalidad_stock, date, text, jsonb), registrar_venta(uuid, uuid, date, text, text, jsonb),
  crear_devolucion(uuid, date, text, jsonb), crear_conteo(uuid, date, text, jsonb), aumentar_lista(uuid, numeric, numeric),
  mi_rol(), es_interno(), es_admin(), mi_distribuidor(), puede_operar(), fmt_ars(numeric),
  costo_a_fecha(uuid, date),
  est_facturacion(date, date, text, uuid), est_roi_distribuidores(date, date),
  est_sellout(date, date, text, uuid), est_movimientos(date, date, uuid),
  registrar_comprobante(uuid, tipo_cc, date, text, numeric, date, text), etiqueta_medio(medio_pago),
  mover_deposito(uuid, text, date, jsonb, text, text, uuid), trasladar(uuid, uuid, date, jsonb, text),
  registrar_produccion(uuid, uuid, int, date, jsonb, text), anular_produccion(uuid),
  entregar_pedido_desde(uuid, date, text, uuid),
  registrar_comprobante_proveedor(uuid, tipo_cc_proveedor, date, text, numeric, date, text),
  costo_insumo_a_fecha(uuid, date), aplicar_costo_receta(uuid),
  crm_cuenta_desde(uuid, uuid),
  est_antiguedad_deuda(text),
  crear_pendientes(text, text, text, numeric, date, text, int, text),
  registrar_pago_emitido(date, medio_pago, numeric, text, text, date, uuid, text, text, uuid[]),
  aplicar_pago(uuid, jsonb, date),
  cambiar_estado_cheque(uuid, text, date, text),
  incorporar_cheques_recibidos()
  to authenticated;
