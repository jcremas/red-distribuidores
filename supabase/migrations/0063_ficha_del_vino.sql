-- 0063 · Ficha del vino en la tienda (aprobada por Javier).
-- Columnas opcionales en productos para la ficha (cosecha, graduación, crianza, notas de cata, maridaje), la marca de
-- destacado, «Nuevo» hasta una fecha y la miniatura de 480 px que genera el navegador al subir la foto (el plan de
-- Supabase no transforma imágenes). Vacías, la tienda no muestra esa parte. Todo es aditivo: precios_cliente() no cambia;
-- el cliente del portal, que no lee productos, usa la función nueva ficha_productos_cliente().

alter table productos
  add column cosecha smallint check (cosecha between 1950 and 2100),
  add column graduacion numeric(3,1) check (graduacion between 5 and 20),
  add column crianza text check (char_length(crianza) <= 120),
  add column notas_cata text check (char_length(notas_cata) <= 600),
  add column maridaje text check (char_length(maridaje) <= 300),
  add column destacado boolean not null default false,
  add column novedad_hasta date,
  add column imagen_miniatura text;

-- La ficha de los productos que el cliente puede pedir: publicados, activos y en la lista de su distribuidor
-- (los mismos que precios_cliente()). Sin precios. Cualquier otro rol: «Sin permiso».
create or replace function ficha_productos_cliente()
returns table (producto_id uuid, cosecha smallint, graduacion numeric, crianza text, notas_cata text, maridaje text,
               destacado boolean, novedad boolean, imagen_miniatura text)
language plpgsql stable security definer set search_path = public as $$
declare v_cli uuid := mi_cliente();
begin
  if v_cli is null then raise exception 'Sin permiso'; end if;
  return query
    select p.id, p.cosecha, p.graduacion, p.crianza, p.notas_cata, p.maridaje,
           p.destacado, coalesce(p.novedad_hasta >= current_date, false), p.imagen_miniatura
    from clientes c
    join distribuidores d on d.id = c.distribuidor_id
    join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
    join productos p on p.id = lpi.producto_id and p.activo and p.en_tienda
    where c.id = v_cli
    order by p.id;
end $$;

revoke execute on function ficha_productos_cliente() from public, anon, authenticated;
grant execute on function ficha_productos_cliente() to authenticated;
