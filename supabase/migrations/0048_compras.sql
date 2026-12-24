-- 0048 · Compras (capítulo administrativo)
-- Circuito: solicitud de insumos (desde una orden de trabajo, un embotellado planificado, una necesidad o a mano)
--   → aprobación del supervisor (enólogo para lo de bodega, o un admin; nunca quien la pidió, salvo admin)
--   → compras pide presupuestos (cotizaciones) y elige
--   → orden de compra con precios, IVA, entrega, lugar y forma de pago; la emite un admin (o un interno hasta un monto)
--   → se envía por email al proveedor
--   → recepción contra la OC (entra al depósito, parcial o total)
--   → factura contra la OC (control de tres vías: pedido × recibido × facturado) → cuenta del proveedor = pendiente de pago.
-- Además: necesidades de compra (stock mínimo + lo que piden los embotellados planificados, con el plazo de reposición
-- de cada insumo para pedir con anticipación).
-- Todo aditivo. Plata (precios, cotizaciones, órdenes) solo para internos: el enólogo y el operario piden, aprueban
-- y reciben sin ver precios.

-- ---------------------------------------------------------------------------
-- Datos de compra de los insumos y configuración
-- ---------------------------------------------------------------------------
alter table insumos
  add column if not exists plazo_reposicion_dias int not null default 15 check (plazo_reposicion_dias between 0 and 365),
  add column if not exists lote_compra numeric(14,3) check (lote_compra > 0),
  add column if not exists proveedor_habitual_id uuid references proveedores(id);

create table if not exists config_compras (
  id                      int primary key default 1 check (id = 1),
  tolerancia_factura_pct  numeric(6,2) not null default 2 check (tolerancia_factura_pct between 0 and 50),
  tolerancia_recepcion_pct numeric(6,2) not null default 10 check (tolerancia_recepcion_pct between 0 and 100),
  monto_emision_sin_admin numeric(14,2) not null default 0 check (monto_emision_sin_admin >= 0),
  dias_margen             int not null default 7 check (dias_margen between 0 and 120),
  deposito_recepcion_id   uuid references depositos(id),
  condiciones_generales   text,
  updated_at              timestamptz not null default now()
);
insert into config_compras (id, condiciones_generales) values (1,
  'Indicar el número de orden de compra en el remito y en la factura. La mercadería se recibe contra esta orden: cantidades de más o productos distintos pueden ser rechazados. La factura se paga según la forma de pago pactada desde su recepción.')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Solicitudes de compra (sin precios)
-- ---------------------------------------------------------------------------
create sequence if not exists solicitudes_compra_numero_seq;
create table if not exists solicitudes_compra (
  id               uuid primary key default gen_random_uuid(),
  numero           int not null unique default nextval('solicitudes_compra_numero_seq'),
  estado           text not null default 'pendiente'
                   check (estado in ('pendiente','aprobada','rechazada','en_compras','ordenada','cancelada')),
  ambito           text not null default 'bodega' check (ambito in ('bodega','red')),
  urgente          boolean not null default false,
  fecha_necesidad  date not null,
  motivo           text,
  orden_trabajo_id uuid references ordenes_trabajo(id),
  embotellado_id   uuid references embotellados(id),
  solicitado_por   uuid references perfiles(id),
  resuelto_por     uuid references perfiles(id),
  resuelto_en      timestamptz,
  respuesta        text,
  created_at       timestamptz not null default now()
);
create index if not exists solicitudes_compra_estado_idx on solicitudes_compra (estado, fecha_necesidad);
create index if not exists solicitudes_compra_ot_idx on solicitudes_compra (orden_trabajo_id);

create table if not exists solicitud_compra_items (
  id           uuid primary key default gen_random_uuid(),
  solicitud_id uuid not null references solicitudes_compra(id) on delete cascade,
  insumo_id    uuid references insumos(id),
  nombre       text not null,            -- copiado: el enólogo no lee insumos
  unidad       text not null default 'u',
  cantidad     numeric(14,3) not null check (cantidad > 0),
  nota         text
);
create index if not exists solicitud_compra_items_sol_idx on solicitud_compra_items (solicitud_id);

-- ---------------------------------------------------------------------------
-- Cotizaciones (presupuestos de proveedores) · solo internos
-- ---------------------------------------------------------------------------
create table if not exists cotizaciones_compra (
  id                 uuid primary key default gen_random_uuid(),
  solicitud_id       uuid not null references solicitudes_compra(id),
  proveedor_id       uuid not null references proveedores(id),
  fecha              date not null default current_date,
  numero_proveedor   text,
  validez            date,
  plazo_entrega_dias int check (plazo_entrega_dias >= 0),
  forma_pago         text,
  dias_pago          int check (dias_pago >= 0),
  condiciones        text,
  elegida            boolean not null default false,
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now(),
  unique (solicitud_id, proveedor_id)
);
create table if not exists cotizacion_compra_items (
  cotizacion_id   uuid not null references cotizaciones_compra(id) on delete cascade,
  item_id         uuid not null references solicitud_compra_items(id) on delete cascade,
  cantidad        numeric(14,3) not null check (cantidad > 0),
  precio_unitario numeric(14,4) not null check (precio_unitario >= 0),
  alicuota_iva    numeric(5,2) not null default 21 check (alicuota_iva in (0, 2.5, 5, 10.5, 21, 27)),
  primary key (cotizacion_id, item_id)
);

-- ---------------------------------------------------------------------------
-- Órdenes de compra, recepciones y facturas · solo internos (recepción: también bodega, por función)
-- ---------------------------------------------------------------------------
create sequence if not exists ordenes_compra_numero_seq;
create table if not exists ordenes_compra (
  id              uuid primary key default gen_random_uuid(),
  numero          int not null unique default nextval('ordenes_compra_numero_seq'),
  estado          text not null default 'borrador'
                  check (estado in ('borrador','emitida','enviada','parcial','recibida','cerrada','anulada')),
  proveedor_id    uuid not null references proveedores(id),
  solicitud_id    uuid references solicitudes_compra(id),
  cotizacion_id   uuid references cotizaciones_compra(id),
  fecha           date not null default current_date,
  fecha_entrega   date not null,
  deposito_id     uuid not null references depositos(id),
  lugar_entrega   text,
  forma_pago      text not null,
  dias_pago       int not null default 30 check (dias_pago >= 0),
  condiciones     text,
  notas           text,
  emitida_por     uuid references perfiles(id),
  emitida_en      timestamptz,
  email_envio     text,
  enviada_en      timestamptz,
  motivo_anulacion text,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  check (fecha_entrega >= fecha)
);
create index if not exists ordenes_compra_estado_idx on ordenes_compra (estado, fecha_entrega);
create index if not exists ordenes_compra_prov_idx on ordenes_compra (proveedor_id);

create table if not exists orden_compra_items (
  id                uuid primary key default gen_random_uuid(),
  orden_id          uuid not null references ordenes_compra(id) on delete cascade,
  solicitud_item_id uuid references solicitud_compra_items(id),
  insumo_id         uuid references insumos(id),
  descripcion       text not null,
  unidad            text not null default 'u',
  cantidad          numeric(14,3) not null check (cantidad > 0),
  precio_unitario   numeric(14,4) not null check (precio_unitario >= 0),
  alicuota_iva      numeric(5,2) not null default 21 check (alicuota_iva in (0, 2.5, 5, 10.5, 21, 27))
);
create index if not exists orden_compra_items_oc_idx on orden_compra_items (orden_id);

create sequence if not exists recepciones_compra_numero_seq;
create table if not exists recepciones_compra (
  id          uuid primary key default gen_random_uuid(),
  numero      int not null unique default nextval('recepciones_compra_numero_seq'),
  orden_id    uuid not null references ordenes_compra(id),
  fecha       date not null default current_date,
  deposito_id uuid not null references depositos(id),
  remito      text,
  notas       text,
  anulada     boolean not null default false,
  anulada_en  timestamptz,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists recepciones_compra_oc_idx on recepciones_compra (orden_id);
create table if not exists recepcion_compra_items (
  id            uuid primary key default gen_random_uuid(),
  recepcion_id  uuid not null references recepciones_compra(id) on delete cascade,
  orden_item_id uuid not null references orden_compra_items(id),
  cantidad      numeric(14,3) not null check (cantidad > 0)
);
create index if not exists recepcion_compra_items_oi_idx on recepcion_compra_items (orden_item_id);

alter table movimientos_deposito add column if not exists recepcion_compra_id uuid references recepciones_compra(id);
alter table cc_proveedores add column if not exists orden_compra_id uuid references ordenes_compra(id);
create index if not exists cc_proveedores_oc_idx on cc_proveedores (orden_compra_id) where orden_compra_id is not null;

create table if not exists facturas_compra (
  id                   uuid primary key default gen_random_uuid(),
  orden_id             uuid not null references ordenes_compra(id),
  cc_id                uuid not null unique references cc_proveedores(id) on delete cascade,
  numero               text not null,
  fecha                date not null,
  neto                 numeric(14,2) not null check (neto >= 0),
  iva                  numeric(14,2) not null default 0 check (iva >= 0),
  otros                numeric(14,2) not null default 0,   -- percepciones, impuestos internos
  total                numeric(14,2) not null check (total > 0),
  esperado_neto        numeric(14,2) not null,
  diferencia_pct       numeric(8,2),
  diferencia_aceptada  text,
  created_by           uuid default auth.uid(),
  created_at           timestamptz not null default now()
);
create index if not exists facturas_compra_oc_idx on facturas_compra (orden_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table config_compras enable row level security;
alter table solicitudes_compra enable row level security;
alter table solicitud_compra_items enable row level security;
alter table cotizaciones_compra enable row level security;
alter table cotizacion_compra_items enable row level security;
alter table ordenes_compra enable row level security;
alter table orden_compra_items enable row level security;
alter table recepciones_compra enable row level security;
alter table recepcion_compra_items enable row level security;
alter table facturas_compra enable row level security;

create policy config_compras_leer on config_compras for select to authenticated using (es_interno());
create policy config_compras_admin on config_compras for update to authenticated using (es_admin()) with check (es_admin());

-- Solicitudes: internos y enólogos ven todas; el operario las suyas. Se escriben solo con funciones.
create policy solicitudes_compra_leer on solicitudes_compra for select to authenticated
  using (es_interno() or es_enologo() or solicitado_por = (select auth.uid()));
create policy solicitud_compra_items_leer on solicitud_compra_items for select to authenticated
  using (exists (select 1 from solicitudes_compra s where s.id = solicitud_id
                 and (es_interno() or es_enologo() or s.solicitado_por = (select auth.uid()))));

create policy cotizaciones_compra_leer on cotizaciones_compra for select to authenticated using (es_interno());
create policy cotizacion_compra_items_leer on cotizacion_compra_items for select to authenticated using (es_interno());
create policy ordenes_compra_leer on ordenes_compra for select to authenticated using (es_interno());
create policy orden_compra_items_leer on orden_compra_items for select to authenticated using (es_interno());
create policy recepciones_compra_leer on recepciones_compra for select to authenticated using (es_interno());
create policy recepcion_compra_items_leer on recepcion_compra_items for select to authenticated using (es_interno());
create policy facturas_compra_leer on facturas_compra for select to authenticated using (es_interno());

grant select on config_compras, solicitudes_compra, solicitud_compra_items, cotizaciones_compra, cotizacion_compra_items,
  ordenes_compra, orden_compra_items, recepciones_compra, recepcion_compra_items, facturas_compra to authenticated;
grant update (tolerancia_factura_pct, tolerancia_recepcion_pct, monto_emision_sin_admin, dias_margen, deposito_recepcion_id,
  condiciones_generales, updated_at) on config_compras to authenticated;
revoke all on config_compras, solicitudes_compra, solicitud_compra_items, cotizaciones_compra, cotizacion_compra_items,
  ordenes_compra, orden_compra_items, recepciones_compra, recepcion_compra_items, facturas_compra from anon;
grant update (plazo_reposicion_dias, lote_compra, proveedor_habitual_id) on insumos to authenticated;

-- ---------------------------------------------------------------------------
-- Ayudantes
-- ---------------------------------------------------------------------------
-- Quién puede aprobar una solicitud: un admin siempre; un enólogo las de bodega. Nunca la propia (salvo admin).
create or replace function puede_aprobar_compra(p_sol uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from solicitudes_compra s
     where s.id = p_sol
       and (es_admin() or (es_enologo() and s.ambito = 'bodega' and s.solicitado_por is distinct from auth.uid()))
  );
$$;

-- Avisos de compras: admins (compras) y, para bodega, los enólogos.
create or replace function destinatarios_compras(p_ambito text, p_aprobadores boolean) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct id), '{}') from perfiles
   where activo and (rol = 'admin' or (p_aprobadores and p_ambito = 'bodega' and rol = 'enologo'));
$$;

-- ---------------------------------------------------------------------------
-- Solicitudes
-- ---------------------------------------------------------------------------
-- p: {ambito, fecha_necesidad, motivo, urgente, orden_trabajo_id, embotellado_id,
--     items: [{insumo_id | nombre, unidad, cantidad, nota}]}
create or replace function crear_solicitud_compra(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_amb text; v_fecha date; it jsonb; v_ins insumos%rowtype; n int := 0; v_txt text := '';
begin
  if not (es_interno() or opera_bodega()) then raise exception 'Sin permiso'; end if;
  v_amb := coalesce(nullif(p->>'ambito', ''), case when es_interno() and not opera_bodega() then 'red' else 'bodega' end);
  if v_amb not in ('bodega','red') then raise exception 'Ámbito inválido'; end if;
  if v_amb = 'red' and not es_interno() then raise exception 'Solo la administración pide insumos de la red.'; end if;
  v_fecha := nullif(p->>'fecha_necesidad', '')::date;
  if v_fecha is null then raise exception 'Indicá para cuándo se necesita.' using errcode = 'P0B48'; end if;
  if v_fecha < current_date then raise exception 'La fecha de necesidad no puede ser pasada.' using errcode = 'P0B48'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then
    raise exception 'Cargá al menos un insumo.' using errcode = 'P0B48';
  end if;
  if nullif(p->>'orden_trabajo_id', '') is not null
     and not exists (select 1 from ordenes_trabajo where id = (p->>'orden_trabajo_id')::uuid and estado in ('pendiente','en_curso')) then
    raise exception 'La orden de trabajo no existe o ya está cerrada.';
  end if;
  if nullif(p->>'embotellado_id', '') is not null
     and not exists (select 1 from embotellados where id = (p->>'embotellado_id')::uuid and estado = 'planificado') then
    raise exception 'El embotellado no existe o ya no está planificado.';
  end if;

  insert into solicitudes_compra (ambito, urgente, fecha_necesidad, motivo, orden_trabajo_id, embotellado_id, solicitado_por)
  values (v_amb, coalesce((p->>'urgente')::boolean, false), v_fecha, nullif(btrim(p->>'motivo'), ''),
          nullif(p->>'orden_trabajo_id', '')::uuid, nullif(p->>'embotellado_id', '')::uuid, auth.uid())
  returning id into v_id;

  for it in select * from jsonb_array_elements(p->'items') loop
    if coalesce((it->>'cantidad')::numeric, 0) <= 0 then continue; end if;
    if nullif(it->>'insumo_id', '') is not null then
      select * into v_ins from insumos where id = (it->>'insumo_id')::uuid and activo;
      if not found then raise exception 'Insumo inexistente o inactivo.'; end if;
      insert into solicitud_compra_items (solicitud_id, insumo_id, nombre, unidad, cantidad, nota)
      values (v_id, v_ins.id, v_ins.nombre, v_ins.unidad, (it->>'cantidad')::numeric, nullif(btrim(it->>'nota'), ''));
      v_txt := v_txt || '<li>' || html_esc(v_ins.nombre) || ': ' || trim_scale((it->>'cantidad')::numeric) || ' ' || v_ins.unidad || '</li>';
    else
      if nullif(btrim(it->>'nombre'), '') is null then raise exception 'Cada renglón necesita un insumo o una descripción.'; end if;
      insert into solicitud_compra_items (solicitud_id, nombre, unidad, cantidad, nota)
      values (v_id, left(btrim(it->>'nombre'), 200), coalesce(nullif(btrim(it->>'unidad'), ''), 'u'), (it->>'cantidad')::numeric,
              nullif(btrim(it->>'nota'), ''));
      v_txt := v_txt || '<li>' || html_esc(btrim(it->>'nombre')) || ': ' || trim_scale((it->>'cantidad')::numeric) || '</li>';
    end if;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Cargá al menos un insumo con cantidad.' using errcode = 'P0B48'; end if;

  perform encolar_aviso('solicitud_compra', v_id, destinatarios_compras(v_amb, true),
    'Solicitud de compra Nº ' || (select numero from solicitudes_compra where id = v_id) || ' para aprobar',
    'Nueva solicitud de compra para aprobar',
    '<p>' || html_esc(coalesce(nombre_perfil(auth.uid()), 'Alguien')) || ' pidió insumos para el '
      || to_char(v_fecha, 'DD/MM/YYYY') || case when coalesce((p->>'urgente')::boolean, false) then ' (<b>urgente</b>)' else '' end
      || ':</p><ul>' || v_txt || '</ul>'
      || coalesce('<p>Motivo: ' || html_esc(nullif(btrim(p->>'motivo'), '')) || '</p>', ''),
    '/compras/solicitudes?ver=' || v_id, 'Revisar la solicitud');
  return v_id;
end $$;

create or replace function resolver_solicitud_compra(p_id uuid, p_aprueba boolean, p_respuesta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes_compra%rowtype;
begin
  select * into s from solicitudes_compra where id = p_id for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if not puede_aprobar_compra(p_id) then
    raise exception 'Solo un admin, o un enólogo distinto de quien la pidió (si es de bodega), aprueba esta solicitud.';
  end if;
  if s.estado <> 'pendiente' then raise exception 'La solicitud ya fue resuelta.'; end if;
  if not p_aprueba and nullif(btrim(p_respuesta), '') is null then
    raise exception 'Indicá el motivo del rechazo.' using errcode = 'P0B48';
  end if;
  update solicitudes_compra set estado = case when p_aprueba then 'aprobada' else 'rechazada' end,
         resuelto_por = auth.uid(), resuelto_en = now(), respuesta = nullif(btrim(p_respuesta), '')
   where id = p_id;
  if s.solicitado_por is not null then
    perform encolar_aviso('solicitud_compra_resuelta', p_id, array[s.solicitado_por],
      'Solicitud de compra Nº ' || s.numero || case when p_aprueba then ' aprobada' else ' rechazada' end,
      'Tu solicitud de compra Nº ' || s.numero || case when p_aprueba then ' fue aprobada' else ' fue rechazada' end,
      case when p_aprueba then '<p>Pasó a compras para pedir presupuestos.</p>'
           else '<p>Motivo: ' || html_esc(btrim(p_respuesta)) || '</p>' end
        || coalesce(case when p_aprueba and nullif(btrim(p_respuesta), '') is not null then '<p>Nota: ' || html_esc(btrim(p_respuesta)) || '</p>' end, ''),
      '/compras/solicitudes?ver=' || p_id, 'Ver la solicitud');
  end if;
  if p_aprueba then
    perform encolar_aviso('solicitud_compra_aprobada', p_id, destinatarios_compras(s.ambito, false),
      'Solicitud de compra Nº ' || s.numero || ' aprobada: pedir presupuestos',
      'Solicitud Nº ' || s.numero || ' lista para cotizar',
      '<p>Se necesita para el ' || to_char(s.fecha_necesidad, 'DD/MM/YYYY') || '.</p>',
      '/compras/solicitudes?ver=' || p_id, 'Cotizar');
  end if;
end $$;

create or replace function cancelar_solicitud_compra(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare s solicitudes_compra%rowtype;
begin
  select * into s from solicitudes_compra where id = p_id for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if s.estado in ('ordenada','cancelada','rechazada') then raise exception 'La solicitud ya no se puede cancelar.'; end if;
  if not (es_interno() or (s.solicitado_por = auth.uid() and s.estado = 'pendiente') or (es_enologo() and s.ambito = 'bodega')) then
    raise exception 'Sin permiso';
  end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Indicá el motivo.' using errcode = 'P0B48'; end if;
  update solicitudes_compra set estado = 'cancelada', respuesta = btrim(p_motivo), resuelto_por = auth.uid(), resuelto_en = now()
   where id = p_id;
end $$;

-- ---------------------------------------------------------------------------
-- Cotizaciones
-- ---------------------------------------------------------------------------
-- p: {id?, solicitud_id, proveedor_id, fecha, numero_proveedor, validez, plazo_entrega_dias, forma_pago, dias_pago,
--     condiciones, items: [{item_id, cantidad, precio_unitario, alicuota_iva}]}
create or replace function guardar_cotizacion_compra(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; s solicitudes_compra%rowtype; it jsonb; n int := 0;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into s from solicitudes_compra where id = (p->>'solicitud_id')::uuid for update;
  if not found then raise exception 'Solicitud inexistente'; end if;
  if s.estado not in ('aprobada','en_compras') then raise exception 'Solo se cotiza una solicitud aprobada y sin orden de compra.'; end if;
  if not exists (select 1 from proveedores where id = (p->>'proveedor_id')::uuid) then raise exception 'Elegí el proveedor.'; end if;
  if v_id is null then
    insert into cotizaciones_compra (solicitud_id, proveedor_id, fecha, numero_proveedor, validez, plazo_entrega_dias, forma_pago, dias_pago, condiciones)
    values (s.id, (p->>'proveedor_id')::uuid, coalesce(nullif(p->>'fecha', '')::date, current_date), nullif(btrim(p->>'numero_proveedor'), ''),
            nullif(p->>'validez', '')::date, nullif(p->>'plazo_entrega_dias', '')::int, nullif(btrim(p->>'forma_pago'), ''),
            nullif(p->>'dias_pago', '')::int, nullif(btrim(p->>'condiciones'), ''))
    returning id into v_id;
  else
    update cotizaciones_compra set proveedor_id = (p->>'proveedor_id')::uuid, fecha = coalesce(nullif(p->>'fecha', '')::date, fecha),
           numero_proveedor = nullif(btrim(p->>'numero_proveedor'), ''), validez = nullif(p->>'validez', '')::date,
           plazo_entrega_dias = nullif(p->>'plazo_entrega_dias', '')::int, forma_pago = nullif(btrim(p->>'forma_pago'), ''),
           dias_pago = nullif(p->>'dias_pago', '')::int, condiciones = nullif(btrim(p->>'condiciones'), '')
     where id = v_id and solicitud_id = s.id;
    if not found then raise exception 'Cotización inexistente'; end if;
    delete from cotizacion_compra_items where cotizacion_id = v_id;
  end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    if nullif(it->>'precio_unitario', '') is null then continue; end if;
    if not exists (select 1 from solicitud_compra_items where id = (it->>'item_id')::uuid and solicitud_id = s.id) then
      raise exception 'Renglón de otra solicitud.';
    end if;
    insert into cotizacion_compra_items (cotizacion_id, item_id, cantidad, precio_unitario, alicuota_iva)
    select v_id, i.id, coalesce(nullif(it->>'cantidad', '')::numeric, i.cantidad), (it->>'precio_unitario')::numeric,
           coalesce(nullif(it->>'alicuota_iva', '')::numeric, 21)
      from solicitud_compra_items i where i.id = (it->>'item_id')::uuid;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Cargá el precio de al menos un renglón.' using errcode = 'P0B48'; end if;
  update solicitudes_compra set estado = 'en_compras' where id = s.id and estado = 'aprobada';
  return v_id;
end $$;

create or replace function borrar_cotizacion_compra(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if exists (select 1 from ordenes_compra where cotizacion_id = p_id and estado <> 'anulada') then
    raise exception 'La cotización ya tiene una orden de compra.';
  end if;
  delete from cotizaciones_compra where id = p_id;
end $$;

-- ---------------------------------------------------------------------------
-- Órdenes de compra
-- ---------------------------------------------------------------------------
-- p: {id?, proveedor_id, solicitud_id?, cotizacion_id?, fecha, fecha_entrega, deposito_id, lugar_entrega, forma_pago,
--     dias_pago, condiciones, notas, items: [{solicitud_item_id?, insumo_id?, descripcion, unidad, cantidad, precio_unitario, alicuota_iva}]}
-- Con cotizacion_id y sin items, copia la cotización (proveedor, renglones, precios, plazo y forma de pago).
create or replace function guardar_orden_compra(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; c cotizaciones_compra%rowtype; v_prov uuid; v_sol uuid; it jsonb; n int := 0;
        v_fecha date := coalesce(nullif(p->>'fecha', '')::date, current_date); v_ent date; v_dep uuid; v_fp text; v_dias int;
        v_ins insumos%rowtype;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if nullif(p->>'cotizacion_id', '') is not null then
    select * into c from cotizaciones_compra where id = (p->>'cotizacion_id')::uuid;
    if not found then raise exception 'Cotización inexistente'; end if;
    if exists (select 1 from ordenes_compra where cotizacion_id = c.id and estado <> 'anulada' and id is distinct from v_id) then
      raise exception 'Esa cotización ya tiene una orden de compra.';
    end if;
  end if;
  v_prov := coalesce(nullif(p->>'proveedor_id', '')::uuid, c.proveedor_id);
  v_sol := coalesce(nullif(p->>'solicitud_id', '')::uuid, c.solicitud_id);
  if v_prov is null then raise exception 'Elegí el proveedor.' using errcode = 'P0B48'; end if;
  v_ent := coalesce(nullif(p->>'fecha_entrega', '')::date, v_fecha + coalesce(c.plazo_entrega_dias, 7));
  v_dep := coalesce(nullif(p->>'deposito_id', '')::uuid, (select deposito_recepcion_id from config_compras where id = 1));
  if v_dep is null then raise exception 'Elegí el depósito de entrega.' using errcode = 'P0B48'; end if;
  v_fp := coalesce(nullif(btrim(p->>'forma_pago'), ''), c.forma_pago);
  if v_fp is null then raise exception 'Indicá la forma de pago.' using errcode = 'P0B48'; end if;
  v_dias := coalesce(nullif(p->>'dias_pago', '')::int, c.dias_pago, (select dias_pago from proveedores where id = v_prov), 30);

  if v_id is null then
    insert into ordenes_compra (proveedor_id, solicitud_id, cotizacion_id, fecha, fecha_entrega, deposito_id, lugar_entrega,
                                forma_pago, dias_pago, condiciones, notas)
    values (v_prov, v_sol, c.id, v_fecha, v_ent, v_dep, nullif(btrim(p->>'lugar_entrega'), ''), v_fp, v_dias,
            coalesce(nullif(btrim(p->>'condiciones'), ''), c.condiciones), nullif(btrim(p->>'notas'), ''))
    returning id into v_id;
  else
    update ordenes_compra set proveedor_id = v_prov, fecha = v_fecha, fecha_entrega = v_ent, deposito_id = v_dep,
           lugar_entrega = nullif(btrim(p->>'lugar_entrega'), ''), forma_pago = v_fp, dias_pago = v_dias,
           condiciones = nullif(btrim(p->>'condiciones'), ''), notas = nullif(btrim(p->>'notas'), '')
     where id = v_id and estado = 'borrador';
    if not found then raise exception 'Solo se edita una orden en borrador.'; end if;
    delete from orden_compra_items where orden_id = v_id;
  end if;

  if jsonb_typeof(p->'items') = 'array' and jsonb_array_length(p->'items') > 0 then
    for it in select * from jsonb_array_elements(p->'items') loop
      if coalesce((it->>'cantidad')::numeric, 0) <= 0 then continue; end if;
      v_ins := null;
      if nullif(it->>'insumo_id', '') is not null then
        select * into v_ins from insumos where id = (it->>'insumo_id')::uuid;
        if not found then raise exception 'Insumo inexistente'; end if;
      end if;
      if v_ins.id is null and nullif(btrim(it->>'descripcion'), '') is null then raise exception 'Cada renglón necesita una descripción.'; end if;
      insert into orden_compra_items (orden_id, solicitud_item_id, insumo_id, descripcion, unidad, cantidad, precio_unitario, alicuota_iva)
      values (v_id, nullif(it->>'solicitud_item_id', '')::uuid, v_ins.id,
              coalesce(nullif(btrim(it->>'descripcion'), ''), v_ins.nombre), coalesce(v_ins.unidad, nullif(btrim(it->>'unidad'), ''), 'u'),
              (it->>'cantidad')::numeric, coalesce(nullif(it->>'precio_unitario', '')::numeric, 0),
              coalesce(nullif(it->>'alicuota_iva', '')::numeric, 21));
      n := n + 1;
    end loop;
  elsif c.id is not null then
    insert into orden_compra_items (orden_id, solicitud_item_id, insumo_id, descripcion, unidad, cantidad, precio_unitario, alicuota_iva)
    select v_id, si.id, si.insumo_id, si.nombre, si.unidad, ci.cantidad, ci.precio_unitario, ci.alicuota_iva
      from cotizacion_compra_items ci join solicitud_compra_items si on si.id = ci.item_id
     where ci.cotizacion_id = c.id;
    get diagnostics n = row_count;
  end if;
  if n = 0 then raise exception 'La orden necesita al menos un renglón.' using errcode = 'P0B48'; end if;

  if c.id is not null then
    update cotizaciones_compra set elegida = (id = c.id) where solicitud_id = c.solicitud_id;
  end if;
  if v_sol is not null then
    update solicitudes_compra set estado = 'ordenada' where id = v_sol and estado in ('aprobada','en_compras');
  end if;
  return v_id;
end $$;

-- Emitir: deja la OC firme. Un admin siempre; otro interno hasta config_compras.monto_emision_sin_admin.
create or replace function emitir_orden_compra(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o ordenes_compra%rowtype; v_total numeric; v_lim numeric;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_compra where id = p_id for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if o.estado <> 'borrador' then raise exception 'La orden ya fue emitida.'; end if;
  select sum(round(cantidad * precio_unitario * (1 + alicuota_iva / 100), 2)) into v_total from orden_compra_items where orden_id = p_id;
  if coalesce(v_total, 0) <= 0 then raise exception 'La orden no tiene importe: cargá los precios.' using errcode = 'P0B48'; end if;
  select monto_emision_sin_admin into v_lim from config_compras where id = 1;
  if not es_admin() and v_total > coalesce(v_lim, 0) then
    raise exception 'Una orden de % la emite un administrador.', fmt_ars(v_total) using errcode = 'P0B48';
  end if;
  update ordenes_compra set estado = 'emitida', emitida_por = auth.uid(), emitida_en = now() where id = p_id;
end $$;

-- HTML de la OC para el proveedor (todo texto de usuario pasa por html_esc).
create or replace function orden_compra_html(p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare o record; v_items text; v_neto numeric; v_iva numeric; v_cond text; td text := 'style="border-bottom:1px solid #eee;padding:6px"';
begin
  select oc.*, pr.razon_social, pr.cuit, d.nombre as deposito, d.direccion as deposito_dir
    into o from ordenes_compra oc join proveedores pr on pr.id = oc.proveedor_id join depositos d on d.id = oc.deposito_id
   where oc.id = p_id;
  select string_agg('<tr><td ' || td || '>' || html_esc(descripcion) || '</td><td ' || td || ' align="right">' || trim_scale(cantidad) || ' ' || html_esc(unidad)
           || '</td><td ' || td || ' align="right">' || fmt_ars(precio_unitario) || '</td><td ' || td || ' align="right">' || trim_scale(alicuota_iva) || ' %</td><td '
           || td || ' align="right">' || fmt_ars(round(cantidad * precio_unitario, 2)) || '</td></tr>', '' order by descripcion),
         sum(round(cantidad * precio_unitario, 2)), sum(round(cantidad * precio_unitario * alicuota_iva / 100, 2))
    into v_items, v_neto, v_iva from orden_compra_items where orden_id = p_id;
  select condiciones_generales into v_cond from config_compras where id = 1;
  return '<!doctype html><html><body style="margin:0;background:#F7F2EA;font-family:Helvetica,Arial,sans-serif;color:#24121A">'
    || '<table role="presentation" width="100%" style="padding:24px 0"><tr><td align="center">'
    || '<table role="presentation" width="640" style="max-width:640px;width:100%;background:#fff;border-radius:10px;overflow:hidden">'
    || '<tr><td style="background:#24121A;padding:18px 24px;color:#fff;font-size:15px;font-weight:bold">DESCOMUNAL WINES <span style="font-weight:normal;color:#D9B86A">· Orden de compra</span></td></tr>'
    || '<tr><td style="padding:24px;font-size:14px;line-height:1.5">'
    || '<h1 style="margin:0 0 4px;font-size:22px">Orden de compra OC-' || lpad(o.numero::text, 5, '0') || '</h1>'
    || '<p style="margin:0 0 16px;color:#6b5a60">Fecha ' || to_char(o.fecha, 'DD/MM/YYYY') || '</p>'
    || '<p><b>Proveedor:</b> ' || html_esc(o.razon_social) || coalesce(' · CUIT ' || html_esc(o.cuit), '') || '</p>'
    || '<table cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px;margin:12px 0">'
    || '<tr style="background:#F7F2EA"><th align="left" style="padding:6px">Producto</th><th align="right" style="padding:6px">Cantidad</th><th align="right" style="padding:6px">Precio unit.</th><th align="right" style="padding:6px">IVA</th><th align="right" style="padding:6px">Subtotal</th></tr>'
    || coalesce(v_items, '')
    || '<tr><td colspan="4" align="right" style="padding:6px">Neto</td><td align="right" style="padding:6px">' || fmt_ars(v_neto) || '</td></tr>'
    || '<tr><td colspan="4" align="right" style="padding:6px">IVA</td><td align="right" style="padding:6px">' || fmt_ars(v_iva) || '</td></tr>'
    || '<tr><td colspan="4" align="right" style="padding:6px"><b>Total</b></td><td align="right" style="padding:6px"><b>' || fmt_ars(v_neto + v_iva) || '</b></td></tr></table>'
    || '<p><b>Entrega:</b> a más tardar el ' || to_char(o.fecha_entrega, 'DD/MM/YYYY') || ' en ' || html_esc(coalesce(o.lugar_entrega, o.deposito || coalesce(' (' || o.deposito_dir || ')', ''))) || '</p>'
    || '<p><b>Forma de pago:</b> ' || html_esc(o.forma_pago) || ' · ' || o.dias_pago || ' días desde la factura</p>'
    || coalesce('<p><b>Condiciones:</b> ' || html_esc(o.condiciones) || '</p>', '')
    || coalesce('<p style="color:#6b5a60;font-size:12px">' || html_esc(v_cond) || '</p>', '')
    || '<p style="margin-top:20px">Por favor confirmen la recepción de esta orden respondiendo este correo.</p>'
    || '</td></tr></table></td></tr></table></body></html>';
end $$;

-- Encola el email de la OC al proveedor (cola de avisos de 0015, la manda enviar_avisos()).
create or replace function enviar_orden_compra(p_id uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare o ordenes_compra%rowtype; v_email text := lower(btrim(p_email)); v_activo boolean;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_compra where id = p_id for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if o.estado not in ('emitida','enviada','parcial') then raise exception 'Se envía una orden emitida (y no recibida ni anulada).'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email inválido.' using errcode = 'P0B48'; end if;
  select activo into v_activo from config_avisos where id = 1;
  if not coalesce(v_activo, false) then raise exception 'Los avisos por email están desactivados (Avisos por email).' using errcode = 'P0B48'; end if;
  insert into avisos (tipo, referencia_id, perfil_id, email, asunto, html)
  values ('orden_compra', p_id, null, v_email,
          'Orden de compra OC-' || lpad(o.numero::text, 5, '0') || ' · Descomunal Wines', orden_compra_html(p_id));
  update ordenes_compra set estado = case when estado = 'emitida' then 'enviada' else estado end,
         email_envio = v_email, enviada_en = now() where id = p_id;
end $$;

create or replace function anular_orden_compra(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare o ordenes_compra%rowtype;
begin
  select * into o from ordenes_compra where id = p_id for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if not (es_admin() or (es_interno() and o.estado = 'borrador')) then raise exception 'Una orden emitida la anula un administrador.'; end if;
  if o.estado in ('anulada','cerrada') then raise exception 'La orden ya está cerrada o anulada.'; end if;
  if exists (select 1 from recepciones_compra where orden_id = p_id and not anulada) then
    raise exception 'La orden tiene recepciones: anulalas primero.';
  end if;
  if exists (select 1 from facturas_compra where orden_id = p_id) then raise exception 'La orden tiene facturas.'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Indicá el motivo.' using errcode = 'P0B48'; end if;
  update ordenes_compra set estado = 'anulada', motivo_anulacion = btrim(p_motivo) where id = p_id;
  update cotizaciones_compra set elegida = false where id = o.cotizacion_id;
  update solicitudes_compra set estado = 'en_compras' where id = o.solicitud_id and estado = 'ordenada';
end $$;

-- Cerrar a mano una OC recibida en parte (el resto no va a llegar).
create or replace function cerrar_orden_compra(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Indicá por qué se cierra.' using errcode = 'P0B48'; end if;
  update ordenes_compra set estado = 'cerrada', notas = concat_ws(E'\n', notas, 'Cerrada: ' || btrim(p_motivo))
   where id = p_id and estado in ('emitida','enviada','parcial','recibida');
  if not found then raise exception 'Solo se cierra una orden emitida.'; end if;
end $$;

-- Recalcula el estado de recepción de una OC.
create or replace function _estado_recepcion_oc(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_pend numeric; v_rec numeric;
begin
  select coalesce(sum(greatest(i.cantidad - coalesce(r.rec, 0), 0)), 0), coalesce(sum(r.rec), 0) into v_pend, v_rec
    from orden_compra_items i
    left join (select ri.orden_item_id, sum(ri.cantidad) rec from recepcion_compra_items ri
               join recepciones_compra rc on rc.id = ri.recepcion_id and not rc.anulada group by 1) r on r.orden_item_id = i.id
   where i.orden_id = p_id;
  update ordenes_compra set estado = case when v_rec = 0 then case when enviada_en is not null then 'enviada' else 'emitida' end
                                          when v_pend = 0 then 'recibida' else 'parcial' end
   where id = p_id and estado in ('emitida','enviada','parcial','recibida');
end $$;

-- Recepción contra la OC. La hacen compras o la bodega (enólogo/operario), sin ver precios.
-- p: {fecha, deposito_id?, remito, notas, items: [{orden_item_id, cantidad}]}
create or replace function recibir_orden_compra(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare o ordenes_compra%rowtype; v_rec uuid; it jsonb; oi orden_compra_items%rowtype; v_ya numeric; v_tol numeric; n int := 0;
        v_dep uuid; v_fecha date := coalesce(nullif(p->>'fecha', '')::date, current_date); v_mov uuid;
begin
  if not (es_interno() or opera_bodega()) then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_compra where id = p_id for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if o.estado not in ('emitida','enviada','parcial') then raise exception 'Solo se recibe una orden emitida y pendiente.'; end if;
  v_dep := coalesce(nullif(p->>'deposito_id', '')::uuid, o.deposito_id);
  if v_fecha > current_date then raise exception 'La fecha de recepción no puede ser futura.'; end if;
  select tolerancia_recepcion_pct into v_tol from config_compras where id = 1;
  insert into recepciones_compra (orden_id, fecha, deposito_id, remito, notas)
  values (p_id, v_fecha, v_dep, nullif(btrim(p->>'remito'), ''), nullif(btrim(p->>'notas'), ''))
  returning id into v_rec;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    if coalesce(nullif(it->>'cantidad', '')::numeric, 0) <= 0 then continue; end if;
    select * into oi from orden_compra_items where id = (it->>'orden_item_id')::uuid and orden_id = p_id;
    if not found then raise exception 'Renglón de otra orden.'; end if;
    select coalesce(sum(ri.cantidad), 0) into v_ya from recepcion_compra_items ri
      join recepciones_compra rc on rc.id = ri.recepcion_id and not rc.anulada where ri.orden_item_id = oi.id;
    if v_ya + (it->>'cantidad')::numeric > oi.cantidad * (1 + coalesce(v_tol, 0) / 100) then
      raise exception 'De % se pidieron % y ya se recibieron %: no se puede recibir % más.',
        oi.descripcion, trim_scale(oi.cantidad), trim_scale(v_ya), trim_scale((it->>'cantidad')::numeric) using errcode = 'P0B48';
    end if;
    insert into recepcion_compra_items (recepcion_id, orden_item_id, cantidad) values (v_rec, oi.id, (it->>'cantidad')::numeric);
    if oi.insumo_id is not null then
      insert into movimientos_deposito (deposito_id, fecha, insumo_id, cantidad, tipo, proveedor_id, comprobante, nota, created_by, recepcion_compra_id)
      values (v_dep, v_fecha, oi.insumo_id, (it->>'cantidad')::numeric, 'ingreso', o.proveedor_id,
              coalesce(nullif(btrim(p->>'remito'), ''), 'OC-' || lpad(o.numero::text, 5, '0')),
              'Recepción OC-' || lpad(o.numero::text, 5, '0'), auth.uid(), v_rec);
    end if;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Cargá la cantidad recibida de al menos un renglón.' using errcode = 'P0B48'; end if;
  perform _estado_recepcion_oc(p_id);
  return v_rec;
end $$;

create or replace function anular_recepcion_compra(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r recepciones_compra%rowtype; m record;
begin
  if not es_admin() then raise exception 'Solo un administrador anula una recepción.'; end if;
  select * into r from recepciones_compra where id = p_id for update;
  if not found or r.anulada then raise exception 'Recepción inexistente o ya anulada.'; end if;
  if exists (select 1 from facturas_compra where orden_id = r.orden_id) then
    raise exception 'La orden ya tiene facturas: anulá la factura primero.';
  end if;
  for m in select * from movimientos_deposito where recepcion_compra_id = p_id and tipo = 'ingreso' loop
    insert into movimientos_deposito (deposito_id, fecha, insumo_id, cantidad, tipo, proveedor_id, comprobante, nota, created_by, recepcion_compra_id)
    values (m.deposito_id, current_date, m.insumo_id, -m.cantidad, 'anulacion', m.proveedor_id, m.comprobante,
            'Anulación de la recepción Nº ' || r.numero, auth.uid(), p_id);
  end loop;
  perform verificar_stock_deposito(r.deposito_id);
  update recepciones_compra set anulada = true, anulada_en = now() where id = p_id;
  perform _estado_recepcion_oc(r.orden_id);
end $$;

-- Factura contra la OC. Control de tres vías: lo facturado (neto) contra lo recibido × precio de la OC,
-- menos lo ya facturado. Fuera de la tolerancia exige aceptar la diferencia con un motivo.
-- p: {numero, fecha, vencimiento?, neto, iva, otros, aceptar_diferencia?}
create or replace function facturar_orden_compra(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare o ordenes_compra%rowtype; v_rec numeric; v_fac numeric; v_esp numeric; v_neto numeric; v_iva numeric; v_otros numeric;
        v_total numeric; v_dif numeric; v_tol numeric; v_cc uuid; v_id uuid; v_fecha date; v_venc date;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into o from ordenes_compra where id = p_id for update;
  if not found then raise exception 'Orden inexistente'; end if;
  if o.estado not in ('parcial','recibida','cerrada','enviada','emitida') then raise exception 'La orden no se puede facturar.'; end if;
  v_neto := coalesce(nullif(p->>'neto', '')::numeric, 0);
  v_iva := coalesce(nullif(p->>'iva', '')::numeric, 0);
  v_otros := coalesce(nullif(p->>'otros', '')::numeric, 0);
  v_total := v_neto + v_iva + v_otros;
  if v_neto <= 0 or v_total <= 0 then raise exception 'Cargá el neto de la factura.' using errcode = 'P0B48'; end if;
  v_fecha := coalesce(nullif(p->>'fecha', '')::date, current_date);
  v_venc := coalesce(nullif(p->>'vencimiento', '')::date, v_fecha + o.dias_pago);

  select coalesce(sum(round(ri.cantidad * i.precio_unitario, 2)), 0) into v_rec
    from recepcion_compra_items ri join recepciones_compra rc on rc.id = ri.recepcion_id and not rc.anulada
    join orden_compra_items i on i.id = ri.orden_item_id where i.orden_id = p_id;
  select coalesce(sum(neto), 0) into v_fac from facturas_compra where orden_id = p_id;
  v_esp := v_rec - v_fac;
  if v_esp <= 0 and v_rec = 0 then raise exception 'Todavía no se recibió nada de esta orden: registrá la recepción antes de la factura.' using errcode = 'P0B48'; end if;
  v_dif := case when v_esp > 0 then round((v_neto - v_esp) * 100 / v_esp, 2) end;
  select tolerancia_factura_pct into v_tol from config_compras where id = 1;
  if (v_dif is null or abs(v_dif) > v_tol) and nullif(btrim(p->>'aceptar_diferencia'), '') is null then
    raise exception 'El neto facturado (%) no coincide con lo recibido sin facturar (%): diferencia de % %%. Para registrarla igual, indicá el motivo.',
      fmt_ars(v_neto), fmt_ars(greatest(v_esp, 0)), coalesce(trim_scale(v_dif)::text, '—') using errcode = 'P0B49';
  end if;

  v_cc := registrar_comprobante_proveedor(o.proveedor_id, 'factura', v_fecha, p->>'numero', v_total, v_venc,
                                          'OC-' || lpad(o.numero::text, 5, '0'));
  update cc_proveedores set orden_compra_id = p_id where id = v_cc;
  insert into facturas_compra (orden_id, cc_id, numero, fecha, neto, iva, otros, total, esperado_neto, diferencia_pct, diferencia_aceptada)
  values (p_id, v_cc, btrim(p->>'numero'), v_fecha, v_neto, v_iva, v_otros, v_total, greatest(v_esp, 0), v_dif,
          nullif(btrim(p->>'aceptar_diferencia'), ''))
  returning id into v_id;
  if o.estado = 'recibida' and v_fac + v_neto >= v_rec * (1 - v_tol / 100) then
    update ordenes_compra set estado = 'cerrada' where id = p_id;
  end if;
  return v_id;
end $$;

-- Anular la factura de una OC (solo admin y sin pagos aplicados).
create or replace function anular_factura_compra(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare f facturas_compra%rowtype;
begin
  if not es_admin() then raise exception 'Solo un administrador anula una factura.'; end if;
  select * into f from facturas_compra where id = p_id;
  if not found then raise exception 'Factura inexistente'; end if;
  if exists (select 1 from aplicaciones_pago where factura_id = f.cc_id) then
    raise exception 'La factura tiene pagos aplicados.';
  end if;
  delete from cc_proveedores where id = f.cc_id;   -- borra facturas_compra en cascada
  update ordenes_compra set estado = 'recibida' where id = f.orden_id and estado = 'cerrada';
  perform _estado_recepcion_oc(f.orden_id);
end $$;

-- Órdenes por recibir, sin precios: para la bodega (enólogo y operario no leen ordenes_compra).
create or replace function ordenes_compra_a_recibir() returns table (
  orden_id uuid, numero int, proveedor text, fecha_entrega date, deposito text, estado text,
  orden_item_id uuid, descripcion text, unidad text, pedido numeric, recibido numeric)
language sql stable security definer set search_path = public as $$
  select o.id, o.numero, pr.razon_social, o.fecha_entrega, d.nombre, o.estado,
         i.id, i.descripcion, i.unidad, i.cantidad,
         coalesce((select sum(ri.cantidad) from recepcion_compra_items ri join recepciones_compra rc on rc.id = ri.recepcion_id and not rc.anulada
                    where ri.orden_item_id = i.id), 0)
    from ordenes_compra o join proveedores pr on pr.id = o.proveedor_id join depositos d on d.id = o.deposito_id
    join orden_compra_items i on i.orden_id = o.id
   where o.estado in ('emitida','enviada','parcial') and (es_interno() or opera_bodega())
   order by o.fecha_entrega, o.numero, i.descripcion;
$$;

-- ---------------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------------
create or replace view v_solicitudes_compra with (security_invoker = on) as
select s.*, nombre_perfil(s.solicitado_por) as solicitado_por_nombre, nombre_perfil(s.resuelto_por) as resuelto_por_nombre,
       (select count(*) from solicitud_compra_items i where i.solicitud_id = s.id) as renglones,
       (select string_agg(i.nombre || ' ' || trim_scale(i.cantidad) || ' ' || i.unidad, ' · ' order by i.nombre)
          from solicitud_compra_items i where i.solicitud_id = s.id) as detalle,
       ot.numero as orden_trabajo_numero, e.codigo as embotellado_codigo,
       (s.estado in ('pendiente','aprobada','en_compras') and s.fecha_necesidad < current_date) as atrasada
  from solicitudes_compra s
  left join ordenes_trabajo ot on ot.id = s.orden_trabajo_id
  left join embotellados e on e.id = s.embotellado_id;

create or replace view v_orden_compra_items with (security_invoker = on) as
select i.*, round(i.cantidad * i.precio_unitario, 2) as neto,
       round(i.cantidad * i.precio_unitario * i.alicuota_iva / 100, 2) as iva,
       coalesce(r.recibido, 0) as recibido, greatest(i.cantidad - coalesce(r.recibido, 0), 0) as pendiente
  from orden_compra_items i
  left join (select ri.orden_item_id, sum(ri.cantidad) as recibido from recepcion_compra_items ri
             join recepciones_compra rc on rc.id = ri.recepcion_id and not rc.anulada group by 1) r on r.orden_item_id = i.id;

create or replace view v_ordenes_compra with (security_invoker = on) as
select o.*, 'OC-' || lpad(o.numero::text, 5, '0') as codigo, pr.razon_social as proveedor, pr.email as proveedor_email,
       d.nombre as deposito, s.numero as solicitud_numero,
       t.neto, t.iva, t.neto + t.iva as total, t.renglones,
       t.recibido_neto, case when t.neto > 0 then round(t.recibido_neto * 100 / t.neto) end as recibido_pct,
       coalesce(f.facturado, 0) as facturado, coalesce(f.facturado_neto, 0) as facturado_neto, coalesce(f.facturas, 0) as facturas,
       greatest(t.recibido_neto - coalesce(f.facturado_neto, 0), 0) as a_facturar_neto,
       (o.estado in ('emitida','enviada','parcial') and o.fecha_entrega < current_date) as atrasada,
       nombre_perfil(o.emitida_por) as emitida_por_nombre
  from ordenes_compra o
  join proveedores pr on pr.id = o.proveedor_id
  join depositos d on d.id = o.deposito_id
  left join solicitudes_compra s on s.id = o.solicitud_id
  cross join lateral (select coalesce(sum(neto), 0) neto, coalesce(sum(iva), 0) iva, count(*) renglones,
                             coalesce(sum(round(recibido * precio_unitario, 2)), 0) recibido_neto
                        from v_orden_compra_items vi where vi.orden_id = o.id) t
  left join (select orden_id, sum(total) facturado, sum(neto) facturado_neto, count(*) facturas from facturas_compra group by 1) f on f.orden_id = o.id;

create or replace view v_cotizaciones_compra with (security_invoker = on) as
select c.*, pr.razon_social as proveedor,
       coalesce(sum(round(ci.cantidad * ci.precio_unitario, 2)), 0) as neto,
       coalesce(sum(round(ci.cantidad * ci.precio_unitario * (1 + ci.alicuota_iva / 100), 2)), 0) as total,
       count(ci.item_id) as renglones_cotizados,
       (select count(*) from solicitud_compra_items i where i.solicitud_id = c.solicitud_id) as renglones_solicitud,
       (c.validez is not null and c.validez < current_date) as vencida
  from cotizaciones_compra c
  join proveedores pr on pr.id = c.proveedor_id
  left join cotizacion_compra_items ci on ci.cotizacion_id = c.id
 group by c.id, pr.razon_social;

-- Necesidades de compra por insumo: stock, mínimo, lo que viene (OC pendientes), lo pedido (solicitudes sin OC)
-- y lo que van a consumir los embotellados planificados (receta × botellas, sin la categoría vino).
-- fecha_pedir = la necesidad más próxima (o hoy si ya está bajo el mínimo) − plazo de reposición − días de margen.
create or replace view v_necesidades_compra with (security_invoker = on) as
with stock as (
  select m.insumo_id, sum(m.cantidad) as stock from movimientos_deposito m
   where m.insumo_id is not null group by 1
), camino as (
  select vi.insumo_id, sum(vi.pendiente) as en_camino, min(o.fecha_entrega) as proxima_entrega
    from v_orden_compra_items vi join ordenes_compra o on o.id = vi.orden_id
   where o.estado in ('emitida','enviada','parcial') and vi.insumo_id is not null group by 1
), pedido as (
  select i.insumo_id, sum(i.cantidad) as solicitado from solicitud_compra_items i
    join solicitudes_compra s on s.id = i.solicitud_id
   where s.estado in ('pendiente','aprobada','en_compras') and i.insumo_id is not null group by 1
), plan as (
  select r.insumo_id, sum(r.cantidad * e.botellas_plan) as necesidad_plan, min(e.fecha_plan) as primera_fecha_plan,
         count(distinct e.id) as embotellados
    from embotellados e join recetas r on r.producto_id = e.producto_id join insumos i on i.id = r.insumo_id
   where e.estado = 'planificado' and i.categoria <> 'vino' group by 1
), base as (
  select i.id as insumo_id, i.codigo, i.nombre, i.unidad, i.categoria_id, i.stock_minimo, i.plazo_reposicion_dias, i.lote_compra,
         i.proveedor_habitual_id, pv.razon_social as proveedor_habitual,
         coalesce(st.stock, 0) as stock, coalesce(c.en_camino, 0) as en_camino, c.proxima_entrega,
         coalesce(pe.solicitado, 0) as solicitado, coalesce(pl.necesidad_plan, 0) as necesidad_plan, pl.primera_fecha_plan,
         coalesce(pl.embotellados, 0) as embotellados
    from insumos i
    left join proveedores pv on pv.id = i.proveedor_habitual_id
    left join stock st on st.insumo_id = i.id
    left join camino c on c.insumo_id = i.id
    left join pedido pe on pe.insumo_id = i.id
    left join plan pl on pl.insumo_id = i.id
   where i.activo
)
select b.*,
       b.stock + b.en_camino + b.solicitado - b.necesidad_plan as proyectado,
       greatest(b.stock_minimo + b.necesidad_plan - b.stock - b.en_camino - b.solicitado, 0) as faltante,
       case when greatest(b.stock_minimo + b.necesidad_plan - b.stock - b.en_camino - b.solicitado, 0) = 0 then 0
            when b.lote_compra is null then greatest(b.stock_minimo + b.necesidad_plan - b.stock - b.en_camino - b.solicitado, 0)
            else ceil(greatest(b.stock_minimo + b.necesidad_plan - b.stock - b.en_camino - b.solicitado, 0) / b.lote_compra) * b.lote_compra
       end as sugerido,
       (case when b.stock + b.en_camino < b.stock_minimo then current_date
             else coalesce(b.primera_fecha_plan, current_date + 365) end)
         - b.plazo_reposicion_dias - (select dias_margen from config_compras where id = 1) as fecha_pedir,
       case when greatest(b.stock_minimo + b.necesidad_plan - b.stock - b.en_camino - b.solicitado, 0) = 0 then 'ok'
            when b.stock + b.en_camino < b.stock_minimo
              or (b.primera_fecha_plan is not null
                  and b.primera_fecha_plan - b.plazo_reposicion_dias - (select dias_margen from config_compras where id = 1) <= current_date)
              then 'pedir_ya'
            else 'planificar' end as estado
  from base b
 where b.stock_minimo > 0 or b.necesidad_plan > 0 or b.en_camino > 0 or b.solicitado > 0;

grant select on v_solicitudes_compra, v_orden_compra_items, v_ordenes_compra, v_cotizaciones_compra, v_necesidades_compra to authenticated;
revoke all on v_solicitudes_compra, v_orden_compra_items, v_ordenes_compra, v_cotizaciones_compra, v_necesidades_compra from anon;

-- ---------------------------------------------------------------------------
-- Permisos de funciones
-- ---------------------------------------------------------------------------
revoke execute on function puede_aprobar_compra(uuid), destinatarios_compras(text, boolean), crear_solicitud_compra(jsonb),
  resolver_solicitud_compra(uuid, boolean, text), cancelar_solicitud_compra(uuid, text), guardar_cotizacion_compra(jsonb),
  borrar_cotizacion_compra(uuid), guardar_orden_compra(jsonb), emitir_orden_compra(uuid), orden_compra_html(uuid),
  enviar_orden_compra(uuid, text), anular_orden_compra(uuid, text), cerrar_orden_compra(uuid, text), _estado_recepcion_oc(uuid),
  recibir_orden_compra(uuid, jsonb), anular_recepcion_compra(uuid), facturar_orden_compra(uuid, jsonb), anular_factura_compra(uuid),
  ordenes_compra_a_recibir() from public, anon, authenticated;
grant execute on function puede_aprobar_compra(uuid), crear_solicitud_compra(jsonb), resolver_solicitud_compra(uuid, boolean, text),
  cancelar_solicitud_compra(uuid, text), guardar_cotizacion_compra(jsonb), borrar_cotizacion_compra(uuid), guardar_orden_compra(jsonb),
  emitir_orden_compra(uuid), orden_compra_html(uuid), enviar_orden_compra(uuid, text), anular_orden_compra(uuid, text),
  cerrar_orden_compra(uuid, text), recibir_orden_compra(uuid, jsonb), anular_recepcion_compra(uuid), facturar_orden_compra(uuid, jsonb),
  anular_factura_compra(uuid), ordenes_compra_a_recibir() to authenticated;
