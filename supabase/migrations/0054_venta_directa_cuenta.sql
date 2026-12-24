-- 0054: venta directa con cuenta del cliente, conceptos en la factura y participación del distribuidor.
-- Aprobado por Javier (24/12/2026: A 1+2, B 2 con % por caso que puede ser 0, C lista por cliente, D gratis desde
-- un monto + conceptos libres en la factura, E contado). Aditiva: tablas y columnas nuevas; funciones reemplazadas
-- con la misma firma (salvo las nuevas).
--
-- 1. Cuenta directa: un cliente al que la bodega le vende directo tiene una cuenta = un revendedor directo (0011)
--    con distribuidores.cliente_id = el cliente. Reutiliza pedidos, facturas, cuenta corriente, pagos y cheques.
--    cuenta_directa(cliente, lista) la busca, la enlaza por CUIT o la crea (contado: dias_pago de la configuración).
-- 2. confirmar_venta_directa(pedido_cliente, p): la bodega confirma una venta directa derivada eligiendo lista,
--    depósito, cantidades (aceptar una parte, como 0053) y el % para el distribuidor del cliente; crea el pedido de
--    la bodega con enviar_pedido() (precio = lista de la cuenta, lo resuelve la base) enlazado por
--    pedidos.pedido_cliente_id y suma el flete automático según la configuración. El pedido del cliente sigue al
--    pedido de la bodega: entregado cuando se entrega, rechazado si se anula (trigger).
-- 3. Conceptos en la factura: pedido_cargos (flete, embalaje, urgente, otro) en cualquier pedido en firme sin
--    facturar; facturar_pedido() factura renglones + conceptos.
-- 4. Participación: al facturar un pedido de venta directa con % > 0 se acredita una nota de crédito
--    (PART-<pedido>) en la cuenta del distribuidor del cliente, sobre los renglones (sin conceptos).
-- 5. Portal: mi_cuenta_directa() e informar_pago_cliente() para el cliente con cuenta directa.

-- ---------------------------------------------------------------------
create table if not exists config_venta_directa (
  id                 boolean primary key default true check (id),
  pct_distribuidor   numeric(5,2) not null default 0 check (pct_distribuidor between 0 and 100),
  flete_importe      numeric(14,2) not null default 0 check (flete_importe >= 0),
  flete_gratis_desde numeric(14,2) check (flete_gratis_desde >= 0),
  dias_pago          int not null default 0 check (dias_pago >= 0),
  updated_at         timestamptz not null default now()
);
insert into config_venta_directa (id) values (true) on conflict do nothing;
alter table config_venta_directa enable row level security;
create policy interno_lee on config_venta_directa for select to authenticated using (es_interno());
create policy admin_cambia on config_venta_directa for update to authenticated using (es_admin()) with check (es_admin());
grant select, update on config_venta_directa to authenticated;
comment on table config_venta_directa is 'Valores por defecto de la venta directa: % del distribuidor, flete y días de pago (0054)';

alter table distribuidores add column if not exists cliente_id uuid references clientes(id);
create unique index if not exists distribuidores_cliente_uidx on distribuidores (cliente_id) where cliente_id is not null;
do $$ begin
  alter table distribuidores add constraint distribuidores_cliente_directo check (cliente_id is null or tipo = 'revendedor_directo');
exception when duplicate_object then null; end $$;
comment on column distribuidores.cliente_id is 'Cuenta directa: el cliente de la red al que la bodega le vende directo (0054)';

alter table pedidos add column if not exists pedido_cliente_id uuid references pedidos_cliente(id);
create index if not exists pedidos_pedido_cliente_idx on pedidos (pedido_cliente_id);
alter table pedidos_cliente add column if not exists pct_distribuidor numeric(5,2) check (pct_distribuidor between 0 and 100);
comment on column pedidos_cliente.pct_distribuidor is 'Participación del distribuidor del cliente en la venta directa (0054)';

create table if not exists pedido_cargos (
  id         uuid primary key default gen_random_uuid(),
  pedido_id  uuid not null references pedidos(id) on delete cascade,
  tipo       text not null default 'otro' check (tipo in ('flete','embalaje','urgente','otro')),
  concepto   text not null check (trim(concepto) <> ''),
  importe    numeric(14,2) not null check (importe > 0),
  automatico boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists pedido_cargos_pedido_idx on pedido_cargos (pedido_id);
alter table pedido_cargos enable row level security;
create policy interno_lee on pedido_cargos for select to authenticated using (es_interno());
create policy dist_lee on pedido_cargos for select to authenticated
  using (exists (select 1 from pedidos pe where pe.id = pedido_id and pe.distribuidor_id = mi_distribuidor()));
grant select on pedido_cargos to authenticated;
comment on table pedido_cargos is 'Conceptos que se facturan con el pedido además de los productos: flete, embalaje, urgente… (0054)';

-- ---------------------------------------------------------------------
create or replace function cuenta_directa(p_cliente uuid, p_lista uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare c clientes%rowtype; d distribuidores%rowtype; v_cuit text; v_id uuid; v_dias int;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into c from clientes where id = p_cliente;
  if not found then raise exception 'Cliente inexistente'; end if;
  if p_lista is not null and not exists (select 1 from listas_precio where id = p_lista) then
    raise exception 'Lista de precios inexistente' using errcode = 'P0B54';
  end if;
  select * into d from distribuidores where cliente_id = p_cliente;
  if not found then
    v_cuit := nullif(regexp_replace(coalesce(c.cuit, ''), '\D', '', 'g'), '');
    if v_cuit is not null then
      select * into d from distribuidores where regexp_replace(coalesce(cuit, ''), '\D', '', 'g') = v_cuit;
      if found then
        if d.tipo <> 'revendedor_directo' then
          raise exception 'El CUIT de % ya es de un distribuidor (%): no puede tener cuenta directa con ese CUIT', c.razon_social, d.razon_social using errcode = 'P0B54';
        end if;
        if d.cliente_id is not null and d.cliente_id <> p_cliente then
          raise exception 'Ese CUIT ya es la cuenta directa de otro cliente' using errcode = 'P0B54';
        end if;
        update distribuidores set cliente_id = p_cliente where id = d.id;
      end if;
    end if;
  end if;
  if d.id is null then
    if p_lista is null then raise exception 'Elegí la lista de precios de la cuenta directa del cliente' using errcode = 'P0B54'; end if;
    select dias_pago into v_dias from config_venta_directa;
    insert into distribuidores (razon_social, nombre_fantasia, cuit, provincia, localidad, direccion, contacto, telefono, email,
                                lista_precio_id, vendedor_id, dias_pago, tipo, cliente_id, notas)
    select c.razon_social, c.nombre_fantasia, nullif(trim(c.cuit), ''), c.provincia, c.localidad, c.direccion, c.contacto, c.telefono, c.email,
           p_lista, di.vendedor_id, coalesce(v_dias, 0), 'revendedor_directo', p_cliente,
           'Cuenta directa del cliente ' || c.razon_social || ' (cliente de ' || di.razon_social || ')'
    from distribuidores di where di.id = c.distribuidor_id
    returning id into v_id;
    return v_id;
  end if;
  if not d.activo then raise exception 'La cuenta directa de % está inactiva', c.razon_social using errcode = 'P0B54'; end if;
  if p_lista is not null and p_lista is distinct from d.lista_precio_id then
    update distribuidores set lista_precio_id = p_lista where id = d.id;
  elsif d.lista_precio_id is null then
    raise exception 'Elegí la lista de precios de la cuenta directa del cliente' using errcode = 'P0B54';
  end if;
  return d.id;
end $$;

-- ---------------------------------------------------------------------
-- 0053 + 0054: una venta directa se confirma solo con confirmar_venta_directa
create or replace function confirmar_pedido_cliente(p_pedido uuid, p_precios jsonb default '[]')
returns void language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; i jsonb; it record; v_cant int; v_caja int; v_resto uuid; v_hay_resto boolean := false;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null and not p.directo)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'derivado' then raise exception 'Solo se confirma un pedido derivado (está %)', p.estado; end if;
  if p.directo and coalesce(current_setting('app.venta_directa', true), '') <> 'si' then
    raise exception 'Una venta directa se confirma eligiendo la lista y el depósito' using errcode = 'P0B54';
  end if;

  for i in select * from jsonb_array_elements(coalesce(p_precios, '[]')) loop
    if nullif(i->>'precio', '') is not null and (i->>'precio')::numeric < 0 then raise exception 'El precio no puede ser negativo'; end if;
    if nullif(i->>'cantidad', '') is null then continue; end if;
    select pi.*, coalesce(pr.unidades_por_caja, 1) as caja into it
    from pedido_cliente_items pi join productos pr on pr.id = pi.producto_id
    where pi.id = (i->>'item_id')::uuid and pi.pedido_id = p_pedido;
    if not found then raise exception 'Renglón inexistente'; end if;
    v_cant := (i->>'cantidad')::int;
    if v_cant < 0 or v_cant > it.cantidad then
      raise exception 'De % se puede aceptar entre 0 y % botellas', it.producto, it.cantidad using errcode = 'P0B53';
    end if;
    v_caja := it.caja;
    if v_caja > 1 and v_cant % v_caja <> 0 then
      raise exception 'De % se acepta por caja cerrada de % botellas', it.producto, v_caja using errcode = 'P0B53';
    end if;
    if v_cant < it.cantidad then
      if v_resto is null then
        insert into pedidos_cliente (cliente_id, distribuidor_id, observaciones, fecha_deseada, pedido_origen_id, creado_por)
        select p.cliente_id, c.distribuidor_id,
               'Resto del pedido #' || p.numero || ': no se pudo tomar todo.' || coalesce(' ' || p.observaciones, ''),
               p.fecha_deseada, p.id, auth.uid()
        from clientes c where c.id = p.cliente_id
        returning id into v_resto;
      end if;
      insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
      values (v_resto, it.producto_id, it.producto, it.sku, it.cantidad - v_cant, it.precio_referencia);
      if v_cant = 0 then
        delete from pedido_cliente_items where id = it.id;
      else
        update pedido_cliente_items set cantidad_pedida = coalesce(cantidad_pedida, cantidad), cantidad = v_cant where id = it.id;
      end if;
      v_hay_resto := true;
    end if;
  end loop;
  if v_hay_resto and not exists (select 1 from pedido_cliente_items where pedido_id = p_pedido) then
    raise exception 'Si no aceptás nada, rechazá el pedido con el motivo' using errcode = 'P0B53';
  end if;

  for i in select * from jsonb_array_elements(coalesce(p_precios, '[]')) loop
    if i ? 'precio' then
      update pedido_cliente_items set precio_final = nullif(i->>'precio', '')::numeric
      where id = (i->>'item_id')::uuid and pedido_id = p_pedido;
    end if;
  end loop;
  update pedido_cliente_items set precio_final = precio_referencia where pedido_id = p_pedido and precio_final is null;
  update pedidos_cliente set estado = 'confirmado', confirmado_en = now() where id = p_pedido;
end $$;

-- p: {lista_id, deposito_id, pct_distribuidor, items: [{item_id, cantidad}]}
create or replace function confirmar_venta_directa(p_pedido uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pc pedidos_cliente%rowtype; cfg config_venta_directa%rowtype; v_cuenta uuid; v_dep uuid := nullif(p->>'deposito_id', '')::uuid;
        v_pct numeric; v_items jsonb; v_r jsonb; v_con uuid; v_total numeric;
begin
  if not es_interno() then raise exception 'Solo la bodega confirma una venta directa'; end if;
  select * into pc from pedidos_cliente where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if not pc.directo or pc.estado <> 'derivado' then
    raise exception 'Solo se confirma una venta directa ya asignada a la bodega (está %)', pc.estado using errcode = 'P0B54';
  end if;
  if v_dep is null then raise exception 'Elegí el depósito desde el que sale' using errcode = 'P0B54'; end if;
  select * into cfg from config_venta_directa;
  v_pct := coalesce(nullif(p->>'pct_distribuidor', '')::numeric, cfg.pct_distribuidor, 0);
  if v_pct < 0 or v_pct > 100 then raise exception 'El %% del distribuidor va de 0 a 100' using errcode = 'P0B54'; end if;
  v_cuenta := cuenta_directa(pc.cliente_id, nullif(p->>'lista_id', '')::uuid);

  perform set_config('app.venta_directa', 'si', true);
  perform confirmar_pedido_cliente(p_pedido, (
    select coalesce(jsonb_agg(jsonb_build_object('item_id', i->>'item_id', 'cantidad', i->>'cantidad')), '[]')
    from jsonb_array_elements(coalesce(p->'items', '[]')) i));
  perform set_config('app.venta_directa', '', true);

  select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'cantidad', cantidad)) into v_items
  from pedido_cliente_items where pedido_id = p_pedido;
  v_r := enviar_pedido(jsonb_build_object(
    'distribuidor_id', v_cuenta, 'deposito_id', v_dep, 'items', v_items, 'entrega', 'envio',
    'fecha_necesidad', coalesce(pc.fecha_deseada, current_date + 7),
    'observaciones', 'Venta directa · pedido de cliente #' || pc.numero || coalesce(' · ' || pc.observaciones, '')));
  update pedidos set pedido_cliente_id = p_pedido
  where id in (nullif(v_r->>'con_stock', '')::uuid, nullif(v_r->>'sin_stock', '')::uuid);

  -- el precio final que ve el cliente es el de la lista de su cuenta, con campañas (lo puso la base)
  update pedido_cliente_items pci set precio_final = x.precio
  from (select producto_id, min(precio_unitario) as precio from pedido_items pi join pedidos pe on pe.id = pi.pedido_id
        where pe.pedido_cliente_id = p_pedido group by producto_id) x
  where pci.pedido_id = p_pedido and pci.producto_id = x.producto_id;
  update pedidos_cliente set pct_distribuidor = v_pct where id = p_pedido;

  v_con := nullif(v_r->>'con_stock', '')::uuid;
  if v_con is not null and cfg.flete_importe > 0 then
    select sum(subtotal) into v_total from pedido_items where pedido_id = v_con;
    if cfg.flete_gratis_desde is null or coalesce(v_total, 0) < cfg.flete_gratis_desde then
      insert into pedido_cargos (pedido_id, tipo, concepto, importe, automatico) values (v_con, 'flete', 'Flete', cfg.flete_importe, true);
    end if;
  end if;
  return v_r || jsonb_build_object('cuenta_id', v_cuenta);
end $$;

-- El pedido del cliente sigue al pedido de la bodega
create or replace function despues_pedido_venta_directa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pedido_cliente_id is null or new.estado = old.estado then return null; end if;
  if new.estado in ('entregado', 'anulado') then
    if not exists (select 1 from pedidos where pedido_cliente_id = new.pedido_cliente_id and estado not in ('entregado', 'anulado')) then
      if exists (select 1 from pedidos where pedido_cliente_id = new.pedido_cliente_id and estado = 'entregado') then
        update pedidos_cliente set estado = 'entregado', entregado_en = now(), deposito_entrega_id = coalesce(deposito_entrega_id, new.deposito_id)
        where id = new.pedido_cliente_id and estado = 'confirmado';
      else
        update pedidos_cliente set estado = 'rechazado', rechazado_en = now(), rechazado_por = 'bodega',
               motivo_rechazo = 'Se anuló la venta directa (pedido de la bodega #' || new.numero || ')'
        where id = new.pedido_cliente_id and estado = 'confirmado';
      end if;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists t_despues_pedido_venta_directa on pedidos;
create trigger t_despues_pedido_venta_directa after update of estado on pedidos
  for each row execute function despues_pedido_venta_directa();

-- La venta directa se entrega desde su pedido de la bodega
create or replace function entregar_pedido_cliente(p_pedido uuid, p_fecha date default current_date, p_comprobante text default null, p_deposito uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p pedidos_cliente%rowtype; it record; v_firme int; v_items jsonb := '[]'; v_venta uuid; v_otro boolean; v_n int;
begin
  select * into p from pedidos_cliente where id = p_pedido for update;
  if not found or not (es_interno() or (p.distribuidor_id = mi_distribuidor() and p.derivado_en is not null and not p.directo)) then
    raise exception 'Pedido inexistente';
  end if;
  if p.estado <> 'confirmado' or p.venta_id is not null then raise exception 'Solo se entrega un pedido confirmado (está %)', p.estado; end if;
  if coalesce(p_fecha, current_date) > current_date then raise exception 'La fecha de entrega no puede ser futura'; end if;
  if p.directo then
    select min(numero) into v_n from pedidos where pedido_cliente_id = p_pedido;
    raise exception 'La venta directa se entrega y factura desde el pedido de la bodega #%', v_n using errcode = 'P0B54';
  end if;

  for it in select * from pedido_cliente_items where pedido_id = p_pedido order by producto loop
    v_firme := least(it.cantidad, greatest(stock_actual(p.distribuidor_id, it.producto_id, 'firme'), 0));
    if v_firme > 0 then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', v_firme, 'modalidad', 'firme', 'precio', it.precio_final);
    end if;
    if it.cantidad > v_firme then
      v_items := v_items || jsonb_build_object('producto_id', it.producto_id, 'cantidad', it.cantidad - v_firme, 'modalidad', 'consignacion', 'precio', it.precio_final);
    end if;
  end loop;
  v_otro := not exists (select 1 from clientes c where c.id = p.cliente_id and c.distribuidor_id = p.distribuidor_id);
  v_venta := registrar_venta(p.distribuidor_id, case when v_otro then null else p.cliente_id end, coalesce(p_fecha, current_date),
                             nullif(trim(p_comprobante), ''), 'Pedido de cliente #' || p.numero, v_items);
  if v_otro then update ventas set cliente_id = p.cliente_id where id = v_venta; end if;
  update pedidos_cliente set estado = 'entregado', entregado_en = now(), venta_id = v_venta where id = p_pedido;
  return v_venta;
end $$;

-- ---------------------------------------------------------------------
create or replace function agregar_cargo_pedido(p_pedido uuid, p_tipo text, p_concepto text, p_importe numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare pe pedidos%rowtype; v_id uuid;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select * into pe from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if pe.estado = 'anulado' then raise exception 'El pedido está anulado'; end if;
  if pe.modalidad <> 'firme' then raise exception 'Los conceptos se facturan con un pedido en firme' using errcode = 'P0B54'; end if;
  if exists (select 1 from cc_movimientos where pedido_id = p_pedido and tipo = 'factura') then
    raise exception 'El pedido #% ya está facturado: el concepto va en una factura aparte', pe.numero using errcode = 'P0B54';
  end if;
  if coalesce(p_tipo, '') not in ('flete','embalaje','urgente','otro') then raise exception 'Tipo de concepto inválido'; end if;
  if nullif(trim(coalesce(p_concepto, '')), '') is null then raise exception 'Indicá el concepto'; end if;
  if coalesce(p_importe, 0) <= 0 then raise exception 'El importe debe ser mayor a cero'; end if;
  insert into pedido_cargos (pedido_id, tipo, concepto, importe) values (p_pedido, p_tipo, trim(p_concepto), round(p_importe, 2))
  returning id into v_id;
  return v_id;
end $$;

create or replace function quitar_cargo_pedido(p_cargo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_pedido uuid;
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  select pedido_id into v_pedido from pedido_cargos where id = p_cargo;
  if not found then raise exception 'Concepto inexistente'; end if;
  if exists (select 1 from cc_movimientos where pedido_id = v_pedido and tipo = 'factura') then
    raise exception 'El pedido ya está facturado' using errcode = 'P0B54';
  end if;
  delete from pedido_cargos where id = p_cargo;
end $$;

-- Factura renglones + conceptos; en una venta directa acredita la participación del distribuidor del cliente
create or replace function facturar_pedido(p_pedido uuid, p_fecha date, p_numero text, p_vencimiento date default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare p pedidos%rowtype; v_dias int; v_items numeric; v_cargos numeric; v_total numeric; v_id uuid; v_nro text := nullif(trim(p_numero), '');
        v_pct numeric; v_dist_cli uuid; v_cli text; v_part numeric;
begin
  if not puede_operar() then raise exception 'Sin permiso'; end if;
  select * into p from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if p.modalidad <> 'firme' then
    raise exception 'El pedido #% es en consignación: se factura lo que el distribuidor vende.', p.numero;
  end if;
  if p.estado not in ('confirmado', 'entregado') then
    raise exception 'Para facturar, el pedido #% tiene que estar confirmado o entregado (está %).', p.numero, p.estado;
  end if;
  if exists (select 1 from cc_movimientos where pedido_id = p_pedido and tipo = 'factura') then
    raise exception 'El pedido #% ya está facturado.', p.numero;
  end if;
  if v_nro is null then raise exception 'Indicá el número de factura.'; end if;
  if exists (select 1 from cc_movimientos where distribuidor_id = p.distribuidor_id and tipo = 'factura' and comprobante = v_nro) then
    raise exception 'Ya existe la factura % de este distribuidor.', v_nro;
  end if;
  select coalesce(sum(subtotal), 0) into v_items from pedido_items where pedido_id = p_pedido;
  select coalesce(sum(importe), 0) into v_cargos from pedido_cargos where pedido_id = p_pedido;
  v_total := v_items + v_cargos;
  if v_total <= 0 then raise exception 'El pedido #% no tiene importe para facturar.', p.numero; end if;
  p_fecha := coalesce(p_fecha, current_date);
  select dias_pago into v_dias from distribuidores where id = p.distribuidor_id;
  if p_vencimiento is not null and p_vencimiento < p_fecha then
    raise exception 'El vencimiento no puede ser anterior a la fecha de la factura.';
  end if;
  p_vencimiento := coalesce(p_vencimiento, p_fecha + v_dias);

  insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, pedido_id, created_by)
  values (p.distribuidor_id, p_fecha, 'factura', v_total, p_vencimiento, v_nro,
          'Venta en firme — pedido #' || p.numero
          || case when v_cargos > 0 then ' (incluye ' || (select string_agg(concepto, ', ' order by created_at) from pedido_cargos where pedido_id = p_pedido) || ')' else '' end,
          p_pedido, auth.uid())
  returning id into v_id;
  update pedidos set nro_factura = v_nro, vencimiento = p_vencimiento where id = p_pedido;

  if p.pedido_cliente_id is not null then
    select pc.pct_distribuidor, c.distribuidor_id, c.razon_social into v_pct, v_dist_cli, v_cli
    from pedidos_cliente pc join clientes c on c.id = pc.cliente_id where pc.id = p.pedido_cliente_id;
    v_part := round(v_items * coalesce(v_pct, 0) / 100, 2);
    if v_part > 0 and v_dist_cli is not null and v_dist_cli <> p.distribuidor_id then
      insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, comprobante, descripcion, created_by)
      values (v_dist_cli, p_fecha, 'nota_credito', -v_part, 'PART-' || p.numero,
              'Participación ' || trim(to_char(v_pct, 'FM990.##')) || '% por la venta directa a tu cliente ' || v_cli, auth.uid());
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Portal: la cuenta directa del cliente
create or replace function mi_cuenta_directa()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); d distribuidores%rowtype; s record;
begin
  if v_cli is null then return null; end if;
  select * into d from distribuidores where cliente_id = v_cli and activo;
  if not found then return null; end if;
  select saldo, vencido, pagos_por_confirmar into s from v_saldos where distribuidor_id = d.id;
  return jsonb_build_object(
    'razon_social', d.razon_social, 'dias_pago', d.dias_pago,
    'saldo', coalesce(s.saldo, 0), 'vencido', coalesce(s.vencido, 0), 'por_confirmar', coalesce(s.pagos_por_confirmar, 0),
    'facturas', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'tipo', f.tipo, 'comprobante', f.comprobante, 'fecha', f.fecha,
                  'vencimiento', f.vencimiento, 'importe', f.importe, 'pendiente', f.pendiente, 'estado', f.estado, 'descripcion', f.descripcion)
                  order by f.fecha desc, f.comprobante desc) from v_facturas f where f.distribuidor_id = d.id), '[]'),
    'creditos', coalesce((select jsonb_agg(jsonb_build_object('fecha', m.fecha, 'tipo', m.tipo, 'comprobante', m.comprobante,
                  'importe', -m.importe, 'descripcion', m.descripcion) order by m.fecha desc)
                  from cc_movimientos m where m.distribuidor_id = d.id and m.importe < 0), '[]'),
    'pagos', coalesce((select jsonb_agg(jsonb_build_object('fecha', pg.fecha, 'importe', pg.importe, 'medio', pg.medio, 'numero', pg.numero,
                  'estado', pg.estado) order by pg.fecha desc, pg.created_at desc)
                  from pagos pg where pg.distribuidor_id = d.id), '[]'));
end $$;

create or replace function informar_pago_cliente(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_cuenta uuid; v_id uuid;
begin
  if v_cli is null then raise exception 'Sin permiso'; end if;
  select id into v_cuenta from distribuidores where cliente_id = v_cli and activo;
  if v_cuenta is null then raise exception 'No tenés cuenta directa con la bodega' using errcode = 'P0B54'; end if;
  if coalesce(nullif(p->>'importe', '')::numeric, 0) <= 0 then raise exception 'El importe debe ser mayor a cero'; end if;
  if coalesce(nullif(p->>'fecha', '')::date, current_date) > current_date then raise exception 'La fecha del pago no puede ser futura'; end if;
  insert into pagos (distribuidor_id, fecha, importe, medio, numero, banco, fecha_acreditacion, notas, estado)
  values (v_cuenta, coalesce(nullif(p->>'fecha', '')::date, current_date), (p->>'importe')::numeric,
          coalesce(nullif(p->>'medio', ''), 'transferencia')::medio_pago, nullif(trim(p->>'numero'), ''), nullif(trim(p->>'banco'), ''),
          nullif(p->>'fecha_acreditacion', '')::date, nullif(trim(p->>'notas'), ''), 'informado')
  returning id into v_id;
  return v_id;
end $$;

revoke all on function cuenta_directa(uuid, uuid), confirmar_venta_directa(uuid, jsonb), agregar_cargo_pedido(uuid, text, text, numeric),
  quitar_cargo_pedido(uuid), mi_cuenta_directa(), informar_pago_cliente(jsonb),
  confirmar_pedido_cliente(uuid, jsonb), entregar_pedido_cliente(uuid, date, text, uuid), facturar_pedido(uuid, date, text, date) from public, anon;
grant execute on function cuenta_directa(uuid, uuid), confirmar_venta_directa(uuid, jsonb), agregar_cargo_pedido(uuid, text, text, numeric),
  quitar_cargo_pedido(uuid), mi_cuenta_directa(), informar_pago_cliente(jsonb),
  confirmar_pedido_cliente(uuid, jsonb), entregar_pedido_cliente(uuid, date, text, uuid), facturar_pedido(uuid, date, text, date) to authenticated;
revoke all on function despues_pedido_venta_directa() from public, anon, authenticated;
