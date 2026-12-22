-- Se ejecuta dentro de una transacción en la base descartable (run-origen.sh). Nunca contra producción.
create temp table r(k text, ok boolean);
insert into public.customer_profile_submissions(draft_ref, import_code, edit_token_hash, status, full_name, phone, completed_at, consent_at)
values ('T-1', 'BA-11111', encode(extensions.digest(repeat('a', 64), 'sha256'), 'hex'), 'complete', 'Ana Ficticia', '955000111', now(), now()),
       ('T-2', 'BA-22222', encode(extensions.digest(repeat('b', 64), 'sha256'), 'hex'), 'draft', 'Sin Terminar', '955000222', null, now()),
       ('T-3', 'BA-33333', encode(extensions.digest(repeat('c', 64), 'sha256'), 'hex'), 'complete', 'Luis Ficticio', '51955000333', now(), now());
insert into public.web_eventos(vid, sid, pv, tipo, fuente, landing, creado) values
 ('visitante01', 'sesion0001', 'p1', 'visita', 'directo', '/', now() - interval '9 days'),
 ('visitante01', 'sesion0002', 'p2', 'visita', 'google', '/producto/x/', now() - interval '8 days'),
 ('visitante01', 'sesion0003', 'p3', 'visita', 'ig', '/', now() - interval '1 day'),
 ('visitante02', 'sesion0004', 'p4', 'visita', 'directo', '/amigo-secreto/', now()),
 ('visitante03', 'sesion0005', 'p5', 'visita', 'directo', '/', now());
set local role anon;
do $$ begin
  assert public.origen_guardar(repeat('a', 64), '', 'visitante01'), 'detecta';
  assert not public.origen_guardar(repeat('b', 64), 'tiktok', ''), 'sin terminar no guarda';
  assert not public.origen_guardar(repeat('z', 64), 'tiktok', ''), 'token ajeno';
  assert not public.origen_guardar('corto', 'tiktok', ''), 'token corto';
  assert not public.origen_guardar(repeat('c', 64), 'cualquier cosa', 'visitante03'), 'nada útil';
  begin perform * from public.origen_clientes; raise exception 'anon lee'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare o public.origen_clientes%rowtype; begin
  select * into o from public.origen_clientes where telefono = '955000111';
  assert o.detectado = 'google' and o.elegido = '', 'primer contacto con fuente, no el último';
  assert (select count(*) from public.origen_clientes) = 1, 'solo uno';
  perform public.origen_guardar(repeat('a', 64), 'TikTok ', 'visitante02');
  perform public.origen_guardar(repeat('a', 64), 'cliente', '');
  select * into o from public.origen_clientes where telefono = '955000111';
  assert o.detectado = 'google' and o.elegido = 'tiktok', 'conserva lo detectado y la primera respuesta';
  perform public.origen_guardar(repeat('c', 64), '', 'visitante02');
  assert (select detectado from public.origen_clientes where telefono = '955000333') = 'amigo_secreto', 'amigo secreto y teléfono sin 51';
  assert public._origen_etiqueta('correo-ruleta', '/') is null and public._origen_etiqueta('meta', '/') = 'anuncio_meta' and public._origen_etiqueta('blog.pe', '/') = 'otro', 'etiquetas';
end $$;
