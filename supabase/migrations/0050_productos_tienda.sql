-- 0050 · Tienda del portal: color del vino, foto original y texto de tienda por producto.
-- Aditiva. Aprobada por Javier por escrito (24/12/2026).

alter table productos
  add column if not exists color text check (color in ('tinto', 'blanco', 'rosado', 'naranjo')),
  add column if not exists imagen text,                                        -- ruta en el bucket público "productos"
  add column if not exists descripcion_tienda text check (char_length(descripcion_tienda) <= 600);

comment on column productos.color is 'Color del vino: tinto | blanco | rosado | naranjo (filtro y botella ilustrada de la tienda)';
comment on column productos.imagen is 'Foto original del producto: ruta en el bucket público productos (la suben los internos)';
comment on column productos.descripcion_tienda is 'Texto corto que ve el cliente en la tienda del portal';

-- precios_cliente suma color, imagen y texto de tienda (cambia lo que devuelve: hay que recrearla).
drop function if exists precios_cliente();
create function precios_cliente()
returns table (producto_id uuid, sku text, nombre text, marca text, linea text, varietal text,
               formato_ml int, unidades_por_caja int,
               precio_sugerido_mayorista numeric, precio_sugerido_publico numeric, precio_lista numeric,
               color text, imagen text, descripcion_tienda text)
language sql stable security definer set search_path = public as $$
  select p.id, p.sku, p.nombre, p.marca, p.linea, p.varietal, p.formato_ml, p.unidades_por_caja,
         lpi.precio_sugerido_mayorista, coalesce(lci.precio_publico, lpi.precio_sugerido_publico), lci.precio,
         p.color, p.imagen, p.descripcion_tienda
  from clientes c
  join distribuidores d on d.id = c.distribuidor_id
  join lista_precio_items lpi on lpi.lista_id = d.lista_precio_id
  join productos p on p.id = lpi.producto_id and p.activo
  left join listas_cliente lc on lc.id = c.lista_cliente_id and lc.activa
  left join lista_cliente_items lci on lci.lista_id = lc.id and lci.producto_id = p.id
  where c.id = mi_cliente()
  order by p.marca, p.nombre
$$;
revoke execute on function precios_cliente() from public, anon;
grant execute on function precios_cliente() to authenticated;

-- Bucket público "productos": las fotos son material comercial y se ven por su URL pública.
-- No hay política de lectura (nadie lista el bucket); subir, cambiar y borrar: solo internos.
-- Imágenes de hasta 8 MB. (En la base de pruebas local no hay Storage: se saltea.)
do $$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('productos', 'productos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute 'drop policy if exists productos_sube on storage.objects';
    execute 'drop policy if exists productos_cambia on storage.objects';
    execute 'drop policy if exists productos_borra on storage.objects';
    execute $p$create policy productos_sube on storage.objects for insert to authenticated
      with check (bucket_id = 'productos' and public.es_interno())$p$;
    execute $p$create policy productos_cambia on storage.objects for update to authenticated
      using (bucket_id = 'productos' and public.es_interno()) with check (bucket_id = 'productos' and public.es_interno())$p$;
    execute $p$create policy productos_borra on storage.objects for delete to authenticated
      using (bucket_id = 'productos' and public.es_interno())$p$;
  end if;
end $$;
