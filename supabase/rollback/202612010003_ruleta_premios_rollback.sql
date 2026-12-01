-- VUELTA ATRÁS de 202612010003_ruleta_premios.sql: vuelve al sorteo con «Suerte para la
-- próxima» (202612010001) y a ruleta_girar de 202612010002. Los valores permitidos se dejan
-- ampliados (no estorban y conservan el historial).
create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
returns text language plpgsql volatile set search_path = '' as $$
declare b bytea; n bigint;
begin
  loop
    b := extensions.gen_random_bytes(4);
    n := ((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1)::bigint << 16)
          + (get_byte(b, 2)::bigint << 8) + get_byte(b, 3)::bigint) % 10000;
    if n < 4000 then return 'pct10';
    elsif n < 8000 then return 'pct5';
    elsif n < 8800 then
      if not coalesce(p_sin_regiro, false) then return 'otra_vez'; end if;
    elsif n < 9300 then return 'pct15';
    elsif n < 9800 then return 'sin_premio';
    else return 'pct20';
    end if;
  end loop;
end;
$$;
revoke all on function public._ruleta_sortear(boolean) from public, anon, authenticated;

create or replace function public.ruleta_girar(p_token text, p_dispositivo text, p_carrito jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text; c public.clientes_web%rowtype; g public.ruleta_giros%rowtype;
  v_disp text; v_ip text; v_res text; v_pct smallint; v_n integer; v_sit text;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('ok', false, 'error', 'token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select w.* into c from public.clientes_web w
    join public.clientes_web_tokens t on t.cliente_id = w.id
   where t.token_hash = v_hash;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'token'); end if;

  v_disp := public._ruleta_dispositivo_hash(p_dispositivo);
  if v_disp = '' then return jsonb_build_object('ok', false, 'error', 'dispositivo'); end if;
  if p_carrito is null or jsonb_typeof(p_carrito) <> 'array'
     or jsonb_array_length(p_carrito) < 1 or jsonb_array_length(p_carrito) > 60
     or length(p_carrito::text) > 20000 then
    return jsonb_build_object('ok', false, 'error', 'carrito');
  end if;
  v_ip := public._ruleta_ip_hash();

  -- Un giro a la vez por cliente y por dispositivo.
  perform pg_advisory_xact_lock(hashtext('ruleta-cliente:' || c.id::text));
  perform pg_advisory_xact_lock(hashtext('ruleta-disp:' || v_disp));

  select * into g from public.ruleta_giros where cliente_id = c.id order by creado_en desc limit 1 for update;
  v_sit := public._ruleta_situacion(g);

  if v_sit in ('activo', 'reservado', 'sin_premio', 'vencido') then
    -- Tiene cupón sin usar o espera una compra validada: no gira, ve su situación.
    return jsonb_build_object('ok', true, 'repetido', true) || public._ruleta_vista(g, v_sit);
  end if;

  if v_sit = 'disponible' then
    if exists (select 1 from public.ruleta_giros
                where dispositivo_hash = v_disp and cliente_id <> c.id
                  and creado_en > now() - interval '24 hours') then
      return jsonb_build_object('ok', false, 'error', 'bloqueado');
    end if;
    select count(*) into v_n from public.ruleta_giros
     where cliente_id = c.id and creado_en > now() - interval '24 hours';
    if v_n >= 3 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
    if v_ip <> '' then
      select count(*) into v_n from public.ruleta_giros
       where ip_hash = v_ip and creado_en > now() - interval '24 hours';
      if v_n >= 6 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
    end if;
    insert into public.ruleta_giros (cliente_id, telefono, dispositivo_hash, ip_hash, carrito)
    values (c.id, c.phone, v_disp, v_ip, p_carrito)
    returning * into g;
  end if;

  v_res := public._ruleta_sortear(g.tiradas >= 19);
  v_pct := case v_res when 'pct5' then 5 when 'pct10' then 10 when 'pct15' then 15 when 'pct20' then 20 else 0 end;

  update public.ruleta_giros
     set tiradas = tiradas + 1,
         historial = historial || v_res,
         estado = case when v_res = 'otra_vez' then 'regiro' when v_pct > 0 then 'activo' else 'sin_premio' end,
         premio = case when v_res = 'otra_vez' then '' else v_res end,
         porcentaje = v_pct,
         codigo = case when v_pct > 0 then public._ruleta_nuevo_codigo() end,
         vence_en = case when v_pct > 0 then public._ruleta_vencimiento() end,
         carrito = p_carrito,
         actualizado_en = now()
   where id = g.id
  returning * into g;

  if v_pct > 0 then
    insert into public.clientes_web_correos(cliente_id, tipo, ref, enviado_en)
    values (c.id, 'cupon_ruleta', g.codigo, 'epoch') on conflict do nothing;
    perform public._registro_web_disparar_correos(c.id);
  end if;

  return jsonb_build_object('ok', true, 'resultado', v_res) || public._ruleta_vista(g, public._ruleta_situacion(g));
exception when others then
  return jsonb_build_object('ok', false, 'error', 'interno');
end;
$$;
revoke all on function public.ruleta_girar(text, text, jsonb) from public;
grant execute on function public.ruleta_girar(text, text, jsonb) to anon, authenticated;
