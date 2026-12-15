-- =====================================================================
-- 0004 — Proveedores (fasoneros), depósitos, insumos y producción
--  * Proveedores con cuenta corriente propia (importe > 0 = les debemos).
--  * Depósitos: propios o en un proveedor. Guardan productos terminados
--    e insumos (vino, botellas, etiquetas, tapones...). El stock es la suma
--    de movimientos_deposito; solo lo escriben funciones.
--  * Recetas por producto y producción (fasón) con insumos editables.
--  * Entrega de pedidos descontando de un depósito (opcional).
-- Solo equipo interno: los distribuidores no ven nada de esto.
-- Migración aditiva: compatible con la versión anterior de la app.
-- =====================================================================

create type tipo_deposito     as enum ('propio','proveedor');
create type categoria_insumo  as enum ('vino','botella','etiqueta','contraetiqueta','tapon','tapa','capsula','caja','otro');
create type tipo_mov_deposito as enum ('ingreso','produccion','consumo','traslado','entrega_pedido','ajuste','anulacion');
create type tipo_cc_proveedor as enum ('factura','nota_credito','pago','ajuste');

-- ---------------------------------------------------------------------
-- MAESTROS
-- ---------------------------------------------------------------------
create table proveedores (
  id           uuid primary key default gen_random_uuid(),
  razon_social text not null,
  cuit         text unique,
  rubro        text,                      -- fasón, vidrio, imprenta, corchos...
  contacto     text,
  telefono     text,
  email        text,
  direccion    text,
  dias_pago    int not null default 30 check (dias_pago >= 0),
  notas        text,
  activo       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table depositos (
  id           uuid primary key default gen_random_uuid(),
  nombre       text not null,
  tipo         tipo_deposito not null default 'propio',
  proveedor_id uuid references proveedores(id),
  direccion    text,
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  check ((tipo = 'proveedor') = (proveedor_id is not null))
);

create table insumos (
  id           uuid primary key default gen_random_uuid(),
  codigo       text not null unique,
  nombre       text not null,
  categoria    categoria_insumo not null default 'otro',
  unidad       text not null default 'u' check (unidad in ('u','L','kg','m')),
  marca        text,                      -- Traje Negro, Brizz... (o vacío si es genérico)
  stock_minimo numeric(14,3) not null default 0 check (stock_minimo >= 0),
  notas        text,
  activo       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Cuánto insumo lleva UNA unidad de producto
create table recetas (
  producto_id uuid not null references productos(id) on delete cascade,
  insumo_id   uuid not null references insumos(id),
  cantidad    numeric(14,4) not null check (cantidad > 0),
  primary key (producto_id, insumo_id)
);

-- ---------------------------------------------------------------------
-- COSTO DE INSUMOS Y RECETAS
-- Cada cambio de costo de un insumo queda fechado. El costo de la receta
-- (cantidad × costo vigente) se puede pasar a costo_componentes del
-- producto, y así alimenta margen y ROI de Estadísticas.
-- ---------------------------------------------------------------------
create table historial_costos_insumos (
  insumo_id     uuid not null references insumos(id) on delete cascade,
  vigente_desde date not null default current_date,
  costo         numeric(14,4) not null check (costo >= 0),   -- por unidad del insumo (u, L, kg)
  created_at    timestamptz not null default now(),
  primary key (insumo_id, vigente_desde)
);

create or replace function costo_insumo_a_fecha(p_ins uuid, p_fecha date) returns numeric
language plpgsql stable security definer set search_path = public as $$
begin
  if not puede_operar() then return null; end if;
  return coalesce(
    (select costo from historial_costos_insumos where insumo_id = p_ins and vigente_desde <= p_fecha order by vigente_desde desc limit 1),
    (select costo from historial_costos_insumos where insumo_id = p_ins order by vigente_desde limit 1));
end $$;

-- Reemplaza los componentes "Receta · ..." del costo del producto por los de su receta actual.
-- Los demás componentes (fasón, flete, impuestos...) se conservan.
create or replace function aplicar_costo_receta(p_prod uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare v_total numeric; v_sin_costo text;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if not exists (select 1 from recetas where producto_id = p_prod) then
    raise exception 'El producto no tiene receta.';
  end if;
  select string_agg(i.nombre, ', ') into v_sin_costo
  from recetas r join insumos i on i.id = r.insumo_id
  where r.producto_id = p_prod and costo_insumo_a_fecha(r.insumo_id, current_date) is null;
  if v_sin_costo is not null then
    raise exception 'Faltan cargar costos de: %', v_sin_costo;
  end if;
  delete from costo_componentes where producto_id = p_prod and concepto like 'Receta · %';
  insert into costo_componentes (producto_id, concepto, importe, orden)
  select p_prod, 'Receta · ' || i.nombre || ' (' || trim_scale(r.cantidad) || ' ' || i.unidad || ')',
         round(r.cantidad * costo_insumo_a_fecha(r.insumo_id, current_date), 2),
         row_number() over (order by i.categoria, i.nombre)
  from recetas r join insumos i on i.id = r.insumo_id
  where r.producto_id = p_prod;
  select sum(importe) into v_total from costo_componentes where producto_id = p_prod;
  return v_total;
end $$;

-- ---------------------------------------------------------------------
-- STOCK EN DEPÓSITOS
-- ---------------------------------------------------------------------
create table producciones (
  id           uuid primary key default gen_random_uuid(),
  numero       int generated always as identity,
  fecha        date not null default current_date,
  deposito_id  uuid not null references depositos(id),
  producto_id  uuid not null references productos(id),
  cantidad     int not null check (cantidad > 0),
  notas        text,
  anulada      boolean not null default false,
  created_by   uuid,
  created_at   timestamptz not null default now()
);
create table produccion_insumos (
  produccion_id uuid not null references producciones(id) on delete cascade,
  insumo_id     uuid not null references insumos(id),
  cantidad      numeric(14,3) not null check (cantidad > 0),
  primary key (produccion_id, insumo_id)
);

create table traslados (
  id          uuid primary key default gen_random_uuid(),
  numero      int generated always as identity,
  fecha       date not null default current_date,
  origen_id   uuid not null references depositos(id),
  destino_id  uuid not null references depositos(id),
  notas       text,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  check (origen_id <> destino_id)
);

create table movimientos_deposito (
  id            uuid primary key default gen_random_uuid(),
  deposito_id   uuid not null references depositos(id),
  fecha         date not null default current_date,
  producto_id   uuid references productos(id),
  insumo_id     uuid references insumos(id),
  cantidad      numeric(14,3) not null check (cantidad <> 0),
  tipo          tipo_mov_deposito not null,
  proveedor_id  uuid references proveedores(id),   -- de quién vino un ingreso
  comprobante   text,
  produccion_id uuid references producciones(id),
  traslado_id   uuid references traslados(id),
  pedido_id     uuid references pedidos(id),
  nota          text,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  check (num_nonnulls(producto_id, insumo_id) = 1)
);
create index on movimientos_deposito (deposito_id, producto_id);
create index on movimientos_deposito (deposito_id, insumo_id);

-- Desde qué depósito salió un pedido (opcional)
alter table pedidos add column if not exists deposito_id uuid references depositos(id);

-- ---------------------------------------------------------------------
-- CUENTA CORRIENTE CON PROVEEDORES (importe > 0 = les debemos; < 0 = pagado / a favor nuestro)
-- ---------------------------------------------------------------------
create table pagos_proveedores (
  id                 uuid primary key default gen_random_uuid(),
  proveedor_id       uuid not null references proveedores(id),
  fecha              date not null default current_date,
  importe            numeric(14,2) not null check (importe > 0),
  medio              medio_pago not null default 'transferencia',
  numero             text,
  banco              text,
  fecha_acreditacion date,               -- vencimiento del cheque / eCheq
  notas              text,
  created_by         uuid,
  created_at         timestamptz not null default now()
);

create table cc_proveedores (
  id           uuid primary key default gen_random_uuid(),
  proveedor_id uuid not null references proveedores(id),
  fecha        date not null default current_date,
  tipo         tipo_cc_proveedor not null,
  importe      numeric(14,2) not null check (importe <> 0),
  vencimiento  date,
  comprobante  text,
  descripcion  text,
  pago_id      uuid references pagos_proveedores(id),
  created_by   uuid,
  created_at   timestamptz not null default now()
);
create index on cc_proveedores (proveedor_id, fecha);

-- ---------------------------------------------------------------------
-- LÓGICA
-- ---------------------------------------------------------------------
-- Cada proveedor nuevo tiene su depósito ("lo nuestro que está en el proveedor")
create or replace function despues_proveedor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into depositos (nombre, tipo, proveedor_id) values ('En ' || new.razon_social, 'proveedor', new.id);
  return new;
end $$;
create trigger t_despues_proveedor after insert on proveedores
  for each row execute function despues_proveedor();

create or replace function stock_deposito(p_dep uuid, p_prod uuid, p_ins uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cantidad), 0) from movimientos_deposito
  where deposito_id = p_dep
    and producto_id is not distinct from p_prod
    and insumo_id   is not distinct from p_ins
$$;

-- Falla si algo del depósito quedó en negativo (se llama después de registrar salidas)
create or replace function verificar_stock_deposito(p_dep uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select coalesce(p.nombre, i.nombre) as item, coalesce(i.unidad, 'u') as unidad, d.nombre as deposito,
         -sum(m.cantidad) as faltan
    into r
  from movimientos_deposito m
  join depositos d on d.id = m.deposito_id
  left join productos p on p.id = m.producto_id
  left join insumos i on i.id = m.insumo_id
  where m.deposito_id = p_dep
  group by m.producto_id, m.insumo_id, p.nombre, i.nombre, i.unidad, d.nombre
  having sum(m.cantidad) < 0
  limit 1;
  if found then
    raise exception 'Stock insuficiente de % en %: faltan % %', r.item, r.deposito, trim_scale(r.faltan), r.unidad;
  end if;
end $$;

-- Renglones jsonb: [{"producto_id": "...", "cantidad": 10}, {"insumo_id": "...", "cantidad": 2.5}]
create or replace function renglones_deposito(p_items jsonb)
returns table (producto_id uuid, insumo_id uuid, cantidad numeric)
language plpgsql immutable as $$
begin
  return query
  select nullif(x->>'producto_id', '')::uuid, nullif(x->>'insumo_id', '')::uuid, sum((x->>'cantidad')::numeric)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
  where coalesce((x->>'cantidad')::numeric, 0) <> 0
  group by 1, 2;
  if exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
             where num_nonnulls(nullif(x->>'producto_id', ''), nullif(x->>'insumo_id', '')) <> 1) then
    raise exception 'Cada renglón debe ser un producto o un insumo.';
  end if;
end $$;

-- Ingreso (compra / recepción) o ajuste manual en un depósito
create or replace function mover_deposito(
  p_dep uuid, p_tipo text, p_fecha date, p_items jsonb,
  p_nota text default null, p_comprobante text default null, p_proveedor uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('ingreso', 'ajuste') then raise exception 'Tipo de movimiento inválido'; end if;
  if not exists (select 1 from renglones_deposito(p_items)) then raise exception 'Cargá al menos un renglón con cantidad.'; end if;
  if p_tipo = 'ingreso' and exists (select 1 from renglones_deposito(p_items) r where r.cantidad < 0) then
    raise exception 'En un ingreso las cantidades deben ser positivas.';
  end if;
  if p_tipo = 'ajuste' and nullif(trim(p_nota), '') is null then
    raise exception 'Indicá el motivo del ajuste.';
  end if;
  insert into movimientos_deposito (deposito_id, fecha, producto_id, insumo_id, cantidad, tipo, proveedor_id, comprobante, nota, created_by)
  select p_dep, coalesce(p_fecha, current_date), r.producto_id, r.insumo_id, r.cantidad, p_tipo::tipo_mov_deposito,
         p_proveedor, nullif(trim(p_comprobante), ''), nullif(trim(p_nota), ''), auth.uid()
  from renglones_deposito(p_items) r;
  perform verificar_stock_deposito(p_dep);
end $$;

create or replace function trasladar(p_origen uuid, p_destino uuid, p_fecha date, p_items jsonb, p_nota text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  if p_origen = p_destino then raise exception 'El origen y el destino deben ser distintos.'; end if;
  if not exists (select 1 from renglones_deposito(p_items)) then raise exception 'Cargá al menos un renglón con cantidad.'; end if;
  if exists (select 1 from renglones_deposito(p_items) r where r.cantidad < 0) then
    raise exception 'Las cantidades a trasladar deben ser positivas.';
  end if;
  insert into traslados (fecha, origen_id, destino_id, notas, created_by)
  values (coalesce(p_fecha, current_date), p_origen, p_destino, nullif(trim(p_nota), ''), auth.uid())
  returning id into v_id;
  insert into movimientos_deposito (deposito_id, fecha, producto_id, insumo_id, cantidad, tipo, traslado_id, nota, created_by)
  select d.dep, coalesce(p_fecha, current_date), r.producto_id, r.insumo_id, r.cantidad * d.signo, 'traslado', v_id, nullif(trim(p_nota), ''), auth.uid()
  from renglones_deposito(p_items) r
  cross join (values (p_origen, -1), (p_destino, 1)) as d(dep, signo);
  perform verificar_stock_deposito(p_origen);
  return v_id;
end $$;

-- Producción / fasón: consume insumos (receta propuesta, editable) y suma producto terminado
create or replace function registrar_produccion(
  p_dep uuid, p_producto uuid, p_cantidad int, p_fecha date,
  p_insumos jsonb default null,   -- [{"insumo_id": "...", "cantidad": 450}]; null = según receta
  p_nota text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_fecha date := coalesce(p_fecha, current_date);
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  if coalesce(p_cantidad, 0) <= 0 then raise exception 'La cantidad a producir debe ser mayor a cero.'; end if;

  insert into producciones (fecha, deposito_id, producto_id, cantidad, notas, created_by)
  values (v_fecha, p_dep, p_producto, p_cantidad, nullif(trim(p_nota), ''), auth.uid())
  returning id into v_id;

  if p_insumos is null then
    insert into produccion_insumos (produccion_id, insumo_id, cantidad)
    select v_id, insumo_id, round(cantidad * p_cantidad, 3) from recetas where producto_id = p_producto;
  else
    insert into produccion_insumos (produccion_id, insumo_id, cantidad)
    select v_id, (x->>'insumo_id')::uuid, sum((x->>'cantidad')::numeric)
    from jsonb_array_elements(p_insumos) x
    where coalesce((x->>'cantidad')::numeric, 0) > 0
    group by 2;
  end if;

  insert into movimientos_deposito (deposito_id, fecha, insumo_id, cantidad, tipo, produccion_id, created_by)
  select p_dep, v_fecha, insumo_id, -cantidad, 'consumo', v_id, auth.uid()
  from produccion_insumos where produccion_id = v_id;

  insert into movimientos_deposito (deposito_id, fecha, producto_id, cantidad, tipo, produccion_id, created_by)
  values (p_dep, v_fecha, p_producto, p_cantidad, 'produccion', v_id, auth.uid());

  perform verificar_stock_deposito(p_dep);
  return v_id;
end $$;

create or replace function anular_produccion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pr producciones%rowtype;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into pr from producciones where id = p_id for update;
  if not found then raise exception 'Producción inexistente'; end if;
  if pr.anulada then raise exception 'La producción ya está anulada.'; end if;
  update producciones set anulada = true where id = p_id;
  insert into movimientos_deposito (deposito_id, fecha, producto_id, insumo_id, cantidad, tipo, produccion_id, nota, created_by)
  select deposito_id, current_date, producto_id, insumo_id, -cantidad, 'anulacion', p_id, 'Anulación producción #' || pr.numero, auth.uid()
  from movimientos_deposito where produccion_id = p_id and tipo in ('produccion', 'consumo');
  perform verificar_stock_deposito(pr.deposito_id);
end $$;

-- Entregar un pedido descontando la mercadería (incluidas bonificadas) de un depósito
create or replace function entregar_pedido_desde(p_pedido uuid, p_fecha date, p_nro_factura text, p_deposito uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_fecha date := coalesce(p_fecha, current_date); v_numero int;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  if p_deposito is null then
    perform entregar_pedido(p_pedido, v_fecha, p_nro_factura);
    return;
  end if;
  update pedidos set deposito_id = p_deposito where id = p_pedido returning numero into v_numero;
  perform entregar_pedido(p_pedido, v_fecha, p_nro_factura);
  insert into movimientos_deposito (deposito_id, fecha, producto_id, cantidad, tipo, pedido_id, nota, created_by)
  select p_deposito, v_fecha, producto_id, -sum(cantidad + bonificadas), 'entrega_pedido', p_pedido, 'Pedido #' || v_numero, auth.uid()
  from pedido_items where pedido_id = p_pedido group by producto_id;
  perform verificar_stock_deposito(p_deposito);
end $$;

-- ---------- Cuenta corriente con proveedores ----------
create or replace function antes_pago_proveedor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by := auth.uid();
  new.numero := nullif(trim(new.numero), '');
  new.banco  := nullif(trim(new.banco), '');
  if new.medio::text in ('cheque', 'echeq') then
    if new.numero is null then raise exception 'Para un cheque o eCheq indicá el número.'; end if;
    if new.fecha_acreditacion is null then raise exception 'Para un cheque o eCheq indicá la fecha de vencimiento (cobro).'; end if;
  end if;
  return new;
end $$;
create trigger t_antes_pago_proveedor before insert on pagos_proveedores
  for each row execute function antes_pago_proveedor();

create or replace function despues_pago_proveedor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into cc_proveedores (proveedor_id, fecha, tipo, importe, comprobante, descripcion, pago_id, created_by)
  values (new.proveedor_id, new.fecha, 'pago', -new.importe,
          etiqueta_medio(new.medio) || coalesce(' ' || new.numero, ''),
          'Pago ' || etiqueta_medio(new.medio)
            || coalesce(' — ' || new.banco, '')
            || coalesce(' — vence ' || to_char(new.fecha_acreditacion, 'DD/MM/YYYY'), ''),
          new.id, auth.uid());
  return new;
end $$;
create trigger t_despues_pago_proveedor after insert on pagos_proveedores
  for each row execute function despues_pago_proveedor();

create or replace function registrar_comprobante_proveedor(
  p_prov uuid, p_tipo tipo_cc_proveedor, p_fecha date, p_numero text, p_importe numeric,
  p_vencimiento date default null, p_descripcion text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_dias int; v_id uuid; v_nro text := nullif(trim(p_numero), '');
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('factura', 'nota_credito') then raise exception 'Solo se pueden cargar facturas o notas de crédito.'; end if;
  if coalesce(p_importe, 0) <= 0 then raise exception 'El importe debe ser mayor a cero.'; end if;
  if v_nro is null then raise exception 'Indicá el número de comprobante.'; end if;
  select dias_pago into v_dias from proveedores where id = p_prov;
  if not found then raise exception 'Proveedor inexistente'; end if;
  if exists (select 1 from cc_proveedores where proveedor_id = p_prov and tipo = p_tipo and comprobante = v_nro) then
    raise exception 'Ya existe % % de este proveedor.',
      case p_tipo when 'factura' then 'la factura' else 'la nota de crédito' end, v_nro;
  end if;
  p_fecha := coalesce(p_fecha, current_date);
  if p_tipo = 'factura' and p_vencimiento is not null and p_vencimiento < p_fecha then
    raise exception 'El vencimiento no puede ser anterior a la fecha de la factura.';
  end if;
  insert into cc_proveedores (proveedor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, created_by)
  values (p_prov, p_fecha, p_tipo,
          case p_tipo when 'factura' then p_importe else -p_importe end,
          case p_tipo when 'factura' then coalesce(p_vencimiento, p_fecha + v_dias) end,
          v_nro, nullif(trim(p_descripcion), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- VISTAS
-- ---------------------------------------------------------------------
create view v_saldos_proveedores with (security_invoker = on) as
select p.id as proveedor_id, p.razon_social as proveedor, p.rubro, p.dias_pago, p.activo,
       coalesce(sum(c.importe), 0) as saldo,
       greatest(0,
         coalesce(sum(c.importe) filter (where c.importe > 0 and coalesce(c.vencimiento, c.fecha) < current_date), 0)
       + coalesce(sum(c.importe) filter (where c.importe < 0), 0)) as vencido,
       max(c.fecha) filter (where c.tipo = 'pago') as ultimo_pago
from proveedores p
left join cc_proveedores c on c.proveedor_id = p.id
group by p.id;

create view v_facturas_proveedores with (security_invoker = on) as
with deb as (
  select c.id, c.proveedor_id, c.fecha, c.tipo, c.comprobante, c.descripcion, c.importe,
         coalesce(c.vencimiento, c.fecha) as vencimiento,
         sum(c.importe) over (partition by c.proveedor_id
                              order by coalesce(c.vencimiento, c.fecha), c.fecha, c.created_at, c.id) as acumulado
  from cc_proveedores c where c.importe > 0
),
cre as (
  select proveedor_id, -sum(importe) as creditos from cc_proveedores where importe < 0 group by proveedor_id
),
x as (
  select deb.*, least(deb.importe, greatest(0, coalesce(cre.creditos, 0) - (deb.acumulado - deb.importe))) as cancelado
  from deb left join cre on cre.proveedor_id = deb.proveedor_id
)
select x.id, x.proveedor_id, p.razon_social as proveedor, x.fecha, x.tipo, x.comprobante, x.descripcion,
       x.vencimiento, x.importe, x.cancelado, x.importe - x.cancelado as pendiente,
       case
         when x.importe - x.cancelado <= 0 then 'pagada'
         when x.vencimiento < current_date then 'vencida'
         when x.cancelado > 0 then 'parcial'
         else 'pendiente'
       end as estado,
       case when x.importe - x.cancelado > 0 and x.vencimiento < current_date then current_date - x.vencimiento end as dias_vencida
from x join proveedores p on p.id = x.proveedor_id;

-- Stock por depósito (productos terminados e insumos)
create view v_stock_depositos with (security_invoker = on) as
select m.deposito_id, d.nombre as deposito, d.tipo as tipo_deposito, d.proveedor_id,
       case when m.producto_id is not null then 'producto' else 'insumo' end as clase,
       m.producto_id, m.insumo_id,
       coalesce(p.sku, i.codigo) as codigo, coalesce(p.nombre, i.nombre) as nombre,
       coalesce(p.marca, i.marca) as marca, i.categoria, coalesce(i.unidad, 'u') as unidad,
       sum(m.cantidad) as cantidad, max(m.fecha) as ultimo_movimiento
from movimientos_deposito m
join depositos d on d.id = m.deposito_id
left join productos p on p.id = m.producto_id
left join insumos i on i.id = m.insumo_id
group by m.deposito_id, d.nombre, d.tipo, d.proveedor_id, m.producto_id, m.insumo_id,
         p.sku, i.codigo, p.nombre, i.nombre, p.marca, i.marca, i.categoria, i.unidad
having sum(m.cantidad) <> 0;

-- Stock total de cada insumo y alerta de mínimo
create view v_stock_insumos with (security_invoker = on) as
select i.id as insumo_id, i.codigo, i.nombre, i.categoria, i.unidad, i.marca, i.stock_minimo, i.activo,
       coalesce(sum(m.cantidad), 0) as stock,
       coalesce(sum(m.cantidad), 0) < i.stock_minimo as bajo_minimo,
       costo_insumo_a_fecha(i.id, current_date) as costo,
       round(coalesce(sum(m.cantidad), 0) * costo_insumo_a_fecha(i.id, current_date), 2) as valor
from insumos i
left join movimientos_deposito m on m.insumo_id = i.id
group by i.id;

-- Costo de cada renglón de receta y total por producto
create view v_costo_recetas with (security_invoker = on) as
select r.producto_id, p.sku, p.nombre as producto, p.marca,
       r.insumo_id, i.codigo, i.nombre as insumo, i.categoria, i.unidad, r.cantidad,
       costo_insumo_a_fecha(r.insumo_id, current_date) as costo_unitario,
       round(r.cantidad * costo_insumo_a_fecha(r.insumo_id, current_date), 2) as subtotal
from recetas r
join productos p on p.id = r.producto_id
join insumos i on i.id = r.insumo_id;

-- Producciones con su costo de insumos (al costo vigente a la fecha de producción)
create view v_producciones with (security_invoker = on) as
select pr.*, p.sku, p.nombre as producto, d.nombre as deposito, d.proveedor_id,
       c.costo_insumos, round(c.costo_insumos / pr.cantidad, 2) as costo_unitario, c.insumos_sin_costo
from producciones pr
join productos p on p.id = pr.producto_id
join depositos d on d.id = pr.deposito_id
left join lateral (
  select round(sum(pi.cantidad * costo_insumo_a_fecha(pi.insumo_id, pr.fecha)), 2) as costo_insumos,
         count(*) filter (where costo_insumo_a_fecha(pi.insumo_id, pr.fecha) is null)::int as insumos_sin_costo
  from produccion_insumos pi where pi.produccion_id = pr.id
) c on true;

-- ---------------------------------------------------------------------
-- SEGURIDAD: solo equipo interno
-- ---------------------------------------------------------------------
alter table proveedores          enable row level security;
alter table depositos            enable row level security;
alter table insumos              enable row level security;
alter table recetas              enable row level security;
alter table producciones         enable row level security;
alter table produccion_insumos   enable row level security;
alter table traslados            enable row level security;
alter table movimientos_deposito enable row level security;
alter table pagos_proveedores    enable row level security;
alter table cc_proveedores       enable row level security;
alter table historial_costos_insumos enable row level security;

-- Maestros: el equipo interno los administra
create policy interno_todo on proveedores for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on depositos   for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on insumos     for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on recetas     for all to authenticated using (es_interno()) with check (es_interno());
create policy interno_todo on historial_costos_insumos for all to authenticated using (es_interno()) with check (es_interno());

-- Libros: solo lectura; se escriben vía funciones/triggers
create policy interno_lee on producciones         for select to authenticated using (es_interno());
create policy interno_lee on produccion_insumos   for select to authenticated using (es_interno());
create policy interno_lee on traslados            for select to authenticated using (es_interno());
create policy interno_lee on movimientos_deposito for select to authenticated using (es_interno());
create policy interno_lee on cc_proveedores       for select to authenticated using (es_interno());
create policy interno_ajuste on cc_proveedores    for insert to authenticated with check (es_interno() and tipo = 'ajuste');
-- Pagos a proveedores: se cargan y se leen; no se editan (un error se corrige con un ajuste)
create policy interno_lee  on pagos_proveedores for select to authenticated using (es_interno());
create policy interno_crea on pagos_proveedores for insert to authenticated with check (es_interno());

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
  costo_insumo_a_fecha(uuid, date), aplicar_costo_receta(uuid)
  to authenticated;
