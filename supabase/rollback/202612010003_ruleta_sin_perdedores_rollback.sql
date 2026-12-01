-- VUELTA ATRÁS de 202612010003_ruleta_sin_perdedores.sql: restaura el sorteo con
-- «Suerte para la próxima» (5 %), exactamente como en 202612010001.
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
