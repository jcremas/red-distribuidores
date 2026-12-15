-- =====================================================================
-- 0003 — Cuenta corriente: facturas y pagos
--  * Medio de pago "depósito".
--  * Validación de pagos: cheques/eCheqs exigen número y vencimiento.
--  * Carga manual de facturas y notas de crédito (registrar_comprobante).
--  * v_facturas: cada débito con lo cancelado, lo pendiente y su estado
--    (los créditos cancelan primero lo que vence antes, igual que v_saldos).
-- Migración aditiva: compatible con la versión anterior de la app.
-- =====================================================================

-- Nota: el valor nuevo del enum no se usa como literal en este archivo,
-- así que se puede correr todo junto (también dentro de una transacción).
alter type medio_pago add value if not exists 'deposito' after 'transferencia';

-- ---------- Pagos ----------
create or replace function etiqueta_medio(p medio_pago) returns text
language sql immutable as $$
  select case p::text
    when 'transferencia' then 'Transferencia'
    when 'deposito'      then 'Depósito'
    when 'echeq'         then 'eCheq'
    when 'cheque'        then 'Cheque'
    when 'efectivo'      then 'Efectivo'
    else 'Otro' end
$$;

create or replace function antes_pago() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.informado_por := auth.uid();
    if not puede_operar() then new.estado := 'informado'; end if;
    new.numero := nullif(trim(new.numero), '');
    new.banco  := nullif(trim(new.banco), '');
    if new.medio::text in ('cheque', 'echeq') then
      if new.numero is null then
        raise exception 'Para un cheque o eCheq indicá el número.';
      end if;
      if new.fecha_acreditacion is null then
        raise exception 'Para un cheque o eCheq indicá la fecha de vencimiento (cobro).';
      end if;
    end if;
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

create or replace function despues_pago() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'confirmado' and (tg_op = 'INSERT' or old.estado <> 'confirmado') then
    insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, comprobante, descripcion, pago_id, created_by)
    values (new.distribuidor_id, new.fecha, 'pago', -new.importe,
            etiqueta_medio(new.medio) || coalesce(' ' || new.numero, ''),
            'Pago ' || etiqueta_medio(new.medio)
              || coalesce(' — ' || new.banco, '')
              || coalesce(' — vence ' || to_char(new.fecha_acreditacion, 'DD/MM/YYYY'), ''),
            new.id, auth.uid());
  end if;
  return new;
end $$;

-- ---------- Facturas y notas de crédito manuales ----------
-- Para facturas que no salen de un pedido de la app (fletes, facturas
-- anteriores, etc.). Importe siempre positivo; la función pone el signo.
create or replace function registrar_comprobante(
  p_dist        uuid,
  p_tipo        tipo_cc,
  p_fecha       date,
  p_numero      text,
  p_importe     numeric,
  p_vencimiento date default null,
  p_descripcion text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_dias int;
  v_id   uuid;
  v_nro  text := nullif(trim(p_numero), '');
begin
  if not es_interno() then raise exception 'Sin permiso'; end if;
  if p_tipo not in ('factura', 'nota_credito') then
    raise exception 'Solo se pueden cargar facturas o notas de crédito.';
  end if;
  if coalesce(p_importe, 0) <= 0 then raise exception 'El importe debe ser mayor a cero.'; end if;
  if v_nro is null then raise exception 'Indicá el número de comprobante.'; end if;

  select dias_pago into v_dias from distribuidores where id = p_dist;
  if not found then raise exception 'Distribuidor inexistente'; end if;

  if exists (select 1 from cc_movimientos
             where distribuidor_id = p_dist and tipo = p_tipo and comprobante = v_nro) then
    raise exception 'Ya existe % % para este distribuidor.',
      case p_tipo when 'factura' then 'la factura' else 'la nota de crédito' end, v_nro;
  end if;

  p_fecha := coalesce(p_fecha, current_date);
  if p_tipo = 'factura' and p_vencimiento is not null and p_vencimiento < p_fecha then
    raise exception 'El vencimiento no puede ser anterior a la fecha de la factura.';
  end if;

  insert into cc_movimientos (distribuidor_id, fecha, tipo, importe, vencimiento, comprobante, descripcion, created_by)
  values (p_dist, p_fecha, p_tipo,
          case p_tipo when 'factura' then p_importe else -p_importe end,
          case p_tipo when 'factura' then coalesce(p_vencimiento, p_fecha + v_dias) end,
          v_nro, nullif(trim(p_descripcion), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------- Estado de cada factura / débito ----------
-- Los créditos (pagos, notas de crédito, ajustes a favor) cancelan los
-- débitos en orden de vencimiento (FIFO), igual que el "vencido" de v_saldos.
create view v_facturas with (security_invoker = on) as
with deb as (
  select c.id, c.distribuidor_id, c.fecha, c.tipo, c.comprobante, c.descripcion, c.pedido_id, c.importe,
         coalesce(c.vencimiento, c.fecha) as vencimiento,
         sum(c.importe) over (partition by c.distribuidor_id
                              order by coalesce(c.vencimiento, c.fecha), c.fecha, c.created_at, c.id) as acumulado
  from cc_movimientos c
  where c.importe > 0
),
cre as (
  select distribuidor_id, -sum(importe) as creditos
  from cc_movimientos where importe < 0
  group by distribuidor_id
),
x as (
  select deb.*,
         least(deb.importe, greatest(0, coalesce(cre.creditos, 0) - (deb.acumulado - deb.importe))) as cancelado
  from deb left join cre on cre.distribuidor_id = deb.distribuidor_id
)
select x.id, x.distribuidor_id, d.razon_social as distribuidor, x.fecha, x.tipo, x.comprobante, x.descripcion,
       x.pedido_id, x.vencimiento, x.importe, x.cancelado, x.importe - x.cancelado as pendiente,
       case
         when x.importe - x.cancelado <= 0 then 'pagada'
         when x.vencimiento < current_date then 'vencida'
         when x.cancelado > 0 then 'parcial'
         else 'pendiente'
       end as estado,
       case when x.importe - x.cancelado > 0 and x.vencimiento < current_date
            then current_date - x.vencimiento end as dias_vencida
from x join distribuidores d on d.id = x.distribuidor_id;

-- ---------- Permisos ----------
revoke execute on all functions in schema public from anon, authenticated, public;
grant execute on function entregar_pedido(uuid, date, text), anular_venta(uuid), aprobar_devolucion(uuid),
  aprobar_conteo(uuid), ajustar_stock(uuid, uuid, modalidad_stock, int, text),
  crear_pedido(uuid, modalidad_stock, date, text, jsonb), registrar_venta(uuid, uuid, date, text, text, jsonb),
  crear_devolucion(uuid, date, text, jsonb), crear_conteo(uuid, date, text, jsonb), aumentar_lista(uuid, numeric, numeric),
  mi_rol(), es_interno(), es_admin(), mi_distribuidor(), puede_operar(), fmt_ars(numeric),
  costo_a_fecha(uuid, date),
  est_facturacion(date, date, text, uuid), est_roi_distribuidores(date, date),
  est_sellout(date, date, text, uuid), est_movimientos(date, date, uuid),
  registrar_comprobante(uuid, tipo_cc, date, text, numeric, date, text), etiqueta_medio(medio_pago)
  to authenticated;
