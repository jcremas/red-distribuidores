-- 0017: refuerzos de seguridad de la auditoría (sin cambios de lógica para los usuarios)
--  * anon (sin sesión) no tiene ningún permiso sobre tablas ni vistas. RLS ya le devolvía 0 filas;
--    esto es defensa en profundidad (TRUNCATE no pasa por RLS).
--  * pct_comision(): un distribuidor o cliente podía consultar el % de comisión de cualquier vendedor.
--    Ahora solo el admin, o el propio vendedor, lo ven.

revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

create or replace function pct_comision(p_vendedor uuid, p_fecha date) returns numeric
language sql stable security definer set search_path = public as $$
  select pct from comisiones_vendedores
   where vendedor_id = p_vendedor and vigente_desde <= p_fecha
     and (es_admin() or p_vendedor = auth.uid() or auth.uid() is null)
   order by vigente_desde desc limit 1
$$;
revoke execute on function pct_comision(uuid, date) from public, anon;
grant execute on function pct_comision(uuid, date) to authenticated;
