#!/usr/bin/env bash
# Prueba de volumen (solo base LOCAL "volumen"): createdb volumen; cargar stub + migraciones + seed_demo;
# psql -d volumen -1 -f test/volumen.sql; crear los usuarios de prueba; bash test/medir_volumen.sh <uid> test/consultas_volumen.txt
# Uso: medir.sh <uid> ; mide cada consulta de pantalla como ese usuario (rol authenticated, RLS activa), tope 8 s como Supabase
UID_=$1
D1=$(psql -d volumen -Atc "select id from distribuidores where razon_social='Distribuidor 1'")
while IFS='|' read -r nombre sql; do
  [ -z "$nombre" ] && continue
  out=$(psql -d volumen -At 2>&1 <<SQL
begin;
set local statement_timeout = '8s';
set local role authenticated;
set local request.jwt.claim.sub = '$UID_';
\timing on
select count(*) from ( ${sql//:D1/$D1} ) x;
rollback;
SQL
)
  t=$(echo "$out" | grep -oE "Time: [0-9.,]+ ms" | tail -2 | head -1 | grep -oE "[0-9.,]+" | tr -d ,)
  err=$(echo "$out" | grep -E "ERROR" | head -1)
  filas=$(echo "$out" | grep -E "^[0-9]+$" | head -1)
  printf "%-34s %9s ms  %8s filas  %s\n" "$nombre" "${t:-—}" "${filas:-—}" "$err"
done < "$2"
