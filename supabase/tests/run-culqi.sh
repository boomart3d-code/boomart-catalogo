#!/usr/bin/env bash
# Prueba del pago con Culqi (migración 202612110001) en una base DESCARTABLE (nunca producción).
# Arma el esquema vigente (registro web, pedidos y ruleta con cupones), aplica Culqi dos veces
# (idempotente), corre sus pruebas y las de pedidos/cupones (deben seguir pasando), y prueba la
# vuelta atrás. Requisitos: Docker abierto y la imagen public.ecr.aws/supabase/postgres:17.6.1.166.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-boomart-sql-test-culqi}"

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
  202612010001_ruleta_descuento.sql
  202612010002_ruleta_cupones.sql
  202612010003_ruleta_premios.sql
  202612010004_ruleta_pesos_privados.sql
)
for f in "${MIGS[@]}"; do
  src="$ROOT/migrations/$f"; [ "$f" = schema.sql ] && src="$ROOT/schema.sql"
  docker cp "$(cygpath -w "$src")" "$NAME:/tmp/$f"
done
for f in "$ROOT/migrations/202612110001_culqi_pagos.sql" "$ROOT/rollback/202612110001_culqi_pagos_rollback.sql" \
         "$HERE/culqi_pagos.test.sql" "$HERE/registro_web.test.sql"; do
  docker cp "$(cygpath -w "$f")" "$NAME:/tmp/$(basename "$f")"
done

psql() { docker exec -i "$NAME" psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

psql <<'SQL'
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
create or replace function public.panel_es_admin() returns boolean language sql stable set search_path = '' as $$
  select false;
$$;
SQL

for f in "${MIGS[@]}"; do echo "== $f"; psql -f "/tmp/$f"; done

echo "== Culqi (se aplica dos veces: debe ser idempotente)"
psql -f /tmp/202612110001_culqi_pagos.sql
psql -f /tmp/202612110001_culqi_pagos.sql
echo "== pruebas de Culqi"
printf 'begin;\n\\i /tmp/culqi_pagos.test.sql\nrollback;\n' | psql
echo "== registro_web con Culqi (debe seguir pasando)"
printf 'begin;\n\\i /tmp/registro_web.test.sql\nrollback;\n' | psql
echo "== vuelta atrás y reaplicación"
psql -f /tmp/202612110001_culqi_pagos_rollback.sql
printf 'begin;\n\\i /tmp/registro_web.test.sql\nrollback;\n' | psql
psql -f /tmp/202612110001_culqi_pagos.sql
printf 'begin;\n\\i /tmp/culqi_pagos.test.sql\nrollback;\n' | psql
echo "== TODAS LAS PRUEBAS PASARON =="
