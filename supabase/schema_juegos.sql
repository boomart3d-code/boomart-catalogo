-- Carnet de ajedrecista (boomart.pe/juegos/carnet): avance de los juegos de quien decide registrarse con Google.
-- Cada persona solo ve, cambia y borra su propia fila. Nada de esto se mezcla con clientes ni pedidos.
create table if not exists public.juego_perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  apodo text not null default '' check (char_length(apodo) <= 30),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) <= 30000),
  novedades boolean not null default false,            -- aceptó recibir correos de BoomArt
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
alter table public.juego_perfiles enable row level security;

drop policy if exists juego_perfil_propio on public.juego_perfiles;
create policy juego_perfil_propio on public.juego_perfiles for all to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

revoke all on public.juego_perfiles from anon, authenticated;
grant select, insert, delete on public.juego_perfiles to authenticated;
grant update (apodo, datos, novedades) on public.juego_perfiles to authenticated;
grant update (id) on public.juego_perfiles to authenticated;      -- lo pide el «guardar o actualizar»; la regla impide cambiarlo
grant select on public.juego_perfiles to service_role;

create or replace function public.juego_perfil_marca() returns trigger language plpgsql set search_path = '' as $$
begin new.actualizado := now(); return new; end $$;
drop trigger if exists juego_perfil_marca on public.juego_perfiles;
create trigger juego_perfil_marca before update on public.juego_perfiles for each row execute function public.juego_perfil_marca();
revoke all on function public.juego_perfil_marca() from public, anon, authenticated;
