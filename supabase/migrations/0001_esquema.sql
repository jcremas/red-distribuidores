-- =====================================================================
-- RED DE DISTRIBUIDORES — Descomunal Wines
-- Esquema completo: tablas, lógica de negocio, vistas y seguridad (RLS)
-- Ejecutar en Supabase: SQL Editor → pegar → Run (o `supabase db push`)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- TIPOS
-- ---------------------------------------------------------------------
create type rol_usuario      as enum ('pendiente','admin','vendedor','distribuidor');
create type modalidad_stock  as enum ('firme','consignacion');
create type estado_pedido    as enum ('solicitado','borrador','confirmado','entregado','anulado');
create type estado_referido  as enum ('nuevo','contactado','en_negociacion','convertido','perdido');
create type estado_pago      as enum ('informado','confirmado','rechazado');
create type medio_pago       as enum ('transferencia','echeq','cheque','efectivo','otro');
create type tipo_cc          as enum ('factura','consumo_consignacion','faltante_consignacion','nota_credito','pago','ajuste','anulacion');
create type canal_cliente    as enum ('vinoteca','restaurante','hotel','supermercado','almacen','mayorista','online','otro');
create type tipo_campana     as enum ('porcentaje','bonificacion');
create type estado_revision  as enum ('pendiente','aprobado','rechazado');

-- ---------------------------------------------------------------------
-- MAESTROS
-- ---------------------------------------------------------------------
create table listas_precio (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null,
  moneda        text not null default 'ARS',
  vigente_desde date not null default current_date,
  es_base       boolean not null default false,   -- lista de referencia (comparación con competencia)
  activa        boolean not null default true,
  notas         text,
  created_at    timestamptz not null default now()
);

create table distribuidores (
  id               uuid primary key default gen_random_uuid(),
  razon_social     text not null,
  nombre_fantasia  text,
  cuit             text unique,
  zona             text,
  provincia        text,
  localidad        text,
  direccion        text,
  contacto         text,
  telefono         text,
  email            text,
  lista_precio_id  uuid references listas_precio(id),
  vendedor_id      uuid,
  dias_pago        int not null default 30 check (dias_pago >= 0),
  limite_credito   numeric(14,2) not null default 0,
  cobertura_objetivo_dias int not null default 30,
  activo           boolean not null default true,
  fecha_alta       date not null default current_date,
  notas            text,
  created_at       timestamptz not null default now()
);

create table perfiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  nombre          text not null,
  email           text,
  rol             rol_usuario not null default 'pendiente',
  distribuidor_id uuid references distribuidores(id),
  activo          boolean not null default true,
  created_at      timestamptz not null default now(),
  constraint distribuidor_requiere_empresa check (rol <> 'distribuidor' or distribuidor_id is not null)
);
alter table distribuidores add constraint distribuidores_vendedor_fk
  foreign key (vendedor_id) references perfiles(id) on delete set null;

create table productos (
  id                uuid primary key default gen_random_uuid(),
  sku               text not null unique,
  nombre            text not null,
  marca             text not null,            -- Traje Negro, Brizz, Trasamor, Las Piedras...
  linea             text,
  varietal          text,
  formato_ml        int not null default 750,
  unidades_por_caja int not null default 6 check (unidades_por_caja > 0),
  codigo_barras     text,
  costo             numeric(14,2),
  activo            boolean not null default true,
  created_at        timestamptz not null default now()
);

create table lista_precio_items (
  lista_id                  uuid not null references listas_precio(id) on delete cascade,
  producto_id               uuid not null references productos(id),
  precio_distribuidor       numeric(14,2) not null check (precio_distribuidor >= 0),
  precio_sugerido_mayorista numeric(14,2),
  precio_sugerido_publico   numeric(14,2),
  updated_at                timestamptz not null default now(),
  primary key (lista_id, producto_id)
);

create table historial_precios (
  id              uuid primary key default gen_random_uuid(),
  lista_id        uuid not null references listas_precio(id) on delete cascade,
  producto_id     uuid not null references productos(id),
  precio_anterior numeric(14,2),
  precio_nuevo    numeric(14,2),
  cambiado_por    uuid,
  fecha           timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- CAMPAÑAS Y DESCUENTOS
-- ---------------------------------------------------------------------
create table campanas (
  id                   uuid primary key default gen_random_uuid(),
  nombre               text not null,
  descripcion          text,
  tipo                 tipo_campana not null,
  descuento_pct        numeric(5,2) check (descuento_pct between 0 and 100),
  compra_unidades      int check (compra_unidades > 0),     -- bonificación: compra N...
  bonifica_unidades    int check (bonifica_unidades > 0),   -- ...lleva M sin cargo
  minimo_unidades      int not null default 0,
  desde                date not null,
  hasta                date not null,
  todos_distribuidores boolean not null default true,
  todos_productos      boolean not null default true,
  activa               boolean not null default true,
  created_at           timestamptz not null default now(),
  check (hasta >= desde),
  check (tipo <> 'porcentaje'   or descuento_pct is not null),
  check (tipo <> 'bonificacion' or (compra_unidades is not null and bonifica_unidades is not null))
);
create table campana_productos (
  campana_id  uuid references campanas(id) on delete cascade,
  producto_id uuid references productos(id) on delete cascade,
  primary key (campana_id, producto_id)
);
create table campana_distribuidores (
  campana_id      uuid references campanas(id) on delete cascade,
  distribuidor_id uuid references distribuidores(id) on delete cascade,
  primary key (campana_id, distribuidor_id)
);

-- ---------------------------------------------------------------------
-- PEDIDOS (sell-in: lo que vos le vendés / enviás al distribuidor)
-- ---------------------------------------------------------------------
create table pedidos (
  id              uuid primary key default gen_random_uuid(),
  numero          int generated always as identity unique,
  distribuidor_id uuid not null references distribuidores(id),
  fecha           date not null default current_date,
  modalidad       modalidad_stock not null default 'firme',
  estado          estado_pedido not null default 'borrador',
  vendedor_id     uuid references perfiles(id),
  nro_factura     text,
  fecha_entrega   date,
  vencimiento     date,
  observaciones   text,
  creado_por      uuid,
  created_at      timestamptz not null default now()
);

create table pedido_items (
  id             uuid primary key default gen_random_uuid(),
  pedido_id      uuid not null references pedidos(id) on delete cascade,
  producto_id    uuid not null references productos(id),
  cantidad       int not null check (cantidad > 0),
  precio_lista   numeric(14,2),
  descuento_pct  numeric(5,2) not null default 0 check (descuento_pct between 0 and 100),
  bonificadas    int not null default 0 check (bonificadas >= 0),
  campana_id     uuid references campanas(id),
  precio_unitario numeric(14,2) generated always as (round(precio_lista * (1 - descuento_pct/100), 2)) stored,
  subtotal        numeric(14,2) generated always as (round(cantidad * precio_lista * (1 - descuento_pct/100), 2)) stored
);

-- ---------------------------------------------------------------------
-- CLIENTES DEL DISTRIBUIDOR Y REFERIDOS
-- ---------------------------------------------------------------------
create table referidos (
  id                 uuid primary key default gen_random_uuid(),
  distribuidor_id    uuid not null references distribuidores(id),
  nombre             text not null,
  canal              canal_cliente not null default 'otro',
  provincia          text,
  localidad          text,
  contacto           text,
  telefono           text,
  email              text,
  estado             estado_referido not null default 'nuevo',
  notas              text,
  motivo_perdida     text,
  fecha              date not null default current_date,
  fecha_ultimo_estado timestamptz not null default now(),
  referido_por       uuid,
  cliente_id         uuid,
  created_at         timestamptz not null default now()
);

create table clientes (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  razon_social    text not null,
  nombre_fantasia text,
  cuit            text,
  canal           canal_cliente not null default 'otro',
  provincia       text,
  localidad       text,
  direccion       text,
  contacto        text,
  telefono        text,
  email           text,
  origen          text not null default 'propio' check (origen in ('propio','referido')),
  referido_id     uuid references referidos(id),
  activo          boolean not null default true,
  notas           text,
  created_at      timestamptz not null default now()
);
alter table referidos add constraint referidos_cliente_fk foreign key (cliente_id) references clientes(id) on delete set null;

-- ---------------------------------------------------------------------
-- VENTAS DEL DISTRIBUIDOR (sell-out: lo que el distribuidor le vende a sus clientes)
-- ---------------------------------------------------------------------
create table ventas (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  cliente_id      uuid references clientes(id),
  fecha           date not null default current_date,
  comprobante     text,
  notas           text,
  anulada         boolean not null default false,
  cargado_por     uuid,
  created_at      timestamptz not null default now()
);
create table venta_items (
  id           uuid primary key default gen_random_uuid(),
  venta_id     uuid not null references ventas(id) on delete restrict,
  producto_id  uuid not null references productos(id),
  modalidad    modalidad_stock not null default 'firme',
  cantidad     int not null check (cantidad > 0),
  precio_venta numeric(14,2)
);

-- ---------------------------------------------------------------------
-- DEVOLUCIONES Y CONTEOS FÍSICOS
-- ---------------------------------------------------------------------
create table devoluciones (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  fecha           date not null default current_date,
  motivo          text,
  estado          estado_revision not null default 'pendiente',
  creado_por      uuid,
  revisado_por    uuid,
  created_at      timestamptz not null default now()
);
create table devolucion_items (
  id              uuid primary key default gen_random_uuid(),
  devolucion_id   uuid not null references devoluciones(id) on delete cascade,
  producto_id     uuid not null references productos(id),
  modalidad       modalidad_stock not null,
  cantidad        int not null check (cantidad > 0),
  precio_unitario numeric(14,2)
);

create table conteos (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  fecha           date not null default current_date,
  estado          estado_revision not null default 'pendiente',
  notas           text,
  cargado_por     uuid,
  revisado_por    uuid,
  created_at      timestamptz not null default now()
);
create table conteo_items (
  conteo_id         uuid not null references conteos(id) on delete cascade,
  producto_id       uuid not null references productos(id),
  modalidad         modalidad_stock not null,
  cantidad_contada  int not null check (cantidad_contada >= 0),
  cantidad_sistema  int,
  diferencia        int generated always as (cantidad_contada - coalesce(cantidad_sistema,0)) stored,
  primary key (conteo_id, producto_id, modalidad)
);

-- ---------------------------------------------------------------------
-- LIBRO DE STOCK (cada movimiento suma o resta; el stock es la suma)
-- ---------------------------------------------------------------------
create table movimientos_stock (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  producto_id     uuid not null references productos(id),
  modalidad       modalidad_stock not null,
  cantidad        int not null check (cantidad <> 0),
  tipo            text not null check (tipo in ('entrega','venta_cliente','devolucion','ajuste_conteo','ajuste_manual','anulacion_venta')),
  fecha           date not null default current_date,
  pedido_id       uuid references pedidos(id),
  venta_id        uuid references ventas(id),
  devolucion_id   uuid references devoluciones(id),
  conteo_id       uuid references conteos(id),
  nota            text,
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index on movimientos_stock (distribuidor_id, producto_id, modalidad);

-- ---------------------------------------------------------------------
-- CUENTA CORRIENTE (importe > 0 = el distribuidor debe; < 0 = a su favor)
-- ---------------------------------------------------------------------
create table pagos (
  id                 uuid primary key default gen_random_uuid(),
  distribuidor_id    uuid not null references distribuidores(id),
  fecha              date not null default current_date,
  importe            numeric(14,2) not null check (importe > 0),
  medio              medio_pago not null default 'transferencia',
  numero             text,
  banco              text,
  fecha_acreditacion date,
  estado             estado_pago not null default 'informado',
  notas              text,
  informado_por      uuid,
  confirmado_por     uuid,
  created_at         timestamptz not null default now()
);

create table cc_movimientos (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  fecha           date not null default current_date,
  tipo            tipo_cc not null,
  importe         numeric(14,2) not null check (importe <> 0),
  vencimiento     date,
  comprobante     text,
  descripcion     text,
  pedido_id       uuid references pedidos(id),
  venta_id        uuid references ventas(id),
  pago_id         uuid references pagos(id),
  devolucion_id   uuid references devoluciones(id),
  conteo_id       uuid references conteos(id),
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index on cc_movimientos (distribuidor_id, fecha);

-- ---------------------------------------------------------------------
-- COMPETENCIA, OBJETIVOS Y ACTIVIDADES
-- ---------------------------------------------------------------------
create table competidores (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null unique,
  notas      text,
  created_at timestamptz not null default now()
);
create table productos_competencia (
  id              uuid primary key default gen_random_uuid(),
  competidor_id   uuid not null references competidores(id) on delete cascade,
  nombre          text not null,
  varietal        text,
  segmento        text,
  formato_ml      int not null default 750,
  producto_ref_id uuid references productos(id),   -- tu producto con el que compite
  activo          boolean not null default true,
  created_at      timestamptz not null default now()
);
create table relevamientos_precio (
  id                      uuid primary key default gen_random_uuid(),
  producto_competencia_id uuid not null references productos_competencia(id) on delete cascade,
  distribuidor_id         uuid references distribuidores(id),
  fecha                   date not null default current_date,
  canal                   canal_cliente not null default 'vinoteca',
  tipo_precio             text not null default 'publico' check (tipo_precio in ('publico','mayorista','distribuidor')),
  precio                  numeric(14,2) not null check (precio > 0),
  localidad               text,
  fuente                  text,
  cargado_por             uuid,
  created_at              timestamptz not null default now()
);

create table objetivos (
  distribuidor_id   uuid not null references distribuidores(id) on delete cascade,
  periodo           date not null check (extract(day from periodo) = 1),  -- primer día del mes
  unidades_objetivo int not null check (unidades_objetivo >= 0),
  primary key (distribuidor_id, periodo)
);

create table actividades (
  id              uuid primary key default gen_random_uuid(),
  distribuidor_id uuid not null references distribuidores(id),
  cliente_id      uuid references clientes(id),
  fecha           date not null default current_date,
  tipo            text not null default 'visita' check (tipo in ('visita','degustacion','capacitacion','llamada','evento','otro')),
  descripcion     text not null,
  realizado_por   uuid,
  created_at      timestamptz not null default now()
);

-- =====================================================================
-- FUNCIONES DE SEGURIDAD
-- =====================================================================
create or replace function mi_rol() returns rol_usuario
language sql stable security definer set search_path = public as $$
  select rol from perfiles where id = auth.uid() and activo
$$;

create or replace function es_interno() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol in ('admin','vendedor') from perfiles where id = auth.uid() and activo), false)
$$;

create or replace function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol = 'admin' from perfiles where id = auth.uid() and activo), false)
$$;

create or replace function mi_distribuidor() returns uuid
language sql stable security definer set search_path = public as $$
  select distribuidor_id from perfiles where id = auth.uid() and rol = 'distribuidor' and activo
$$;

-- Permiso para operaciones internas: usuario interno, o ejecución desde
-- SQL Editor / service role (sin usuario logueado).
create or replace function puede_operar() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or es_interno()
$$;

-- =====================================================================
-- FUNCIONES DE NEGOCIO
-- =====================================================================
create or replace function precio_distribuidor(p_dist uuid, p_prod uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select lpi.precio_distribuidor
  from distribuidores d
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id and lpi.producto_id = p_prod
  where d.id = p_dist
$$;

create or replace function stock_actual(p_dist uuid, p_prod uuid, p_mod modalidad_stock) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cantidad),0)::int from movimientos_stock
  where distribuidor_id = p_dist and producto_id = p_prod and modalidad = p_mod
$$;

-- Al crear un usuario en Supabase Auth se crea su perfil en estado "pendiente".
-- El admin le asigna rol y distribuidor desde la app (Usuarios).
create or replace function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', new.email), new.email)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger t_crear_perfil after insert on auth.users
  for each row execute function crear_perfil();

-- Un usuario distribuidor siempre opera sobre SU distribuidor (no puede elegir otro).
create or replace function forzar_distribuidor() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid := mi_distribuidor();
begin
  if v is not null then new.distribuidor_id := v; end if;
  return new;
end $$;

-- Historial de cambios de precio
create or replace function registrar_cambio_precio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.precio_distribuidor is distinct from old.precio_distribuidor then
    insert into historial_precios (lista_id, producto_id, precio_anterior, precio_nuevo, cambiado_por)
    values (new.lista_id, new.producto_id, old.precio_distribuidor, new.precio_distribuidor, auth.uid());
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger t_historial_precio before update on lista_precio_items
  for each row execute function registrar_cambio_precio();

-- ---------- Pedidos ----------
create or replace function antes_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creado_por := auth.uid();
    if not puede_operar() then        -- distribuidor: solo puede "solicitar"
      new.estado := 'solicitado';
      new.distribuidor_id := mi_distribuidor();
    end if;
  elsif tg_op = 'UPDATE' then
    if new.estado = 'entregado' and old.estado <> 'entregado'
       and coalesce(current_setting('app.entregando', true),'') <> 'si' then
      raise exception 'Para entregar un pedido usá la acción "Entregar" (genera stock y factura).';
    end if;
    if old.estado = 'entregado' and new.estado <> 'entregado' then
      raise exception 'Un pedido entregado no se puede cambiar de estado. Registrá una devolución.';
    end if;
  end if;
  return new;
end $$;
create trigger t_antes_pedido before insert or update on pedidos
  for each row execute function antes_pedido();

-- Precio y campañas de cada ítem
create or replace function antes_pedido_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_dist uuid; v_estado estado_pedido; v_fecha date; c record;
begin
  if tg_op = 'DELETE' then
    select estado into v_estado from pedidos where id = old.pedido_id;
    if v_estado not in ('borrador','solicitado','confirmado') then
      raise exception 'No se pueden quitar ítems de un pedido %', v_estado;
    end if;
    return old;
  end if;

  select distribuidor_id, estado, fecha into v_dist, v_estado, v_fecha from pedidos where id = new.pedido_id;
  if v_estado not in ('borrador','solicitado','confirmado') then
    raise exception 'No se pueden modificar ítems de un pedido %', v_estado;
  end if;

  -- precio: de la lista del distribuidor (un distribuidor nunca puede fijarlo)
  if new.precio_lista is null or not puede_operar() then
    new.precio_lista := precio_distribuidor(v_dist, new.producto_id);
  end if;
  if new.precio_lista is null then
    raise exception 'El producto no tiene precio en la lista asignada al distribuidor';
  end if;

  -- campañas: se aplican automáticamente si no se indicó descuento manual
  if not puede_operar() or (coalesce(new.descuento_pct,0) = 0 and coalesce(new.bonificadas,0) = 0 and new.campana_id is null) then
    new.descuento_pct := 0; new.bonificadas := 0; new.campana_id := null;
    -- mejor descuento porcentual vigente
    select ca.* into c from campanas ca
    where ca.activa and ca.tipo = 'porcentaje' and v_fecha between ca.desde and ca.hasta
      and new.cantidad >= ca.minimo_unidades
      and (ca.todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = v_dist))
      and (ca.todos_productos or exists (select 1 from campana_productos cp where cp.campana_id = ca.id and cp.producto_id = new.producto_id))
    order by ca.descuento_pct desc limit 1;
    if found then new.descuento_pct := c.descuento_pct; new.campana_id := c.id; end if;
    -- mejor bonificación vigente (compra N lleva M)
    select ca.* into c from campanas ca
    where ca.activa and ca.tipo = 'bonificacion' and v_fecha between ca.desde and ca.hasta
      and new.cantidad >= greatest(ca.minimo_unidades, ca.compra_unidades)
      and (ca.todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = ca.id and cd.distribuidor_id = v_dist))
      and (ca.todos_productos or exists (select 1 from campana_productos cp where cp.campana_id = ca.id and cp.producto_id = new.producto_id))
    order by (ca.bonifica_unidades::numeric / ca.compra_unidades) desc limit 1;
    if found then
      new.bonificadas := (new.cantidad / c.compra_unidades) * c.bonifica_unidades;
      if new.campana_id is null then new.campana_id := c.id; end if;
    end if;
  end if;
  return new;
end $$;
create trigger t_antes_pedido_item before insert or update or delete on pedido_items
  for each row execute function antes_pedido_item();

-- Entregar: suma stock al distribuidor y, si es venta en firme, genera la factura en cuenta corriente
create or replace function entregar_pedido(p_pedido uuid, p_fecha date default current_date, p_nro_factura text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos%rowtype; v_total numeric; v_dias int;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into p from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.estado not in ('borrador','solicitado','confirmado') then
    raise exception 'El pedido está %', p.estado;
  end if;
  if not exists (select 1 from pedido_items where pedido_id = p_pedido) then
    raise exception 'El pedido no tiene ítems';
  end if;
  select dias_pago into v_dias from distribuidores where id = p.distribuidor_id;

  perform set_config('app.entregando', 'si', true);
  update pedidos set estado = 'entregado', fecha_entrega = p_fecha,
         nro_factura = coalesce(p_nro_factura, nro_factura),
         vencimiento = case when modalidad = 'firme' then p_fecha + v_dias end
   where id = p_pedido;
  perform set_config('app.entregando', '', true);

  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, pedido_id, created_by)
  select p.distribuidor_id, producto_id, p.modalidad, sum(cantidad + bonificadas), 'entrega', p_fecha, p_pedido, auth.uid()
  from pedido_items where pedido_id = p_pedido group by producto_id;

  if p.modalidad = 'firme' then
    select sum(subtotal) into v_total from pedido_items where pedido_id = p_pedido;
    if v_total > 0 then
      insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, pedido_id, created_by)
      values (p.distribuidor_id, p_fecha, 'factura', v_total, p_fecha + v_dias,
              coalesce(p_nro_factura, p.nro_factura, 'Pedido #' || p.numero),
              'Venta en firme — pedido #' || p.numero, p_pedido, auth.uid());
    end if;
  end if;
end $$;

-- ---------- Ventas del distribuidor (sell-out) ----------
create or replace function despues_venta_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; v_stock int; v_precio numeric; v_dias int; v_prod text;
begin
  select * into v from ventas where id = new.venta_id;
  if v.anulada then raise exception 'La venta está anulada'; end if;
  v_stock := stock_actual(v.distribuidor_id, new.producto_id, new.modalidad);
  if v_stock < new.cantidad then
    select nombre into v_prod from productos where id = new.producto_id;
    raise exception 'Stock insuficiente de % (%): hay %, se quieren registrar %', v_prod, new.modalidad, v_stock, new.cantidad;
  end if;

  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, venta_id, created_by)
  values (v.distribuidor_id, new.producto_id, new.modalidad, -new.cantidad, 'venta_cliente', v.fecha, v.id, auth.uid());

  -- Mercadería en consignación vendida: pasa a ser deuda del distribuidor
  if new.modalidad = 'consignacion' then
    v_precio := precio_distribuidor(v.distribuidor_id, new.producto_id);
    if v_precio is null then raise exception 'El producto no tiene precio en la lista del distribuidor'; end if;
    select dias_pago into v_dias from distribuidores where id = v.distribuidor_id;
    select nombre into v_prod from productos where id = new.producto_id;
    insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, venta_id, created_by)
    values (v.distribuidor_id, v.fecha, 'consumo_consignacion', new.cantidad * v_precio, v.fecha + v_dias,
            v.comprobante, 'Consignación vendida: ' || new.cantidad || ' x ' || v_prod, v.id, auth.uid());
  end if;
  return new;
end $$;
create trigger t_despues_venta_item after insert on venta_items
  for each row execute function despues_venta_item();

create or replace function bloquear_cambios() returns trigger
language plpgsql as $$
begin
  raise exception 'Este registro no se puede modificar ni borrar; usá la anulación correspondiente.';
end $$;
create trigger t_venta_items_inmutables before update or delete on venta_items
  for each row execute function bloquear_cambios();

create or replace function anular_venta(p_venta uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  if (select anulada from ventas where id = p_venta) then raise exception 'La venta ya está anulada'; end if;
  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, venta_id, nota, created_by)
  select distribuidor_id, producto_id, modalidad, -cantidad, 'anulacion_venta', current_date, venta_id, 'Anulación de venta', auth.uid()
  from movimientos_stock where venta_id = p_venta and tipo = 'venta_cliente';
  insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, comprobante, descripcion, venta_id, created_by)
  select distribuidor_id, current_date, 'anulacion', -importe, comprobante, 'Anulación: ' || descripcion, venta_id, auth.uid()
  from cc_movimientos where venta_id = p_venta and tipo = 'consumo_consignacion';
  update ventas set anulada = true where id = p_venta;
end $$;

-- ---------- Devoluciones ----------
create or replace function antes_devolucion_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist uuid;
begin
  select distribuidor_id into v_dist from devoluciones where id = new.devolucion_id;
  if new.precio_unitario is null or not puede_operar() then
    new.precio_unitario := precio_distribuidor(v_dist, new.producto_id);
  end if;
  return new;
end $$;
create trigger t_antes_devolucion_item before insert on devolucion_items
  for each row execute function antes_devolucion_item();

create or replace function aprobar_devolucion(p_dev uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d devoluciones%rowtype; r record; v_stock int; v_nc numeric;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into d from devoluciones where id = p_dev for update;
  if d.estado <> 'pendiente' then raise exception 'La devolución ya fue %', d.estado; end if;
  for r in select di.*, p.nombre from devolucion_items di join productos p on p.id = di.producto_id where devolucion_id = p_dev loop
    v_stock := stock_actual(d.distribuidor_id, r.producto_id, r.modalidad);
    if v_stock < r.cantidad then
      raise exception 'Stock insuficiente para devolver % (%): hay %', r.nombre, r.modalidad, v_stock;
    end if;
    insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, devolucion_id, created_by)
    values (d.distribuidor_id, r.producto_id, r.modalidad, -r.cantidad, 'devolucion', d.fecha, p_dev, auth.uid());
  end loop;
  select sum(cantidad * coalesce(precio_unitario,0)) into v_nc from devolucion_items
   where devolucion_id = p_dev and modalidad = 'firme';
  if coalesce(v_nc,0) > 0 then
    insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, descripcion, devolucion_id, created_by)
    values (d.distribuidor_id, d.fecha, 'nota_credito', -v_nc, 'Devolución de mercadería en firme', p_dev, auth.uid());
  end if;
  update devoluciones set estado = 'aprobado', revisado_por = auth.uid() where id = p_dev;
end $$;

-- ---------- Conteos físicos ----------
create or replace function antes_conteo_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dist uuid;
begin
  select distribuidor_id into v_dist from conteos where id = new.conteo_id;
  new.cantidad_sistema := stock_actual(v_dist, new.producto_id, new.modalidad);
  return new;
end $$;
create trigger t_antes_conteo_item before insert on conteo_items
  for each row execute function antes_conteo_item();

create or replace function aprobar_conteo(p_conteo uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c conteos%rowtype; r record; v_precio numeric; v_dias int;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into c from conteos where id = p_conteo for update;
  if c.estado <> 'pendiente' then raise exception 'El conteo ya fue %', c.estado; end if;
  select dias_pago into v_dias from distribuidores where id = c.distribuidor_id;
  for r in select ci.*, p.nombre from conteo_items ci join productos p on p.id = ci.producto_id
           where conteo_id = p_conteo and diferencia <> 0 loop
    insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, fecha, conteo_id, nota, created_by)
    values (c.distribuidor_id, r.producto_id, r.modalidad, r.diferencia, 'ajuste_conteo', c.fecha, p_conteo,
            'Conteo físico: sistema ' || r.cantidad_sistema || ', contado ' || r.cantidad_contada, auth.uid());
    -- faltante de consignación = mercadería tuya que no está: se le cobra
    if r.modalidad = 'consignacion' and r.diferencia < 0 then
      v_precio := coalesce(precio_distribuidor(c.distribuidor_id, r.producto_id), 0);
      if v_precio > 0 then
        insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, descripcion, conteo_id, created_by)
        values (c.distribuidor_id, c.fecha, 'faltante_consignacion', -r.diferencia * v_precio, c.fecha + v_dias,
                'Faltante de consignación en conteo: ' || (-r.diferencia) || ' x ' || r.nombre, p_conteo, auth.uid());
      end if;
    end if;
  end loop;
  update conteos set estado = 'aprobado', revisado_por = auth.uid() where id = p_conteo;
end $$;

-- ---------- Ajuste manual de stock ----------
create or replace function ajustar_stock(p_dist uuid, p_prod uuid, p_mod modalidad_stock, p_cantidad int, p_nota text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  insert into movimientos_stock (distribuidor_id, producto_id, modalidad, cantidad, tipo, nota, created_by)
  values (p_dist, p_prod, p_mod, p_cantidad, 'ajuste_manual', p_nota, auth.uid());
end $$;

-- ---------- Pagos ----------
create or replace function antes_pago() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.informado_por := auth.uid();
    if not puede_operar() then new.estado := 'informado'; end if;
  else
    if not puede_operar() then raise exception 'Sin permiso'; end if;
    if old.estado = 'confirmado' and new.estado <> 'confirmado' then
      raise exception 'Un pago confirmado no se puede revertir; registrá un ajuste en la cuenta corriente.';
    end if;
  end if;
  if new.estado = 'confirmado' and (tg_op = 'INSERT' or old.estado <> 'confirmado') then
    new.confirmado_por := auth.uid();
  end if;
  return new;
end $$;
create trigger t_antes_pago before insert or update on pagos
  for each row execute function antes_pago();

create or replace function despues_pago() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'confirmado' and (tg_op = 'INSERT' or old.estado <> 'confirmado') then
    insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, comprobante, descripcion, pago_id, created_by)
    values (new.distribuidor_id, new.fecha, 'pago', -new.importe,
            new.medio || coalesce(' ' || new.numero, ''),
            'Pago ' || new.medio || coalesce(' — ' || new.banco, ''), new.id, auth.uid());
  end if;
  return new;
end $$;
create trigger t_despues_pago after insert or update on pagos
  for each row execute function despues_pago();

-- ---------- Referidos ----------
create or replace function antes_referido() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cliente uuid;
begin
  if tg_op = 'INSERT' then
    new.referido_por := auth.uid();
    return new;
  end if;
  -- el distribuidor solo puede cambiar estado, notas y motivo de pérdida
  if not puede_operar() then
    new.distribuidor_id := old.distribuidor_id; new.nombre := old.nombre; new.canal := old.canal;
    new.provincia := old.provincia; new.localidad := old.localidad; new.contacto := old.contacto;
    new.telefono := old.telefono; new.email := old.email; new.fecha := old.fecha;
    new.referido_por := old.referido_por; new.cliente_id := old.cliente_id;
  end if;
  if new.estado is distinct from old.estado then
    new.fecha_ultimo_estado := now();
    if new.estado = 'convertido' and new.cliente_id is null then
      insert into clientes (distribuidor_id, razon_social, canal, provincia, localidad, contacto, telefono, email, origen, referido_id)
      values (new.distribuidor_id, new.nombre, new.canal, new.provincia, new.localidad, new.contacto, new.telefono, new.email, 'referido', new.id)
      returning id into v_cliente;
      new.cliente_id := v_cliente;
    end if;
  end if;
  return new;
end $$;
create trigger t_antes_referido before insert or update on referidos
  for each row execute function antes_referido();

-- ---------- Forzar distribuidor en lo que carga el portal ----------
create trigger t_fd_ventas        before insert on ventas               for each row execute function forzar_distribuidor();
create trigger t_fd_clientes      before insert or update on clientes   for each row execute function forzar_distribuidor();
create trigger t_fd_conteos       before insert on conteos              for each row execute function forzar_distribuidor();
create trigger t_fd_devoluciones  before insert on devoluciones         for each row execute function forzar_distribuidor();
create trigger t_fd_pagos         before insert on pagos                for each row execute function forzar_distribuidor();
create trigger t_fd_relevamientos before insert on relevamientos_precio for each row execute function forzar_distribuidor();
create trigger t_fd_actividades   before insert on actividades          for each row execute function forzar_distribuidor();

-- Estados iniciales que el distribuidor no puede saltear
create or replace function estado_inicial_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not puede_operar() then new.estado := 'pendiente'; end if;
  return new;
end $$;
create trigger t_ei_conteos      before insert on conteos      for each row execute function estado_inicial_revision();
create trigger t_ei_devoluciones before insert on devoluciones for each row execute function estado_inicial_revision();

create or replace function sellar_autor() returns trigger
language plpgsql as $$
begin new.cargado_por := auth.uid(); return new; end $$;
create trigger t_autor_ventas  before insert on ventas               for each row execute function sellar_autor();
create trigger t_autor_conteos before insert on conteos              for each row execute function sellar_autor();
create trigger t_autor_relev   before insert on relevamientos_precio for each row execute function sellar_autor();

-- ---------- Altas atómicas (cabecera + renglones en una sola transacción) ----------
-- p_items: [{"producto_id": "...", "cantidad": 6, "modalidad": "firme", "precio": 1000}]
-- Son "security invoker": corren con los permisos del usuario (RLS + triggers aplican igual).
create or replace function crear_pedido(p_distribuidor uuid, p_modalidad modalidad_stock, p_fecha date,
                                        p_observaciones text, p_items jsonb)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'Agregá al menos un producto'; end if;
  insert into pedidos (distribuidor_id, modalidad, fecha, observaciones, estado, vendedor_id)
  values (p_distribuidor, p_modalidad, coalesce(p_fecha, current_date), p_observaciones,
          case when es_interno() then 'confirmado' else 'solicitado' end::estado_pedido,
          case when es_interno() then auth.uid() end)
  returning id into v_id;
  insert into pedido_items (pedido_id, producto_id, cantidad, precio_lista)
  select v_id, (i->>'producto_id')::uuid, (i->>'cantidad')::int, nullif(i->>'precio','')::numeric
  from jsonb_array_elements(p_items) i;
  return v_id;
end $$;

create or replace function registrar_venta(p_distribuidor uuid, p_cliente uuid, p_fecha date, p_comprobante text,
                                           p_notas text, p_items jsonb)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; i jsonb;
begin
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'Agregá al menos un producto'; end if;
  insert into ventas (distribuidor_id, cliente_id, fecha, comprobante, notas)
  values (p_distribuidor, p_cliente, coalesce(p_fecha, current_date), p_comprobante, p_notas)
  returning id into v_id;
  if p_cliente is not null and not exists (
       select 1 from clientes c join ventas v on v.distribuidor_id = c.distribuidor_id
       where c.id = p_cliente and v.id = v_id) then
    raise exception 'El cliente elegido no pertenece a ese distribuidor';
  end if;
  for i in select * from jsonb_array_elements(p_items) loop
    insert into venta_items (venta_id, producto_id, modalidad, cantidad, precio_venta)
    values (v_id, (i->>'producto_id')::uuid, coalesce(i->>'modalidad','firme')::modalidad_stock,
            (i->>'cantidad')::int, nullif(i->>'precio','')::numeric);
  end loop;
  return v_id;
end $$;

create or replace function crear_devolucion(p_distribuidor uuid, p_fecha date, p_motivo text, p_items jsonb)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'Agregá al menos un producto'; end if;
  insert into devoluciones (distribuidor_id, fecha, motivo, creado_por)
  values (p_distribuidor, coalesce(p_fecha, current_date), p_motivo, auth.uid()) returning id into v_id;
  insert into devolucion_items (devolucion_id, producto_id, modalidad, cantidad, precio_unitario)
  select v_id, (i->>'producto_id')::uuid, coalesce(i->>'modalidad','firme')::modalidad_stock,
         (i->>'cantidad')::int, nullif(i->>'precio','')::numeric
  from jsonb_array_elements(p_items) i;
  return v_id;
end $$;

create or replace function crear_conteo(p_distribuidor uuid, p_fecha date, p_notas text, p_items jsonb)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'El conteo no tiene renglones'; end if;
  insert into conteos (distribuidor_id, fecha, notas) values (p_distribuidor, coalesce(p_fecha, current_date), p_notas)
  returning id into v_id;
  insert into conteo_items (conteo_id, producto_id, modalidad, cantidad_contada)
  select v_id, (i->>'producto_id')::uuid, (i->>'modalidad')::modalidad_stock, (i->>'cantidad')::int
  from jsonb_array_elements(p_items) i;
  return v_id;
end $$;

-- Aumento general de una lista (ej: +6,5%), redondeando a múltiplos de p_redondeo
create or replace function aumentar_lista(p_lista uuid, p_pct numeric, p_redondeo numeric default 10)
returns void language plpgsql set search_path = public as $$
begin
  if not es_interno() and auth.uid() is not null then raise exception 'Sin permiso'; end if;
  update lista_precio_items set
    precio_distribuidor       = round(precio_distribuidor * (1 + p_pct/100) / p_redondeo) * p_redondeo,
    precio_sugerido_mayorista = round(precio_sugerido_mayorista * (1 + p_pct/100) / p_redondeo) * p_redondeo,
    precio_sugerido_publico   = round(precio_sugerido_publico * (1 + p_pct/100) / p_redondeo) * p_redondeo
  where lista_id = p_lista;
end $$;

-- =====================================================================
-- VISTAS (respetan los permisos del usuario que consulta)
-- =====================================================================
create view v_stock with (security_invoker = on) as
select m.distribuidor_id, m.producto_id,
       coalesce(sum(m.cantidad) filter (where m.modalidad = 'firme'), 0)::int        as firme,
       coalesce(sum(m.cantidad) filter (where m.modalidad = 'consignacion'), 0)::int as consignacion,
       coalesce(sum(m.cantidad), 0)::int                                             as total,
       max(m.fecha) as ultimo_movimiento
from movimientos_stock m
group by m.distribuidor_id, m.producto_id;

create view v_sellout_30d with (security_invoker = on) as
select v.distribuidor_id, vi.producto_id, sum(vi.cantidad)::int as unidades,
       sum(vi.cantidad * coalesce(vi.precio_venta,0)) as importe
from ventas v join venta_items vi on vi.venta_id = v.id
where not v.anulada and v.fecha >= current_date - 30
group by v.distribuidor_id, vi.producto_id;

create view v_stock_detalle with (security_invoker = on) as
select s.distribuidor_id, d.razon_social as distribuidor, d.zona,
       s.producto_id, p.sku, p.nombre as producto, p.marca, p.unidades_por_caja,
       s.firme, s.consignacion, s.total, s.ultimo_movimiento,
       lpi.precio_distribuidor,
       s.consignacion * coalesce(lpi.precio_distribuidor,0) as valor_consignacion,
       s.total        * coalesce(lpi.precio_distribuidor,0) as valor_total,
       coalesce(so.unidades,0) as vendidas_30d,
       case when coalesce(so.unidades,0) > 0 then round(s.total / (so.unidades / 30.0)) end::int as dias_cobertura,
       d.cobertura_objetivo_dias
from v_stock s
join distribuidores d on d.id = s.distribuidor_id
join productos p      on p.id = s.producto_id
left join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id and lpi.producto_id = s.producto_id
left join v_sellout_30d so on so.distribuidor_id = s.distribuidor_id and so.producto_id = s.producto_id;

create view v_saldos with (security_invoker = on) as
select d.id as distribuidor_id, d.razon_social as distribuidor, d.zona, d.limite_credito, d.dias_pago,
       coalesce(sum(c.importe), 0) as saldo,
       -- vencido: deudas vencidas menos todo lo pagado/acreditado (los pagos cancelan lo más viejo primero)
       greatest(0,
         coalesce(sum(c.importe) filter (where c.importe > 0 and coalesce(c.vencimiento, c.fecha) < current_date), 0)
       + coalesce(sum(c.importe) filter (where c.importe < 0), 0)) as vencido,
       max(c.fecha) filter (where c.tipo = 'pago') as ultimo_pago,
       (select coalesce(sum(importe),0) from pagos pg where pg.distribuidor_id = d.id and pg.estado = 'informado') as pagos_por_confirmar,
       d.limite_credito - coalesce(sum(c.importe), 0) as credito_disponible
from distribuidores d
left join cc_movimientos c on c.distribuidor_id = d.id
group by d.id;

create view v_pedidos with (security_invoker = on) as
select pe.*, d.razon_social as distribuidor,
       coalesce((select sum(subtotal) from pedido_items i where i.pedido_id = pe.id), 0) as total,
       coalesce((select sum(cantidad + bonificadas) from pedido_items i where i.pedido_id = pe.id), 0)::int as unidades
from pedidos pe join distribuidores d on d.id = pe.distribuidor_id;

create view v_mensual with (security_invoker = on) as
with si as (
  select distribuidor_id, date_trunc('month', fecha)::date as mes, sum(cantidad)::int as unidades
  from movimientos_stock where tipo = 'entrega' group by 1, 2),
so as (
  select v.distribuidor_id, date_trunc('month', v.fecha)::date as mes,
         sum(vi.cantidad)::int as unidades, sum(vi.cantidad * coalesce(vi.precio_venta,0)) as importe
  from ventas v join venta_items vi on vi.venta_id = v.id where not v.anulada group by 1, 2),
meses as (
  select distribuidor_id, mes from si union select distribuidor_id, mes from so
  union select distribuidor_id, periodo from objetivos)
select m.distribuidor_id, d.razon_social as distribuidor, m.mes,
       coalesce(si.unidades,0) as sell_in, coalesce(so.unidades,0) as sell_out,
       coalesce(so.importe,0) as sell_out_importe, o.unidades_objetivo as objetivo
from meses m
join distribuidores d on d.id = m.distribuidor_id
left join si on si.distribuidor_id = m.distribuidor_id and si.mes = m.mes
left join so on so.distribuidor_id = m.distribuidor_id and so.mes = m.mes
left join objetivos o on o.distribuidor_id = m.distribuidor_id and o.periodo = m.mes;

create view v_competencia with (security_invoker = on) as
with r as (
  select rp.*, row_number() over (partition by producto_competencia_id order by fecha desc, created_at desc) as rn
  from relevamientos_precio rp where tipo_precio = 'publico')
select pc.id, c.nombre as competidor, pc.nombre as producto, pc.varietal, pc.segmento,
       pc.producto_ref_id, p.nombre as producto_propio,
       r1.precio as ultimo_precio, r1.fecha as ultima_fecha, r1.localidad as ultima_localidad,
       r2.precio as precio_anterior,
       case when r2.precio > 0 then round((r1.precio / r2.precio - 1) * 100, 1) end as variacion_pct,
       lpi.precio_sugerido_publico as nuestro_precio,
       case when r1.precio > 0 and lpi.precio_sugerido_publico is not null
            then round((lpi.precio_sugerido_publico / r1.precio - 1) * 100, 1) end as brecha_pct
from productos_competencia pc
join competidores c on c.id = pc.competidor_id
left join r r1 on r1.producto_competencia_id = pc.id and r1.rn = 1
left join r r2 on r2.producto_competencia_id = pc.id and r2.rn = 2
left join productos p on p.id = pc.producto_ref_id
left join lista_precio_items lpi on lpi.producto_id = pc.producto_ref_id
     and lpi.lista_id = (select id from listas_precio where es_base and activa order by vigente_desde desc limit 1)
where pc.activo;

create or replace function fmt_ars(n numeric) returns text
language sql immutable as $$ select '$' || replace(to_char(round(n), 'FM999,999,999,990'), ',', '.') $$;

create view v_alertas with (security_invoker = on) as
select 'deuda_vencida'::text as tipo, 'alta'::text as severidad, s.distribuidor_id, s.distribuidor,
       'Deuda vencida de ' || fmt_ars(s.vencido) as mensaje
from v_saldos s where s.vencido > 0
union all
select 'limite_excedido', 'alta', s.distribuidor_id, s.distribuidor,
       'Saldo ' || fmt_ars(s.saldo) || ' supera el límite de crédito de ' || fmt_ars(s.limite_credito)
from v_saldos s where s.limite_credito > 0 and s.saldo > s.limite_credito
union all
select 'pago_por_confirmar', 'media', s.distribuidor_id, s.distribuidor,
       'Pagos informados por confirmar: ' || fmt_ars(s.pagos_por_confirmar)
from v_saldos s where s.pagos_por_confirmar > 0
union all
select 'stock_bajo', 'media', sd.distribuidor_id, sd.distribuidor,
       sd.producto || ': ' || sd.total || ' u. (cobertura ' || sd.dias_cobertura || ' días)'
from v_stock_detalle sd where sd.dias_cobertura is not null and sd.dias_cobertura < sd.cobertura_objetivo_dias / 2
union all
select 'pedido_solicitado', 'media', pe.distribuidor_id, d.razon_social,
       'Pedido #' || pe.numero || ' solicitado el ' || to_char(pe.fecha, 'DD/MM')
from pedidos pe join distribuidores d on d.id = pe.distribuidor_id where pe.estado = 'solicitado'
union all
select 'referido_sin_gestion', 'media', r.distribuidor_id, d.razon_social,
       'Referido "' || r.nombre || '" sin avance hace ' || (current_date - r.fecha_ultimo_estado::date) || ' días'
from referidos r join distribuidores d on d.id = r.distribuidor_id
where r.estado in ('nuevo','contactado') and r.fecha_ultimo_estado < now() - interval '7 days'
union all
select 'revision_pendiente', 'baja', x.distribuidor_id, d.razon_social, x.msg
from (select distribuidor_id, 'Conteo de stock del ' || to_char(fecha,'DD/MM') || ' por aprobar' as msg from conteos where estado = 'pendiente'
      union all
      select distribuidor_id, 'Devolución del ' || to_char(fecha,'DD/MM') || ' por aprobar' from devoluciones where estado = 'pendiente') x
join distribuidores d on d.id = x.distribuidor_id
union all
select 'conteo_vencido', 'baja', d.id, d.razon_social,
       'Sin conteo físico aprobado en los últimos 30 días'
from distribuidores d
where d.activo
  and exists (select 1 from movimientos_stock m where m.distribuidor_id = d.id)
  and not exists (select 1 from conteos c where c.distribuidor_id = d.id and c.estado = 'aprobado' and c.fecha >= current_date - 30)
union all
select 'campana_por_vencer', 'baja', null::uuid, null::text,
       'La campaña "' || nombre || '" vence el ' || to_char(hasta, 'DD/MM')
from campanas where activa and hasta between current_date and current_date + 7;

-- =====================================================================
-- SEGURIDAD: ROW LEVEL SECURITY
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'listas_precio','distribuidores','perfiles','productos','lista_precio_items','historial_precios',
    'campanas','campana_productos','campana_distribuidores','pedidos','pedido_items','referidos','clientes',
    'ventas','venta_items','devoluciones','devolucion_items','conteos','conteo_items','movimientos_stock',
    'pagos','cc_movimientos','competidores','productos_competencia','relevamientos_precio','objetivos','actividades']
  loop
    execute format('alter table %I enable row level security', t);
    -- equipo interno (admin + vendedores): acceso completo, salvo perfiles
    if t <> 'perfiles' then
      execute format('create policy interno_todo on %I for all to authenticated using (es_interno()) with check (es_interno())', t);
    end if;
  end loop;
end $$;

-- Libros contables: solo se escriben vía funciones/triggers
drop policy interno_todo on movimientos_stock;
create policy interno_lee on movimientos_stock for select to authenticated using (es_interno());
drop policy interno_todo on cc_movimientos;
create policy interno_lee on cc_movimientos for select to authenticated using (es_interno());
create policy interno_ajuste on cc_movimientos for insert to authenticated with check (es_interno() and tipo = 'ajuste');

-- Perfiles
create policy perfil_propio  on perfiles for select to authenticated using (id = auth.uid() or es_interno());
create policy perfil_admin   on perfiles for update to authenticated using (es_admin()) with check (es_admin());

-- Portal del distribuidor: solo ve y carga lo suyo
create policy dist_lee on distribuidores for select to authenticated using (id = mi_distribuidor());
create policy dist_lee on productos      for select to authenticated using (mi_distribuidor() is not null and activo);
create policy dist_lee on listas_precio  for select to authenticated
  using (id = (select lista_precio_id from distribuidores where id = mi_distribuidor()));
create policy dist_lee on lista_precio_items for select to authenticated
  using (lista_id = (select lista_precio_id from distribuidores where id = mi_distribuidor()));

create policy dist_lee on campanas for select to authenticated
  using (mi_distribuidor() is not null and activa and hasta >= current_date
         and (todos_distribuidores or exists (select 1 from campana_distribuidores cd where cd.campana_id = campanas.id and cd.distribuidor_id = mi_distribuidor())));
create policy dist_lee on campana_productos for select to authenticated using (mi_distribuidor() is not null);
create policy dist_lee on campana_distribuidores for select to authenticated using (distribuidor_id = mi_distribuidor());

create policy dist_lee   on pedidos for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea  on pedidos for insert to authenticated with check (distribuidor_id = mi_distribuidor() and estado = 'solicitado');
create policy dist_lee   on pedido_items for select to authenticated
  using (exists (select 1 from pedidos p where p.id = pedido_id and p.distribuidor_id = mi_distribuidor()));
create policy dist_crea  on pedido_items for insert to authenticated
  with check (exists (select 1 from pedidos p where p.id = pedido_id and p.distribuidor_id = mi_distribuidor() and p.estado = 'solicitado'));

create policy dist_lee on movimientos_stock for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_lee on cc_movimientos    for select to authenticated using (distribuidor_id = mi_distribuidor());

create policy dist_lee  on ventas for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on ventas for insert to authenticated with check (distribuidor_id = mi_distribuidor() and not anulada);
create policy dist_lee  on venta_items for select to authenticated
  using (exists (select 1 from ventas v where v.id = venta_id and v.distribuidor_id = mi_distribuidor()));
create policy dist_crea on venta_items for insert to authenticated
  with check (exists (select 1 from ventas v where v.id = venta_id and v.distribuidor_id = mi_distribuidor() and v.created_at > now() - interval '1 hour'));

create policy dist_lee  on devoluciones for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on devoluciones for insert to authenticated with check (distribuidor_id = mi_distribuidor());
create policy dist_lee  on devolucion_items for select to authenticated
  using (exists (select 1 from devoluciones x where x.id = devolucion_id and x.distribuidor_id = mi_distribuidor()));
create policy dist_crea on devolucion_items for insert to authenticated
  with check (exists (select 1 from devoluciones x where x.id = devolucion_id and x.distribuidor_id = mi_distribuidor() and x.estado = 'pendiente'));

create policy dist_lee  on conteos for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on conteos for insert to authenticated with check (distribuidor_id = mi_distribuidor());
create policy dist_lee  on conteo_items for select to authenticated
  using (exists (select 1 from conteos x where x.id = conteo_id and x.distribuidor_id = mi_distribuidor()));
create policy dist_crea on conteo_items for insert to authenticated
  with check (exists (select 1 from conteos x where x.id = conteo_id and x.distribuidor_id = mi_distribuidor() and x.estado = 'pendiente'));

create policy dist_lee  on pagos for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on pagos for insert to authenticated with check (distribuidor_id = mi_distribuidor());

create policy dist_lee   on clientes for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea  on clientes for insert to authenticated with check (distribuidor_id = mi_distribuidor());
create policy dist_edita on clientes for update to authenticated using (distribuidor_id = mi_distribuidor()) with check (distribuidor_id = mi_distribuidor());

create policy dist_lee   on referidos for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_edita on referidos for update to authenticated using (distribuidor_id = mi_distribuidor()) with check (distribuidor_id = mi_distribuidor());

create policy dist_lee  on competidores          for select to authenticated using (mi_distribuidor() is not null);
create policy dist_lee  on productos_competencia for select to authenticated using (mi_distribuidor() is not null);
create policy dist_lee  on relevamientos_precio  for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on relevamientos_precio  for insert to authenticated with check (distribuidor_id = mi_distribuidor());

create policy dist_lee  on objetivos   for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_lee  on actividades for select to authenticated using (distribuidor_id = mi_distribuidor());
create policy dist_crea on actividades for insert to authenticated with check (distribuidor_id = mi_distribuidor());

-- Nada para usuarios anónimos
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, authenticated, public;
grant execute on function entregar_pedido(uuid, date, text), anular_venta(uuid), aprobar_devolucion(uuid),
  aprobar_conteo(uuid), ajustar_stock(uuid, uuid, modalidad_stock, int, text),
  crear_pedido(uuid, modalidad_stock, date, text, jsonb), registrar_venta(uuid, uuid, date, text, text, jsonb),
  crear_devolucion(uuid, date, text, jsonb), crear_conteo(uuid, date, text, jsonb), aumentar_lista(uuid, numeric, numeric),
  mi_rol(), es_interno(), es_admin(), mi_distribuidor(), puede_operar(), fmt_ars(numeric) to authenticated;
