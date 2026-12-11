#!/usr/bin/env bash
# Prueba de la ruleta para pago en línea (migración 202612120001) en una base DESCARTABLE (nunca producción).
# Arma el esquema vigente (registro web, pedidos, ruleta y Culqi), aplica 202612120001 dos veces
# (idempotente), corre sus pruebas y las de Culqi, pesos y registro web (deben seguir pasando), y
# prueba la vuelta atrás. Requisitos: Docker abierto y la imagen public.ecr.aws/supabase/postgres:17.6.1.166.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-boomart-sql-test-ruleta-linea}"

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
  202612110001_culqi_pagos.sql
)
for f in "${MIGS[@]}"; do
  src="$ROOT/migrations/$f"; [ "$f" = schema.sql ] && src="$ROOT/schema.sql"
  docker cp "$(cygpath -w "$src")" "$NAME:/tmp/$f"
done
for f in "$ROOT/migrations/202612120001_ruleta_pago_linea.sql" "$ROOT/rollback/202612120001_ruleta_pago_linea_rollback.sql" \
         "$HERE/ruleta_pago_linea.test.sql" "$HERE/culqi_pagos.test.sql" "$HERE/ruleta_pesos.test.sql" "$HERE/registro_web.test.sql"; do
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

t() { printf 'begin;\n\\i /tmp/%s\nrollback;\n' "$1" | psql; }
echo "== ruleta en línea (se aplica dos veces: debe ser idempotente)"
psql -f /tmp/202612120001_ruleta_pago_linea.sql
psql -f /tmp/202612120001_ruleta_pago_linea.sql
echo "== pruebas de la ruleta en línea"; t ruleta_pago_linea.test.sql
echo "== Culqi sin cupón (debe seguir pasando)"; t culqi_pagos.test.sql
echo "== pesos privados (debe seguir pasando)"; t ruleta_pesos.test.sql
echo "== registro_web (debe seguir pasando)"; t registro_web.test.sql
echo "== vuelta atrás: Culqi, pesos y registro siguen pasando"
psql -f /tmp/202612120001_ruleta_pago_linea_rollback.sql
t culqi_pagos.test.sql; t ruleta_pesos.test.sql; t registro_web.test.sql
echo "== reaplicación"
psql -f /tmp/202612120001_ruleta_pago_linea.sql
t ruleta_pago_linea.test.sql
echo "== TODAS LAS PRUEBAS PASARON =="
