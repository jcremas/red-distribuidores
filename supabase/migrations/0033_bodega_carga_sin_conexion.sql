-- =====================================================================
-- 0033 · Bodega: carga sin conexión
--   Lo que se carga en el celular sin señal queda en una cola del teléfono y se
--   envía después; si el envío se repite (se cortó a mitad de camino), no se
--   duplica. Los movimientos, rellenos y mediciones ya eran idempotentes; acá se
--   suma un id_cliente único a los controles de fermentación y a las pesadas.
-- Aditiva.
-- =====================================================================
alter table controles_fermentacion add column if not exists id_cliente text;
create unique index if not exists controles_fermentacion_id_cliente on controles_fermentacion (id_cliente);
alter table recepciones_uva add column if not exists id_cliente text;
create unique index if not exists recepciones_uva_id_cliente on recepciones_uva (id_cliente);
grant insert (id_cliente) on controles_fermentacion, recepciones_uva to authenticated;
