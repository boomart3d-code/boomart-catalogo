-- Quita por completo el ajedrez online. Para solo apagarlo: update public.ajedrez_ajustes set activo = false;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'ajedrez-limpieza') then perform cron.unschedule('ajedrez-limpieza'); end if;
exception when others then null;
end $$;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as r from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '\_ajedrez\_%' or p.proname like 'ajedrez\_%') loop
    execute 'drop function if exists ' || f.r || ' cascade';
  end loop;
end $$;
drop table if exists public.ajedrez_mensajes, public.ajedrez_salas, public.ajedrez_uso, public.ajedrez_ajustes;
