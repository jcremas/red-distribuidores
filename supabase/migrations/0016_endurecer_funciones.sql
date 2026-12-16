-- 0016: limpieza de advertencias de seguridad de Supabase (sin cambios de lógica)
--  * search_path fijo en las funciones que no lo tenían (evita que un esquema ajeno cambie a qué objetos apuntan)
--  * pedido_facturado_fijo() es una función de trigger security definer: nadie tiene que poder llamarla por rpc
alter function bloquear_cambios() set search_path = public;
alter function sellar_autor() set search_path = public;
alter function fmt_ars(numeric) set search_path = public;
alter function etiqueta_medio(medio_pago) set search_path = public;
alter function renglones_deposito(jsonb) set search_path = public;
alter function html_esc(text) set search_path = public;
alter function plantilla_aviso(text, text, text, text, text) set search_path = public;
revoke execute on function pedido_facturado_fijo() from public, anon, authenticated;
