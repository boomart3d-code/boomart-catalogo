-- Ajedrez online con un amigo (pedido de Adrián, 2026-12-31).
--
--  * Una sala por enlace: quien la crea elige su casa y el tiempo (1 a 60 min por jugador); el amigo entra con otra casa.
--  * El servidor manda: guarda las jugadas, el reloj y el resultado. Las jugadas las valida la función ajedrez-mover con las
--    mismas reglas del juego; aquí solo se anotan (nadie más puede hacerlo).
--  * Reloj: corre solo en el turno de cada uno y empieza después de la primera jugada de ambos. Si alguien no hace su primera
--    jugada en 2 minutos, la sala se cancela sin perdedor. Sin tiempo se pierde (tablas si el rival no puede dar mate).
--  * Chat y emojis entre los dos. No existe «pista» ni «deshacer» en estas partidas.
--  * Límites: partidas por día en total, salas por aparato y por conexión, y un interruptor (public.ajedrez_ajustes).
--  * Privacidad: sin correo ni teléfono. Solo el nombre que quieran escribir, y códigos irreversibles del aparato y la conexión.
--    Todo se borra a los 7 días.
--
-- Seguridad: las tablas no se leen ni se escriben desde el navegador (RLS forzado, sin políticas). Cada jugador tiene una llave
-- secreta que genera su aparato; aquí solo se guarda su huella. No toca pedidos, pagos ni clientes.

create table if not exists public.ajedrez_ajustes (
  id boolean primary key default true check (id),
  activo boolean not null default true,
  partidas_dia int not null default 50,
  partidas_aparato int not null default 5,
  salas_conexion int not null default 20,
  salas_dia int not null default 300
);
insert into public.ajedrez_ajustes(id) values (true) on conflict do nothing;

create table if not exists public.ajedrez_uso (dia date primary key, partidas int not null default 0);

create table if not exists public.ajedrez_salas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  estado text not null default 'espera' check (estado in ('espera', 'jugando', 'fin', 'cancelada')),
  v int not null default 1,                       -- sube con cada cambio: así el navegador sabe si le falta algo
  partida int not null default 1,                 -- sube con cada revancha
  minutos smallint not null check (minutos between 1 and 60),
  nombre1 text not null default '', nombre2 text not null default '',
  casa1 text not null, casa2 text not null default '',
  llave1 text not null, llave2 text not null default '',
  visto1 timestamptz not null default now(), visto2 timestamptz,
  blancas smallint not null default 2,            -- empieza el invitado (seguro está mirando); en la revancha se cambia
  jugadas text not null default '', n int not null default 0, turno text not null default 'w' check (turno in ('w', 'b')),
  reloj_w int not null default 0, reloj_b int not null default 0,   -- milisegundos que le quedan a cada lado
  turno_desde timestamptz,
  puede_w boolean not null default true, puede_b boolean not null default true,   -- si le queda material para dar mate
  tablas_de smallint not null default 0, tablas_n int not null default -99, revancha_de smallint not null default 0,
  fin text not null default '', ganador text not null default '' check (ganador in ('', 'w', 'b')),
  aparato_hash text not null default '', conexion_hash text not null default '',
  creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now()
);
create index if not exists ajedrez_salas_aparato_idx on public.ajedrez_salas(aparato_hash, creado_en desc);
create index if not exists ajedrez_salas_conexion_idx on public.ajedrez_salas(conexion_hash, creado_en desc);
create index if not exists ajedrez_salas_creado_idx on public.ajedrez_salas(creado_en);
create index if not exists ajedrez_salas_actualizado_idx on public.ajedrez_salas(actualizado_en);

create table if not exists public.ajedrez_mensajes (
  id bigint generated always as identity primary key,
  sala_id uuid not null references public.ajedrez_salas(id) on delete cascade,
  de smallint not null check (de in (1, 2)),
  tipo text not null check (tipo in ('texto', 'emoji')),
  texto text not null check (char_length(texto) between 1 and 120),
  creado_en timestamptz not null default clock_timestamp()
);
create index if not exists ajedrez_mensajes_sala_idx on public.ajedrez_mensajes(sala_id, id);

do $$ declare t text; begin
  foreach t in array array['ajedrez_ajustes', 'ajedrez_uso', 'ajedrez_salas', 'ajedrez_mensajes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------- piezas internas ----------
create or replace function public._ajedrez_huella(p text) returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest('boomart-ajedrez:' || p, 'sha256'), 'hex');
$$;

create or replace function public._ajedrez_conexion() returns text language plpgsql stable set search_path = '' as $$
declare v text := '';
begin
  begin
    v := trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1));
  exception when others then v := '';
  end;
  return case when v = '' then '' else public._ajedrez_huella('ip:' || v) end;
end; $$;

-- nombre o mensaje: sin caracteres de control ni invisibles, espacios seguidos en uno
create or replace function public._ajedrez_limpia(p text, p_max int) returns text language sql immutable set search_path = '' as $$
  select btrim(left(btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\x01-\x1F\x7F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]+', ' ', 'g'), '\s+', ' ', 'g')), p_max));
$$;

-- aviso al otro aparato: solo dice «hay algo nuevo»; los datos se leen siempre con la llave
create or replace function public._ajedrez_avisa(p_codigo text) returns void language plpgsql set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'cambio', 'ajedrez:' || p_codigo, false);
exception when others then null;
end; $$;

create or replace function public._ajedrez_quien(s public.ajedrez_salas, p_llave text) returns int language sql stable set search_path = '' as $$
  select case when coalesce(p_llave, '') !~ '^[0-9a-f]{64}$' then 0
              when public._ajedrez_huella(p_llave) = s.llave1 then 1
              when s.llave2 <> '' and public._ajedrez_huella(p_llave) = s.llave2 then 2 else 0 end;
$$;

-- lo que le queda en el reloj a quien le toca (medio segundo de cortesía por la señal)
create or replace function public._ajedrez_queda(s public.ajedrez_salas) returns int language sql stable set search_path = '' as $$
  select case when s.turno = 'w' then s.reloj_w else s.reloj_b end
       - case when s.estado = 'jugando' and s.n >= 2 then greatest(0, (extract(epoch from clock_timestamp() - s.turno_desde) * 1000)::int - 500) else 0 end;
$$;

-- pone la sala al día: espera vencida, primera jugada que no llegó o tiempo agotado
create or replace function public._ajedrez_al_dia(p_id uuid) returns public.ajedrez_salas language plpgsql set search_path = '' as $$
declare s public.ajedrez_salas; v_otro text; v_puede boolean;
begin
  select * into s from public.ajedrez_salas where id = p_id for update;
  if s.estado = 'espera' and s.creado_en < now() - interval '1 hour' then
    update public.ajedrez_salas set estado = 'cancelada', fin = 'sin_rival', v = v + 1, actualizado_en = now() where id = p_id returning * into s;
  elsif s.estado = 'jugando' and s.n < 2 and s.turno_desde < clock_timestamp() - interval '2 minutes' then
    update public.ajedrez_salas set estado = 'cancelada', fin = 'sin_empezar', v = v + 1, actualizado_en = now() where id = p_id returning * into s;
    perform public._ajedrez_avisa(s.codigo);
  elsif s.estado = 'jugando' and s.n >= 2 and public._ajedrez_queda(s) <= 0 then
    v_otro := case when s.turno = 'w' then 'b' else 'w' end;
    v_puede := case when s.turno = 'w' then s.puede_b else s.puede_w end;
    update public.ajedrez_salas set estado = 'fin', fin = case when v_puede then 'tiempo' else 'tiempo_tablas' end, ganador = case when v_puede then v_otro else '' end,
      reloj_w = case when s.turno = 'w' then 0 else reloj_w end, reloj_b = case when s.turno = 'b' then 0 else reloj_b end,
      tablas_de = 0, v = v + 1, actualizado_en = now() where id = p_id returning * into s;
    perform public._ajedrez_avisa(s.codigo);
  end if;
  return s;
end; $$;

create or replace function public._ajedrez_vista(s public.ajedrez_salas, p_yo int, p_v int, p_mensaje bigint) returns jsonb language plpgsql stable set search_path = '' as $$
declare v_corre text := case when s.estado = 'jugando' and s.n >= 2 then s.turno else '' end; v_queda int := greatest(0, public._ajedrez_queda(s));
begin
  return jsonb_build_object('ok', true, 'codigo', s.codigo, 'estado', s.estado, 'v', s.v, 'partida', s.partida, 'yo', p_yo, 'blancas', s.blancas, 'minutos', s.minutos,
    'n', s.n, 'turno', s.turno, 'corre', v_corre,
    'reloj', jsonb_build_object('w', case when v_corre = 'w' then v_queda else s.reloj_w end, 'b', case when v_corre = 'b' then v_queda else s.reloj_b end),
    'primera', case when s.estado = 'jugando' and s.n < 2 then greatest(0, 120 - extract(epoch from clock_timestamp() - s.turno_desde)::int) end,
    'jugadores', jsonb_build_array(
      jsonb_build_object('nombre', s.nombre1, 'casa', s.casa1, 'enlinea', s.visto1 > now() - interval '45 seconds'),
      jsonb_build_object('nombre', s.nombre2, 'casa', s.casa2, 'enlinea', coalesce(s.visto2 > now() - interval '45 seconds', false))),
    'tablas_de', s.tablas_de, 'revancha_de', s.revancha_de, 'fin', s.fin, 'ganador', s.ganador,
    'mensajes', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'de', m.de, 'tipo', m.tipo, 'texto', m.texto) order by m.id), '[]'::jsonb)
                   from (select * from public.ajedrez_mensajes where sala_id = s.id and id > coalesce(p_mensaje, 0) order by id desc limit 60) m))
    || case when p_v is distinct from s.v then jsonb_build_object('jugadas', s.jugadas) else '{}'::jsonb end;
end; $$;

-- suma una partida al día; falso si ya se llegó al tope
create or replace function public._ajedrez_cuenta() returns boolean language plpgsql set search_path = '' as $$
declare v_tope int; v int; v_dia date := (now() at time zone 'America/Lima')::date;
begin
  select partidas_dia into v_tope from public.ajedrez_ajustes where activo;
  if coalesce(v_tope, 0) < 1 then return false; end if;
  insert into public.ajedrez_uso as u(dia, partidas) values (v_dia, 1)
    on conflict (dia) do update set partidas = u.partidas + 1 where u.partidas < v_tope returning partidas into v;
  return v is not null;
end; $$;

-- ---------- lo que llama el navegador ----------
create or replace function public.ajedrez_crear(p_casa text, p_minutos int, p_nombre text, p_llave text, p_aparato text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.ajedrez_ajustes; s public.ajedrez_salas; v_ap text; v_con text; v_cod text; v_hoy int; b bytea;
begin
  if p_casa is null or p_casa not in ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin') or p_minutos is null or p_minutos not between 1 and 60
     or coalesce(p_llave, '') !~ '^[0-9a-f]{64}$' or coalesce(p_aparato, '') !~ '^[0-9a-f]{32}$' then
    return jsonb_build_object('ok', false, 'error', 'datos');
  end if;
  select * into a from public.ajedrez_ajustes;
  if not coalesce(a.activo, false) then return jsonb_build_object('ok', false, 'error', 'cerrado'); end if;
  select partidas into v_hoy from public.ajedrez_uso where dia = (now() at time zone 'America/Lima')::date;
  if coalesce(v_hoy, 0) >= a.partidas_dia or (select count(*) from public.ajedrez_salas where creado_en > now() - interval '24 hours') >= a.salas_dia then
    return jsonb_build_object('ok', false, 'error', 'llenas');
  end if;
  v_ap := public._ajedrez_huella('ap:' || p_aparato); v_con := public._ajedrez_conexion();
  perform pg_advisory_xact_lock(hashtext('ajedrez' || v_ap));
  if (select count(*) from public.ajedrez_salas where aparato_hash = v_ap and llave2 <> '' and creado_en > now() - interval '24 hours') >= a.partidas_aparato
     or (v_con <> '' and (select count(*) from public.ajedrez_salas where conexion_hash = v_con and creado_en > now() - interval '24 hours') >= a.salas_conexion) then
    return jsonb_build_object('ok', false, 'error', 'tope');
  end if;
  -- una sola sala en espera por aparato
  update public.ajedrez_salas set estado = 'cancelada', fin = 'cancelada', v = v + 1, actualizado_en = now() where aparato_hash = v_ap and estado = 'espera';
  loop
    b := extensions.gen_random_bytes(8); v_cod := '';
    for i in 0..7 loop v_cod := v_cod || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(b, i) % 31 + 1, 1); end loop;
    exit when not exists (select 1 from public.ajedrez_salas where codigo = v_cod);
  end loop;
  insert into public.ajedrez_salas(codigo, minutos, nombre1, casa1, llave1, reloj_w, reloj_b, aparato_hash, conexion_hash)
    values (v_cod, p_minutos, public._ajedrez_limpia(p_nombre, 12), p_casa, public._ajedrez_huella(p_llave), p_minutos * 60000, p_minutos * 60000, v_ap, v_con) returning * into s;
  return public._ajedrez_vista(s, 1, null, 0);
end; $$;

-- sin llave válida solo se ve la invitación (nombre, casa y tiempo) mientras la sala espera
create or replace function public.ajedrez_ver(p_codigo text, p_llave text default '', p_v int default null, p_mensaje bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ajedrez_salas; yo int;
begin
  select * into s from public.ajedrez_salas where codigo = upper(coalesce(p_codigo, ''));
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if (s.estado = 'espera' and s.creado_en < now() - interval '1 hour') or (s.estado = 'jugando' and ((s.n < 2 and s.turno_desde < clock_timestamp() - interval '2 minutes') or (s.n >= 2 and public._ajedrez_queda(s) <= 0))) then
    s := public._ajedrez_al_dia(s.id);
  end if;
  yo := public._ajedrez_quien(s, p_llave);
  if yo = 0 then
    if s.estado = 'espera' then return jsonb_build_object('ok', true, 'estado', 'espera', 'yo', 0, 'codigo', s.codigo, 'nombre', s.nombre1, 'casa', s.casa1, 'minutos', s.minutos); end if;
    return jsonb_build_object('ok', false, 'error', case when s.estado = 'cancelada' then 'no_existe' else 'ocupada' end);
  end if;
  if yo = 1 and s.visto1 < now() - interval '10 seconds' then update public.ajedrez_salas set visto1 = now() where id = s.id returning * into s;
  elsif yo = 2 and s.visto2 < now() - interval '10 seconds' then update public.ajedrez_salas set visto2 = now() where id = s.id returning * into s; end if;
  return public._ajedrez_vista(s, yo, p_v, p_mensaje);
end; $$;

create or replace function public.ajedrez_unir(p_codigo text, p_casa text, p_nombre text, p_llave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ajedrez_salas; v_id uuid;
begin
  if p_casa is null or p_casa not in ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin') or coalesce(p_llave, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'datos');
  end if;
  select id into v_id from public.ajedrez_salas where codigo = upper(coalesce(p_codigo, ''));
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  s := public._ajedrez_al_dia(v_id);
  if public._ajedrez_quien(s, p_llave) > 0 then return public._ajedrez_vista(s, public._ajedrez_quien(s, p_llave), null, 0); end if;
  if s.estado = 'cancelada' then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if s.estado <> 'espera' then return jsonb_build_object('ok', false, 'error', 'ocupada'); end if;
  if s.casa1 = p_casa then return jsonb_build_object('ok', false, 'error', 'casa'); end if;
  if not public._ajedrez_cuenta() then return jsonb_build_object('ok', false, 'error', 'llenas'); end if;
  update public.ajedrez_salas set estado = 'jugando', casa2 = p_casa, nombre2 = public._ajedrez_limpia(p_nombre, 12), llave2 = public._ajedrez_huella(p_llave),
    visto2 = now(), turno_desde = clock_timestamp(), v = v + 1, actualizado_en = now() where id = v_id returning * into s;
  perform public._ajedrez_avisa(s.codigo);
  return public._ajedrez_vista(s, 2, null, 0);
end; $$;

create or replace function public.ajedrez_decir(p_codigo text, p_llave text, p_tipo text, p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ajedrez_salas; yo int; v_texto text := public._ajedrez_limpia(p_texto, 120); v_ult timestamptz; v_total int; v_id bigint;
begin
  select * into s from public.ajedrez_salas where codigo = upper(coalesce(p_codigo, '')) for update;
  yo := case when s.id is null then 0 else public._ajedrez_quien(s, p_llave) end;
  if yo = 0 then return jsonb_build_object('ok', false, 'error', 'llave'); end if;
  if s.estado not in ('jugando', 'fin') then return jsonb_build_object('ok', false, 'error', 'cerrada'); end if;
  if v_texto = '' or p_tipo is null or p_tipo not in ('texto', 'emoji') or (p_tipo = 'emoji' and v_texto not in
     ('campeon', 'fuerza', 'enllamas', 'nopuede', 'encanta', 'llorando', 'explota', 'carcajada', 'facil', 'bostezo', 'gallina', 'chau')) then
    return jsonb_build_object('ok', false, 'error', 'datos');
  end if;
  select max(creado_en) filter (where de = yo), count(*) into v_ult, v_total from public.ajedrez_mensajes where sala_id = s.id;
  if v_total >= 400 then return jsonb_build_object('ok', false, 'error', 'muchos'); end if;
  if v_ult > clock_timestamp() - (case when p_tipo = 'emoji' then interval '1500 milliseconds' else interval '700 milliseconds' end) then
    return jsonb_build_object('ok', false, 'error', 'despacio');
  end if;
  insert into public.ajedrez_mensajes(sala_id, de, tipo, texto) values (s.id, yo, p_tipo, v_texto) returning id into v_id;
  perform public._ajedrez_avisa(s.codigo);
  return jsonb_build_object('ok', true, 'id', v_id, 'texto', v_texto);
end; $$;

create or replace function public.ajedrez_accion(p_codigo text, p_llave text, p_accion text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ajedrez_salas; yo int; v_id uuid; v_lado text;
begin
  select id into v_id from public.ajedrez_salas where codigo = upper(coalesce(p_codigo, ''));
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  s := public._ajedrez_al_dia(v_id); yo := public._ajedrez_quien(s, p_llave);
  if yo = 0 then return jsonb_build_object('ok', false, 'error', 'llave'); end if;
  v_lado := case when s.blancas = yo then 'w' else 'b' end;
  if p_accion = 'cancelar' and s.estado = 'espera' then
    update public.ajedrez_salas set estado = 'cancelada', fin = 'cancelada' where id = v_id;
  elsif p_accion = 'rendirse' and s.estado = 'jugando' then
    if s.n < 2 then update public.ajedrez_salas set estado = 'cancelada', fin = 'sin_empezar' where id = v_id;
    else update public.ajedrez_salas set estado = 'fin', fin = 'rendicion', ganador = case when v_lado = 'w' then 'b' else 'w' end, tablas_de = 0,
      reloj_w = case when s.turno = 'w' then public._ajedrez_queda(s) else reloj_w end, reloj_b = case when s.turno = 'b' then public._ajedrez_queda(s) else reloj_b end where id = v_id; end if;
  elsif p_accion = 'tablas' and s.estado = 'jugando' and s.tablas_de = 3 - yo then       -- aceptar
    update public.ajedrez_salas set estado = 'fin', fin = 'acuerdo', ganador = '', tablas_de = 0 where id = v_id;
  elsif p_accion = 'tablas' and s.estado = 'jugando' and s.tablas_de = 0 then            -- ofrecer: una vez cada 6 jugadas
    if s.n < 2 or s.n < s.tablas_n + 6 then return jsonb_build_object('ok', false, 'error', 'pronto'); end if;
    update public.ajedrez_salas set tablas_de = yo, tablas_n = s.n where id = v_id;
  elsif p_accion = 'sin_tablas' and s.estado = 'jugando' and s.tablas_de = 3 - yo then
    update public.ajedrez_salas set tablas_de = 0 where id = v_id;
  elsif p_accion = 'revancha' and s.estado = 'fin' and s.revancha_de = 3 - yo then       -- los dos quieren: se cambian los colores
    if not public._ajedrez_cuenta() then return jsonb_build_object('ok', false, 'error', 'llenas'); end if;
    update public.ajedrez_salas set estado = 'jugando', partida = partida + 1, blancas = 3 - blancas, jugadas = '', n = 0, turno = 'w', reloj_w = minutos * 60000, reloj_b = minutos * 60000,
      turno_desde = clock_timestamp(), puede_w = true, puede_b = true, tablas_de = 0, tablas_n = -99, revancha_de = 0, fin = '', ganador = '' where id = v_id;
  elsif p_accion = 'revancha' and s.estado = 'fin' and s.revancha_de = 0 then
    update public.ajedrez_salas set revancha_de = yo where id = v_id;
  elsif p_accion = 'irse' and s.estado = 'fin' and s.revancha_de <> -1 then              -- ya no habrá revancha
    update public.ajedrez_salas set revancha_de = -1 where id = v_id;
  else
    return public._ajedrez_vista(s, yo, null, 0);                                        -- ya no aplica: se devuelve cómo está todo
  end if;
  update public.ajedrez_salas set v = v + 1, actualizado_en = now() where id = v_id returning * into s;
  perform public._ajedrez_avisa(s.codigo);
  return public._ajedrez_vista(s, yo, null, 0);
end; $$;

-- ---------- solo para la función ajedrez-mover (llave de servicio) ----------
create or replace function public.ajedrez_srv_leer(p_codigo text, p_llave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ajedrez_salas; yo int;
begin
  select * into s from public.ajedrez_salas where codigo = upper(coalesce(p_codigo, ''));
  yo := case when s.id is null then 0 else public._ajedrez_quien(s, p_llave) end;
  if yo = 0 then return jsonb_build_object('ok', false, 'error', 'llave'); end if;
  return jsonb_build_object('ok', true, 'estado', s.estado, 'jugadas', s.jugadas, 'n', s.n, 'partida', s.partida, 'lado', case when s.blancas = yo then 'w' else 'b' end);
end; $$;

create or replace function public.ajedrez_srv_anotar(p_codigo text, p_llave text, p_partida int, p_n int, p_jugada text, p_fin text, p_ganador text, p_puede_w boolean, p_puede_b boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ajedrez_salas; yo int; v_id uuid; v_queda int;
begin
  select id into v_id from public.ajedrez_salas where codigo = upper(coalesce(p_codigo, ''));
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'llave'); end if;
  s := public._ajedrez_al_dia(v_id); yo := public._ajedrez_quien(s, p_llave);
  if yo = 0 then return jsonb_build_object('ok', false, 'error', 'llave'); end if;
  if s.estado = 'jugando' and s.partida = p_partida and s.n = p_n and s.turno = (case when s.blancas = yo then 'w' else 'b' end) then
    v_queda := public._ajedrez_queda(s);
    update public.ajedrez_salas set jugadas = btrim(jugadas || ' ' || p_jugada), n = n + 1, turno = case when s.turno = 'w' then 'b' else 'w' end,
      reloj_w = case when s.turno = 'w' then v_queda else reloj_w end, reloj_b = case when s.turno = 'b' then v_queda else reloj_b end,
      turno_desde = clock_timestamp(), puede_w = p_puede_w, puede_b = p_puede_b,
      tablas_de = case when s.tablas_de = 3 - yo then 0 else s.tablas_de end,            -- mover es decir que no a las tablas
      estado = case when p_fin <> '' then 'fin' else 'jugando' end, fin = p_fin, ganador = p_ganador, v = v + 1, actualizado_en = now()
      where id = v_id returning * into s;
    perform public._ajedrez_avisa(s.codigo);
  end if;
  return public._ajedrez_vista(s, yo, null, 0);
end; $$;

-- ---------- permisos ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as r, p.proname as n from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '\_ajedrez\_%' or p.proname like 'ajedrez\_%') loop
    execute 'revoke all on function ' || f.r || ' from public, anon, authenticated, service_role';
    if f.n like 'ajedrez\_srv\_%' then execute 'grant execute on function ' || f.r || ' to service_role';
    elsif f.n like 'ajedrez\_%' then execute 'grant execute on function ' || f.r || ' to anon, authenticated'; end if;
  end loop;
end $$;

-- ---------- limpieza diaria: todo se borra a los 7 días ----------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ajedrez-limpieza', '23 9 * * *', $c$
      delete from public.ajedrez_salas where actualizado_en < now() - interval '7 days';
      delete from public.ajedrez_uso where dia < current_date - 90;
    $c$);
  end if;
end $$;
