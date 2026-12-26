-- 0060 · Rendimiento con volumen: mismas reglas de acceso, calculadas una vez por consulta, e índices
--
-- Prueba de volumen local (≈ 3 años de una red mediana: 50 distribuidores, 2.000 clientes,
-- 30.000 pedidos, 100.000 ventas, 450.000 movimientos de stock), midiendo como usuario real con
-- RLS y el tope de 8 s de Supabase:
--   · Estadísticas y Tablero (est_facturacion, est_sellout, est_roi_distribuidores) se cortaban
--     a los 8 s; los totales de Ventas salen de est_sellout.
--   · v_alertas (en casi todas las pantallas) 4,2 s; resumen_a_facturar 4,0 s; v_stock_detalle 1,5 s.
-- Dos causas, ninguna de negocio:
--   1. Las políticas llaman a es_interno(), mi_distribuidor(), auth.uid()… en CADA renglón.
--      Envueltas en (select …) Postgres las calcula una sola vez por consulta (recomendación de
--      Supabase, «auth_rls_initplan»). La condición es exactamente la misma: estas funciones
--      devuelven lo mismo durante toda la consulta (dependen solo del usuario).
--   2. Faltaban índices en las claves foráneas (venta_items.venta_id, pedido_items.pedido_id,
--      movimientos_stock.venta_id…). Sin ellos, las funciones en SQL (que se planifican sin conocer
--      las fechas) cruzaban tablas enteras renglón por renglón (Supabase: «unindexed_foreign_keys»).
-- Después: nada pasa de 5 s; lo de todos los días queda en milisegundos (detalle en el PR).
--
-- No cambia tablas, columnas, datos, funciones ni grants. Solo:
--   · reescribe el texto de las políticas existentes (USING / WITH CHECK) con la misma condición,
--   · crea índices (no se borra ninguno).
-- Se arma leyendo pg_policies al aplicarla, así que vale para lo que haya en la base en ese momento
-- (incluidas las políticas de storage.objects de fotos, comprobantes y material).

do $$
declare
  r record;
  q text;
  w text;
  sentencia text;
  -- funciones sin argumentos que dependen solo del usuario de la sesión
  helpers constant text := '(?:auth\.uid|es_interno|es_admin|mi_distribuidor|mi_cliente|ve_bodega|opera_bodega|es_enologo|es_jefe_enologia|puede_operar)';
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname in ('public', 'storage')
    order by schemaname, tablename, policyname
  loop
    q := r.qual;
    w := r.with_check;
    -- 1) quitar los envoltorios que ya existan («( SELECT auth.uid() AS uid)») para no duplicarlos
    q := regexp_replace(q, '\(\s*select\s+(' || helpers || ')\(\)(?:\s+as\s+\w+)?\s*\)', '\1()', 'gi');
    w := regexp_replace(w, '\(\s*select\s+(' || helpers || ')\(\)(?:\s+as\s+\w+)?\s*\)', '\1()', 'gi');
    -- 2) envolver cada llamada: es_interno() → (select es_interno())
    q := regexp_replace(q, '(^|[^a-z0-9_.])(' || helpers || ')\(\)', '\1(select \2())', 'gi');
    w := regexp_replace(w, '(^|[^a-z0-9_.])(' || helpers || ')\(\)', '\1(select \2())', 'gi');
    if q is distinct from r.qual or w is distinct from r.with_check then
      sentencia := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
      if q is distinct from r.qual then sentencia := sentencia || ' using (' || q || ')'; end if;
      if w is distinct from r.with_check then sentencia := sentencia || ' with check (' || w || ')'; end if;
      execute sentencia;
    end if;
  end loop;
end $$;

-- Índices en toda clave foránea de una columna que no tenga ya un índice que empiece por ella.
do $$
declare
  r record;
begin
  for r in
    select distinct cl.relname tabla, a.attname col
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.connamespace = 'public'::regnamespace
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
      )
    order by 1, 2
  loop
    execute format('create index if not exists %I on public.%I (%I)', left(r.tabla || '_' || r.col || '_fk', 63), r.tabla, r.col);
  end loop;
end $$;

-- Fechas por las que filtran las listas y las estadísticas
create index if not exists ventas_fecha_idx on public.ventas (fecha);
create index if not exists pedidos_fecha_idx on public.pedidos (fecha);
create index if not exists pagos_fecha_idx on public.pagos (fecha);

analyze;
