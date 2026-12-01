#!/usr/bin/env bash
# Prueba de la ruleta de descuento (migración 202612010001) en una base DESCARTABLE (nunca
# producción). Arma el esquema con schema.sql y las migraciones del registro web y de pedidos,
# corre las pruebas vigentes de pedidos_web ANTES de la ruleta (comportamiento actual),
# aplica la ruleta dos veces (idempotente), y corre las pruebas del registro (deben seguir
# pasando) y las de la ruleta. Al final prueba la vuelta atrás.
# Requisitos: Docker abierto y la imagen public.ecr.aws/supabase/postgres:17.6.1.166.
set -euo pipefail
export MSYS_NO_PATHCONV=1  # Git Bash en Windows: no convertir /tmp a ruta de Windows
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
NAME="${1:-boomart-sql-test-ruleta}"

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
)
for f in "${MIGS[@]}"; do
  src="$ROOT/migrations/$f"; [ "$f" = schema.sql ] && src="$ROOT/schema.sql"
  docker cp "$(cygpath -w "$src")" "$NAME:/tmp/$f"
done
for f in "$ROOT/migrations/202612010001_ruleta_descuento.sql" "$ROOT/rollback/202612010001_ruleta_descuento_rollback.sql" \
         "$ROOT/migrations/202612010002_ruleta_cupones.sql" "$ROOT/rollback/202612010002_ruleta_cupones_rollback.sql" \
         "$ROOT/migrations/202612010003_ruleta_premios.sql" "$ROOT/rollback/202612010003_ruleta_premios_rollback.sql" \
         "$HERE/pedidos_web.test.sql" "$HERE/registro_web.test.sql" "$HERE/ruleta.test.sql" "$HERE/ruleta_cupones.test.sql" \
         "$HERE/ruleta_premios.test.sql" \
         "$ROOT/migrations/202612010004_ruleta_pesos_privados.sql" "$ROOT/rollback/202612010004_ruleta_pesos_privados_rollback.sql" \
         "$HERE/ruleta_pesos.test.sql"; do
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

echo "== pedidos_web ANTES de la ruleta (comportamiento actual con cupón 10 %)"
printf 'begin;\n\\i /tmp/pedidos_web.test.sql\nrollback;\n' | psql

echo "== ruleta (se aplica dos veces: debe ser idempotente)"
psql -f /tmp/202612010001_ruleta_descuento.sql
psql -f /tmp/202612010001_ruleta_descuento.sql

echo "== registro_web después de la ruleta (debe seguir pasando)"
printf 'begin;\n\\i /tmp/registro_web.test.sql\nrollback;\n' | psql
echo "== pruebas de la ruleta (202612010001, premio fijo 24 h)"
printf 'begin;\n\\i /tmp/ruleta.test.sql\nrollback;\n' | psql

echo "== cupones NAV (202612010002, se aplica dos veces: debe ser idempotente)"
psql -f /tmp/202612010002_ruleta_cupones.sql
psql -f /tmp/202612010002_ruleta_cupones.sql
echo "== registro_web con cupones (debe seguir pasando)"
printf 'begin;\n\\i /tmp/registro_web.test.sql\nrollback;\n' | psql
echo "== pruebas de los cupones"
printf 'begin;\n\\i /tmp/ruleta_cupones.test.sql\nrollback;\n' | psql

echo "== premios 5-25 % sin perdedores (202612010003, se aplica dos veces)"
psql -f /tmp/202612010003_ruleta_premios.sql
psql -f /tmp/202612010003_ruleta_premios.sql
printf 'begin;\n\\i /tmp/ruleta_premios.test.sql\nrollback;\n' | psql
echo "== pesos privados (202612010004, se aplica dos veces: debe ser idempotente)"
psql -f /tmp/202612010004_ruleta_pesos_privados.sql
psql -f /tmp/202612010004_ruleta_pesos_privados.sql
printf 'begin;\n\\i /tmp/ruleta_pesos.test.sql\nrollback;\n' | psql
echo "== vuelta atrás de pesos: se reaplica 202612010003, se borra la tabla y sus pruebas pasan"
psql -f /tmp/202612010003_ruleta_premios.sql
psql -f /tmp/202612010004_ruleta_pesos_privados_rollback.sql
printf 'begin;\n\\i /tmp/ruleta_premios.test.sql\nrollback;\n' | psql
echo "== vuelta atrás de premios: vuelven el sorteo anterior y las pruebas de cupones"
psql -f /tmp/202612010003_ruleta_premios_rollback.sql
printf 'begin;\n\\i /tmp/ruleta_cupones.test.sql\nrollback;\n' | psql

echo "== vuelta atrás de los cupones: vuelve la ruleta de 202612010001 y sus pruebas pasan"
psql -f /tmp/202612010002_ruleta_cupones_rollback.sql
printf 'begin;\n\\i /tmp/ruleta.test.sql\nrollback;\n' | psql

echo "== vuelta atrás: el pedido vuelve al cupón del 10 % y sus pruebas originales pasan"
psql -f /tmp/202612010001_ruleta_descuento_rollback.sql
printf 'begin;\n\\i /tmp/pedidos_web.test.sql\nrollback;\n' | psql
echo "== TODAS LAS PRUEBAS PASARON =="
