#!/usr/bin/env bash
# Corre supabase/tests/envios_despacho.test.sql en una base DESCARTABLE (nunca producción).
# Requisitos: Docker abierto y la imagen public.ecr.aws/supabase/postgres:17.6.1.166.
# La imagen trae los esquemas auth y storage vacíos: se crean aquí tablas mínimas de Storage
# y la función panel_es_admin, igual que en el proyecto.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-envios-sql-test}"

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
create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint,
                                            allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text,
                                            owner_id text, created_at timestamptz default now());
alter table storage.objects enable row level security;
grant select, insert on storage.objects to authenticated;
create or replace function public.panel_es_admin() returns boolean language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'boomart.3d@gmail.com';
$$;
grant execute on function public.panel_es_admin() to authenticated;
create table if not exists public.ventas_studio (nv text primary key, sale_id integer, vendido_en timestamptz default now(),
  cliente_nombre text default '', cliente_telefono text default '', cliente_pais text default '51', total numeric(10,2) default 0,
  abonado numeric(10,2) default 0, saldo numeric(10,2) default 0, productos jsonb default '[]', estado text default '',
  entrega text default '', fecha_prometida text default '', origen text default 'directa',
  finalizada boolean default false, eliminada boolean default false);
SQL
"${PSQL[@]}" < "$ROOT/migrations/202612160001_envios_despacho.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612160001_envios_despacho.sql"   # idempotente: se puede aplicar dos veces
"${PSQL[@]}" < "$ROOT/migrations/202612160002_envios_entregado.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612160003_envios_voucher_sin_guia.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612180001_envios_sin_clave_pago.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612180002_envios_montos.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612190001_envios_cobros.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612260001_envios_clave_retiro.sql"
"${PSQL[@]}" -t < "$HERE/envios_despacho.test.sql" 2>&1 | grep -E "NOTICE|ERROR|Falla" | sed -e 's/^psql:<stdin>:[0-9]*: //'
docker rm -f "$NAME" >/dev/null
