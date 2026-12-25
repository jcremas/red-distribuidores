-- 0058 · Totales que hoy se suman en pantalla pasan a calcularse en la base.
-- Aprobada por Javier por escrito (25/12/2026). Solo agrega funciones de lectura:
-- no crea tablas ni columnas, no cambia datos ni otras funciones.
-- Motivo: la API devuelve como máximo 1000 filas; sumar renglones en pantalla da un total
-- incompleto sin avisar cuando hay más. Cada función devuelve pocas filas ya sumadas.
-- Todas son security invoker: deciden las políticas de siempre (cada uno suma lo que ve).
-- p_hoy lo pasa la app (fecha de Argentina) para que coincida con la pantalla.

-- «A facturar»: pedidos entregados sin facturar y consignación vendida sin facturar.
-- p_distribuidores null = todos los que ve el usuario; si no, solo esos (cartera o uno).
create or replace function resumen_a_facturar(p_distribuidores uuid[] default null)
returns table (pedidos_importe numeric, pedidos_unidades numeric, consignacion_importe numeric, consignacion_unidades numeric)
language sql stable security invoker set search_path = public as $$
  select
    (select coalesce(sum(importe), 0) from v_pedidos_a_facturar
      where estado = 'entregado' and (p_distribuidores is null or distribuidor_id = any(p_distribuidores))),
    (select coalesce(sum(unidades), 0) from v_pedidos_a_facturar
      where estado = 'entregado' and (p_distribuidores is null or distribuidor_id = any(p_distribuidores))),
    (select coalesce(sum(importe), 0) from v_consignacion_a_facturar
      where p_distribuidores is null or distribuidor_id = any(p_distribuidores)),
    (select coalesce(sum(cantidad), 0) from v_consignacion_a_facturar
      where p_distribuidores is null or distribuidor_id = any(p_distribuidores))
$$;

-- Pendientes de pago abiertos (saldo > 0): total, vencido y lo que vence en los próximos 30 días.
create or replace function resumen_pendientes_pago(p_hoy date default current_date)
returns table (total numeric, vencido numeric, proximos_30 numeric, cantidad bigint)
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(saldo), 0),
         coalesce(sum(saldo) filter (where vencimiento < p_hoy), 0),
         coalesce(sum(saldo) filter (where vencimiento >= p_hoy and vencimiento <= p_hoy + 30), 0),
         count(*)
  from v_pendientes_pago where saldo > 0
$$;

-- Cheques abiertos (en cartera, depositados, propios emitidos) por tipo y estado.
-- importe_30 = los que vencen hasta dentro de 30 días (incluye los ya vencidos), como la pantalla.
create or replace function resumen_cheques(p_hoy date default current_date)
returns table (tipo text, estado text, importe numeric, importe_30 numeric, cantidad bigint)
language sql stable security invoker set search_path = public as $$
  select tipo::text, estado::text, coalesce(sum(importe), 0),
         coalesce(sum(importe) filter (where fecha_pago <= p_hoy + 30), 0), count(*)
  from cheques where estado::text in ('en_cartera', 'depositado', 'emitido')
  group by tipo, estado
$$;

revoke execute on function resumen_a_facturar(uuid[]) from public, anon;
revoke execute on function resumen_pendientes_pago(date) from public, anon;
revoke execute on function resumen_cheques(date) from public, anon;
grant execute on function resumen_a_facturar(uuid[]) to authenticated;
grant execute on function resumen_pendientes_pago(date) to authenticated;
grant execute on function resumen_cheques(date) to authenticated;
