-- Rotulos de envio para imprimir desde el telefono (boomart.pe/panel/envios/).
-- Studio los sube con la clave de servicio; el equipo de envios solo puede leerlos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('envios-rotulos', 'envios-rotulos', false, 2097152, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists envios_rotulos_ver on storage.objects;
create policy envios_rotulos_ver on storage.objects for select to authenticated
  using (bucket_id = 'envios-rotulos' and public.envios_puede());
