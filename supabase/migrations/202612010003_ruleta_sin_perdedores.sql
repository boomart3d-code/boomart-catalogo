-- Ruleta sin perdedores (pedido de Adrián, 2026-12-01). Sobre 202612010002.
-- Se elimina «Suerte para la próxima»: su 5 % de probabilidad pasa al premio más bajo (5 %).
-- Nuevas probabilidades por giro (sobre 10 000):
--   10 % -> 40 %  ·  5 % -> 45 %  ·  «Gira otra vez» -> 8 %  ·  15 % -> 5 %  ·  20 % -> 2 %
-- Solo cambia el sorteo. 'sin_premio' sigue permitido en la tabla (historial / vuelta atrás).
create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
returns text language plpgsql volatile set search_path = '' as $$
declare b bytea; n bigint;
begin
  loop
    b := extensions.gen_random_bytes(4);
    n := ((get_byte(b, 0)::bigint << 24) + (get_byte(b, 1)::bigint << 16)
          + (get_byte(b, 2)::bigint << 8) + get_byte(b, 3)::bigint) % 10000;
    if n < 4000 then return 'pct10';
    elsif n < 8500 then return 'pct5';
    elsif n < 9300 then
      if not coalesce(p_sin_regiro, false) then return 'otra_vez'; end if;
    elsif n < 9800 then return 'pct15';
    else return 'pct20';
    end if;
  end loop;
end;
$$;
revoke all on function public._ruleta_sortear(boolean) from public, anon, authenticated;
