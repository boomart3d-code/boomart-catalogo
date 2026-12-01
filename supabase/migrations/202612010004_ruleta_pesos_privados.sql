-- Probabilidades de la ruleta en una tabla PRIVADA (pedido de Adrián, 2026-12-01). Sobre 202612010003.
--  * Las probabilidades ya no se escriben en el código: el sorteo las lee de public.ruleta_pesos.
--  * La tabla no tiene acceso para anon ni authenticated (RLS activo y sin políticas): solo la leen
--    las funciones del servidor. Así los porcentajes no quedan en el repositorio ni en la web.
--  * Los pesos vigentes se cargan aparte, directamente en Supabase, con un archivo que se guarda en
--    la carpeta privada del equipo (no en este repositorio). Para cambiarlos basta actualizar la tabla.
--  * El peso de cada premio es relativo (se recomienda que sumen 10 000). Si el giro ya agotó los
--    regiros (p_sin_regiro), «otra_vez» queda fuera del sorteo.
--  * Si la tabla estuviera vacía, el sorteo falla y ruleta_girar responde error 'interno' (no hay
--    premio por defecto). En producción la tabla se carga ANTES de aplicar esta migración.

create table if not exists public.ruleta_pesos (
  premio text primary key check (premio in ('pct5', 'pct10', 'otra_vez', 'pct15', 'pct20', 'pct25')),
  peso integer not null check (peso >= 0),
  actualizado_en timestamptz not null default now()
);
alter table public.ruleta_pesos enable row level security;
revoke all on table public.ruleta_pesos from public, anon, authenticated;

create or replace function public._ruleta_sortear(p_sin_regiro boolean default false)
returns text language plpgsql volatile set search_path = '' as $$
declare b bytea; n bigint; total bigint; acum bigint := 0; r record;
  sin_regiro boolean := coalesce(p_sin_regiro, false);
begin
  select coalesce(sum(peso), 0) into total from public.ruleta_pesos
   where peso > 0 and not (sin_regiro and premio = 'otra_vez');
  if total <= 0 then raise exception 'ruleta_pesos sin pesos'; end if;
  -- 48 bits aleatorios criptográficos: el sesgo del módulo es despreciable.
  b := extensions.gen_random_bytes(6);
  n := ((get_byte(b, 0)::bigint << 40) + (get_byte(b, 1)::bigint << 32) + (get_byte(b, 2)::bigint << 24)
        + (get_byte(b, 3)::bigint << 16) + (get_byte(b, 4)::bigint << 8) + get_byte(b, 5)::bigint) % total;
  for r in select premio, peso from public.ruleta_pesos
            where peso > 0 and not (sin_regiro and premio = 'otra_vez') order by premio loop
    acum := acum + r.peso;
    if n < acum then return r.premio; end if;
  end loop;
  raise exception 'ruleta_pesos inconsistente';
end;
$$;
revoke all on function public._ruleta_sortear(boolean) from public, anon, authenticated;
