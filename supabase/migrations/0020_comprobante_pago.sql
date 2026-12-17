-- 0020 · Comprobante adjunto (opcional) al informar o registrar un pago de distribuidor
-- La imagen o PDF se sube desde el navegador al bucket privado `comprobantes`, en una carpeta con el
-- id del usuario que lo sube (`<auth.uid()>/<uuid>.<ext>`), y el pago guarda esa ruta.
-- Leer: internos, quien lo subió, o quien puede ver el pago que lo referencia (RLS de pagos).
-- Un distribuidor solo puede adjuntar archivos de su propia carpeta (trigger).

alter table pagos add column if not exists comprobante_archivo text;

create or replace function antes_comprobante_pago() returns trigger
language plpgsql set search_path = public as $$
begin
  new.comprobante_archivo := nullif(trim(new.comprobante_archivo), '');
  if new.comprobante_archivo is not null
     and (tg_op = 'INSERT' or new.comprobante_archivo is distinct from old.comprobante_archivo)
     and auth.uid() is not null and not es_interno()
     and new.comprobante_archivo not like auth.uid()::text || '/%' then
    raise exception 'El comprobante adjunto no es válido';
  end if;
  return new;
end $$;
drop trigger if exists t_antes_comprobante_pago on pagos;
create trigger t_antes_comprobante_pago before insert or update of comprobante_archivo on pagos
  for each row execute function antes_comprobante_pago();
revoke execute on function antes_comprobante_pago() from public, anon, authenticated;

do $$
begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('comprobantes', 'comprobantes', false, 10485760,
            array['image/png','image/jpeg','image/webp','image/gif','image/heic','application/pdf'])
    on conflict (id) do nothing;
    execute 'drop policy if exists comprobantes_lee on storage.objects';
    execute 'drop policy if exists comprobantes_sube on storage.objects';
    execute 'drop policy if exists comprobantes_borra on storage.objects';
    execute $p$create policy comprobantes_lee on storage.objects for select to authenticated
      using (bucket_id = 'comprobantes' and (public.es_interno()
             or (storage.foldername(name))[1] = auth.uid()::text
             or exists (select 1 from public.pagos p where p.comprobante_archivo = storage.objects.name)))$p$;
    execute $p$create policy comprobantes_sube on storage.objects for insert to authenticated
      with check (bucket_id = 'comprobantes' and (storage.foldername(name))[1] = auth.uid()::text
                  and (public.es_interno() or public.mi_distribuidor() is not null))$p$;
    execute $p$create policy comprobantes_borra on storage.objects for delete to authenticated
      using (bucket_id = 'comprobantes' and public.es_interno())$p$;
  end if;
end $$;
