#!/usr/bin/env bash
# Prueba de 202612190002_panel_venta.sql en una base DESCARTABLE (nunca producción). Datos ficticios.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-panel-venta-sql-test}"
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
create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
create or replace function public.panel_es_admin() returns boolean language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@panel.test';
$$;
grant execute on function public.panel_es_admin() to authenticated;
create table public.customer_profile_submissions (id uuid primary key default gen_random_uuid(), import_code text, status text,
  full_name text, phone text, document_type text, document_number text, email text, delivery_method text,
  local_address text, local_district text, local_reference text, shalom_name text, shalom_address text,
  shalom_department text, shalom_province text, shalom_district text, ship_to_other boolean default false,
  recipient_name text, recipient_document_type text, recipient_document_number text, recipient_phone text,
  recipient_email text, updated_at timestamptz default now(), imported_at timestamptz, revoked_at timestamptz);
create table public.pedidos_web (id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^W-[A-HJ-NP-Z2-9]{5}$'), cliente_id uuid not null,
  estado text not null default 'por_validar', items jsonb not null, subtotal numeric(10,2) default 0,
  descuento numeric(10,2) default 0, total numeric(10,2) default 0, cupon boolean default false,
  metodo_pago text default '', metodo_pago_label text default '', modalidad text default 'total',
  monto_a_pagar numeric(10,2) default 0, pago_con_tarjeta boolean default false, destino text default '',
  cliente jsonb not null, alertas text[] default '{}', pago_verificado boolean default false, pago_ref text default '',
  pago_pasarela text default '', studio_nv text default '', motivo text default '', creado_en timestamptz default now());
SQL
"${PSQL[@]}" < "$ROOT/migrations/202612190002_panel_venta.sql"
"${PSQL[@]}" < "$ROOT/migrations/202612190002_panel_venta.sql"   # idempotente
"${PSQL[@]}" -t < "$HERE/panel_venta.test.sql" 2>&1 | grep -E "NOTICE|ERROR|Falla" | sed -e 's/^psql:<stdin>:[0-9]*: //'
docker rm -f "$NAME" >/dev/null
