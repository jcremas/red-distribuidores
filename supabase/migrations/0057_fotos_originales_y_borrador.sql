-- 0057 · Productos: foto original guardada sin tocar, borrador / publicado en la tienda y texto alternativo.
-- Aditiva. Aprobada por Javier por escrito (25/12/2026). No borra ni cambia datos existentes:
-- en_tienda arranca en true, así que todo lo que hoy se ve en la tienda se sigue viendo.

alter table productos
  add column if not exists imagen_original text,                                   -- ruta en el bucket privado productos-originales
  add column if not exists en_tienda boolean not null default true,                 -- false = borrador: no aparece en las tiendas
  add column if not exists imagen_alt text check (char_length(imagen_alt) <= 200); -- texto alternativo de la foto

comment on column productos.imagen_original is 'Foto original sin modificar: ruta en el bucket privado productos-originales (solo internos)';
comment on column productos.en_tienda is 'Publicado en la tienda del portal y de la red; false = borrador';
comment on column productos.imagen_alt is 'Texto alternativo de la foto; vacío = marca + nombre';

-- precios_cliente: solo los publicados y suma el texto alternativo (cambia lo que devuelve: hay que recrearla).
drop function if exists precios_cliente();
create function precios_cliente()
returns table (producto_id uuid, sku text, nombre text, marca text, linea text, varietal text,
               formato_ml int, unidades_por_caja int,
               precio_sugerido_mayorista numeric, precio_sugerido_publico numeric, precio_lista numeric,
               color text, imagen text, descripcion_tienda text, imagen_alt text)
language sql stable security definer set search_path = public as $$
  select p.id, p.sku, p.nombre, p.marca, p.linea, p.varietal, p.formato_ml, p.unidades_por_caja,
         lpi.precio_sugerido_mayorista, coalesce(lci.precio_publico, lpi.precio_sugerido_publico), lci.precio,
         p.color, p.imagen, p.descripcion_tienda, p.imagen_alt
  from clientes c
  join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo and p.en_tienda
  left join listas_cliente lc on lc.id = c.lista_cliente_id and lc.activa
  left join lista_cliente_items lci on lci.lista_id = lc.id and lci.producto_id = p.id
  where c.id = mi_cliente()
  order by p.marca, p.nombre
$$;
revoke execute on function precios_cliente() from public, anon;
grant execute on function precios_cliente() to authenticated;

-- El cliente no puede pedir un borrador aunque arme el pedido a mano (mismo cuerpo que 0051 + el control).
create or replace function crear_pedido_cliente(p_items jsonb, p_observaciones text default null, p_fecha_deseada date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cli uuid := mi_cliente(); v_id uuid; v_mal record;
begin
  if v_cli is null then raise exception 'Solo un cliente puede enviar pedidos desde el portal'; end if;
  if p_fecha_deseada is not null and p_fecha_deseada < current_date then raise exception 'La fecha deseada no puede ser anterior a hoy'; end if;
  insert into pedidos_cliente (cliente_id, distribuidor_id, observaciones, fecha_deseada)
  select c.id, c.distribuidor_id, nullif(trim(p_observaciones), ''), p_fecha_deseada from clientes c where c.id = v_cli
  returning id into v_id;
  insert into pedido_cliente_items (pedido_id, producto_id, producto, sku, cantidad, precio_referencia)
  select v_id, r.producto_id, r.producto, r.sku, r.cantidad, r.precio_referencia from renglones_pedido_cliente(v_cli, p_items) r;
  -- borrador: no está publicado en la tienda
  select i.producto into v_mal
  from pedido_cliente_items i join productos p on p.id = i.producto_id
  where i.pedido_id = v_id and not p.en_tienda
  limit 1;
  if found then
    raise exception 'Hay un producto que no está en el catálogo del cliente (%)', v_mal.producto using errcode = 'P0B57';
  end if;
  -- caja cerrada: cada renglón tiene que ser múltiplo de las botellas por caja del producto
  select i.producto, p.unidades_por_caja into v_mal
  from pedido_cliente_items i join productos p on p.id = i.producto_id
  where i.pedido_id = v_id and coalesce(p.unidades_por_caja, 1) > 1 and i.cantidad % p.unidades_por_caja <> 0
  limit 1;
  if found then
    raise exception 'Se pide por caja cerrada de % botellas (%)', v_mal.unidades_por_caja, v_mal.producto using errcode = 'P0B51';
  end if;
  return v_id;
end $$;
revoke execute on function crear_pedido_cliente(jsonb, text, date) from public, anon;
grant execute on function crear_pedido_cliente(jsonb, text, date) to authenticated;

-- Bucket privado "productos-originales": la foto tal como se sacó, para descargarla. Solo internos
-- (leer, subir, cambiar, borrar). Storage valida tipo y tamaño (JPG, PNG o WebP de hasta 40 MB).
-- (En la base de pruebas local no hay Storage: se saltea.)
do $$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('productos-originales', 'productos-originales', false, 41943040, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute 'drop policy if exists productos_originales_lee on storage.objects';
    execute 'drop policy if exists productos_originales_sube on storage.objects';
    execute 'drop policy if exists productos_originales_cambia on storage.objects';
    execute 'drop policy if exists productos_originales_borra on storage.objects';
    execute $p$create policy productos_originales_lee on storage.objects for select to authenticated
      using (bucket_id = 'productos-originales' and public.es_interno())$p$;
    execute $p$create policy productos_originales_sube on storage.objects for insert to authenticated
      with check (bucket_id = 'productos-originales' and public.es_interno())$p$;
    execute $p$create policy productos_originales_cambia on storage.objects for update to authenticated
      using (bucket_id = 'productos-originales' and public.es_interno()) with check (bucket_id = 'productos-originales' and public.es_interno())$p$;
    execute $p$create policy productos_originales_borra on storage.objects for delete to authenticated
      using (bucket_id = 'productos-originales' and public.es_interno())$p$;
  end if;
end $$;
