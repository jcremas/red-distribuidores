#!/usr/bin/env bash
# Prueba el esquema en un Postgres local (no toca Supabase).
# Uso: bash supabase/test/correr_pruebas.sh   (requiere psql/createdb con permisos)
set -euo pipefail
cd "$(dirname "$0")/.."
DB=red_distribuidores_test
dropdb --if-exists "$DB"
createdb "$DB"
cat test/stub_supabase.sql migrations/*.sql seed_demo.sql | psql -v ON_ERROR_STOP=1 -q -d "$DB"
psql -q -d "$DB" -f test/pruebas.sql
psql -q -d "$DB" -f test/pruebas_estadisticas.sql
echo
echo "Listo. Revisá que los pasos 'debe fallar' muestren ERROR y el resto valores lógicos."
