#!/usr/bin/env bash
# Prueba de 202612180003_enlaces_compra.sql en una base DESCARTABLE (nunca producción). Datos ficticios.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-enlaces-sql-test}"
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test123 public.ecr.aws/supabase/postgres:17.6.1.166 >/dev/null
until docker exec "$NAME" pg_isready -U postgres -h localhost >/dev/null 2>&1; do sleep 2; done
sleep 4
PSQL=(docker exec -i "$NAME" psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" <<'SQL'
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;
create or replace function public.panel_es_admin() returns boolean language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@panel.test';
$$;
grant execute on function public.panel_es_admin() to authenticated;
create table public.pedidos_web (id uuid primary key default gen_random_uuid(),
  codigo text not null unique, cliente_id uuid, estado text not null default 'por_validar', items jsonb not null,
  subtotal numeric(10,2) default 0, total numeric(10,2) default 0, pago_con_tarjeta boolean default false,
  pago_pasarela text default '', alertas text[] default '{}', extras jsonb not null default '{}'::jsonb,
  cliente jsonb not null default '{}'::jsonb);
SQL
"${PSQL[@]}" < "$ROOT/migrations/202612180003_enlaces_compra.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612180003_enlaces_compra.sql"   # idempotente
"${PSQL[@]}" -t < "$HERE/enlaces.test.sql" 2>&1 | grep -E "NOTICE|ERROR|Falla" | sed -e 's/^psql:<stdin>:[0-9]*: //'
docker rm -f "$NAME" >/dev/null
