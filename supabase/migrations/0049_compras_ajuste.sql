-- 0049 · Compras: orden_compra_html no valida el rol (la usa solo enviar_orden_compra, que es security definer).
-- Se quita a authenticated para que nadie de la red pueda leer precios de una orden de compra.
revoke execute on function orden_compra_html(uuid) from public, anon, authenticated;
