-- 0039: la app pasa a llamarse "Sistema Vitivinícola Integral".
-- Solo cambia el encabezado y el pie de la plantilla de los mails de aviso; el resto es igual a la 0015.

create or replace function plantilla_aviso(p_nombre text, p_titulo text, p_cuerpo text, p_url text, p_boton text)
returns text
language sql
immutable
set search_path = public
as $$
  select '<!doctype html><html><body style="margin:0;padding:0;background:#f4f4f5;font-family:Helvetica,Arial,sans-serif;color:#16161a">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0"><tr><td align="center">'
    || '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden">'
    || '<tr><td style="background:#16161a;padding:16px 24px;color:#ffffff;font-size:15px;font-weight:bold;letter-spacing:.5px">DESCOMUNAL <span style="font-weight:normal;color:#c9c9cf">· Sistema Vitivinícola Integral</span></td></tr>'
    || '<tr><td style="padding:24px">'
    || '<p style="margin:0 0 8px;font-size:14px;color:#55555c">Hola ' || html_esc(split_part(coalesce(p_nombre, ''), ' ', 1)) || ',</p>'
    || '<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#6b1f2a">' || html_esc(p_titulo) || '</h1>'
    || '<div style="font-size:14px;line-height:1.5">' || p_cuerpo || '</div>'
    || '<p style="margin:24px 0 0"><a href="' || html_esc(p_url) || '" style="display:inline-block;background:#6b1f2a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:bold">' || html_esc(p_boton) || '</a></p>'
    || '</td></tr>'
    || '<tr><td style="padding:16px 24px;border-top:1px solid #eeeeef;font-size:12px;color:#8a8a91">Aviso automático del Sistema Vitivinícola Integral de Descomunal. Podés dejar de recibirlos desde "Mi usuario".</td></tr>'
    || '</table></td></tr></table></body></html>'
$$;

revoke execute on function plantilla_aviso(text, text, text, text, text) from public, anon, authenticated;
