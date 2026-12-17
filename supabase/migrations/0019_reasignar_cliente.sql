-- 0019 · Reasignar un cliente a otro distribuidor
-- Solo los internos (admin / vendedor) pueden cambiar clientes.distribuidor_id. Al cambiarlo:
--   · si el cliente tiene pedidos de cliente derivados o confirmados (el distribuidor actual los está
--     atendiendo), no se permite: primero hay que entregarlos o rechazarlos;
--   · los pedidos enviados (todavía sin derivar) y la solicitud de acceso pendiente pasan al nuevo distribuidor;
--   · el historial (ventas, apoyo, actividades) queda con el distribuidor que lo registró.
-- El portal del cliente pasa solo a mostrar los precios de la lista del nuevo distribuidor.

create or replace function antes_reasignar_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.distribuidor_id is not distinct from old.distribuidor_id then return new; end if;
  if auth.uid() is not null and not es_interno() then
    raise exception 'Solo la bodega puede pasar un cliente a otro distribuidor';
  end if;
  select count(*) into n from pedidos_cliente
   where cliente_id = new.id and estado in ('derivado', 'confirmado');
  if n > 0 then
    raise exception 'El cliente tiene % pedido(s) derivado(s) al distribuidor actual sin entregar: entregalos o rechazalos antes de reasignarlo', n;
  end if;
  update pedidos_cliente set distribuidor_id = new.distribuidor_id where cliente_id = new.id and estado = 'enviado';
  update solicitudes_acceso set distribuidor_id = new.distribuidor_id where cliente_id = new.id and estado = 'pendiente';
  return new;
end $$;
-- Corre después de forzar_distribuidor (orden alfabético: t_fd_clientes < t_reasignar_cliente)
drop trigger if exists t_reasignar_cliente on clientes;
create trigger t_reasignar_cliente before update of distribuidor_id on clientes
  for each row execute function antes_reasignar_cliente();

revoke execute on function antes_reasignar_cliente() from public, anon, authenticated;
