#!/usr/bin/env bash
# Prueba del origen de clientes (migración 202612230001) en una base DESCARTABLE (nunca producción).
# Requisitos: Docker abierto y la imagen public.ecr.aws/supabase/postgres:17.6.1.166.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-boomart-sql-test-origen}"

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test123 public.ecr.aws/supabase/postgres:17.6.1.166 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
until docker exec "$NAME" pg_isready -U postgres -h localhost >/dev/null 2>&1; do sleep 2; done
sleep 3

MIGS=(
  schema.sql
  202610110001_recordatorios_registro.sql
  202610140001_registro_clientes.sql
  202610140002_registro_clientes_endurecer.sql
  202610150001_registro_web.sql
  202610160002_pedidos_web.sql
  202611220001_registro_cliente_olva.sql
  202611220002_registro_web_olva.sql
  202611300001_registro_destinatario.sql
  schema_analitica.sql
)
for f in "${MIGS[@]}"; do
  src="$ROOT/migrations/$f"; case "$f" in schema*) src="$ROOT/$f";; esac
  docker cp "$(cygpath -w "$src")" "$NAME:/tmp/$f"
done
for f in "$ROOT/migrations/202612230001_origen_clientes.sql" "$ROOT/rollback/202612230001_origen_clientes_rollback.sql" "$HERE/origen_clientes.test.sql" "$HERE/registro_web.test.sql"; do
  docker cp "$(cygpath -w "$f")" "$NAME:/tmp/$(basename "$f")"
done
psql() { docker exec -i "$NAME" psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql <<'SQL'
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
create or replace function public.panel_es_admin() returns boolean language sql stable set search_path = '' as $$ select false; $$;
SQL
for f in "${MIGS[@]}"; do psql -f "/tmp/$f" 2>&1 | grep -iE "error" || true; done
t() { echo "== $1"; printf 'begin;\n\\i /tmp/%s\nrollback;\n' "$1" | psql; }
echo "== migración (dos veces: idempotente)"
psql -f /tmp/202612230001_origen_clientes.sql; psql -f /tmp/202612230001_origen_clientes.sql
t origen_clientes.test.sql; t registro_web.test.sql
echo "== vuelta atrás y reaplicación"
psql -f /tmp/202612230001_origen_clientes_rollback.sql; t registro_web.test.sql
psql -f /tmp/202612230001_origen_clientes.sql; t origen_clientes.test.sql
echo "== TODAS LAS PRUEBAS PASARON =="
