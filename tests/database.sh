#!/usr/bin/env bash
set -euo pipefail
# No toma URLs ni claves del entorno. Todo corre sin red y se elimina al terminar.
name="eco-test-$$"
docker run --network none -d --name "$name" -e POSTGRES_PASSWORD=test-only -e POSTGRES_DB=postgres public.ecr.aws/supabase/postgres:17.12.0.006 >/dev/null
trap 'docker rm -fv "$name" >/dev/null' EXIT
db() { docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
for n in {1..60}; do
 if docker logs "$name" 2>&1 | grep -q 'init process complete' && db -c 'select 1' >/dev/null 2>&1; then break; fi
 sleep 1
done
{ echo "set storage.install_roles='false';"
  docker run --rm --network none --entrypoint sh public.ecr.aws/supabase/storage-api:v1.106.5 -c 'cat migrations/tenant/0002-*; echo; cat migrations/tenant/0008-*'
  echo
  echo "grant all on storage.objects,storage.buckets to postgres; alter table storage.objects owner to postgres;"
} | docker exec -i "$name" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1
{ echo 'set client_min_messages=warning;'
  for f in supabase/migrations/*.sql tests/sql/*.sql; do
    echo "\\echo $f"; cat "$f"; echo
  done
} | db
coupon=20000000-0000-4000-8000-000000000001
parallel_db() {
  local pids=()
  for n in {1..6}; do db -c "$1" >/dev/null & pids+=("$!"); done
  for pid in "${pids[@]}"; do wait "$pid"; done
}
parallel_db "select public.claim_coupon('$coupon','Ejemplo','912345678',repeat('f',64),null,null)"
test "$(db -c "select count(*) from coupon_instances where coupon_id='$coupon'")" = 1
db -c "select public.claim_coupon('$coupon','Ejemplo','912345679',repeat('d',64),null,null)" >/dev/null
parallel_db "set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001'; select public.redeem_coupon(id,'$coupon',true,gen_random_uuid(),null) from coupon_instances where coupon_id='$coupon' order by random()"
test "$(db -c "select count(*) from redemptions join coupon_instances i on instance_id=i.id where coupon_id='$coupon'")" = 1
echo 'OK migrations, billing, calendar, isolation, concurrent claims and redemptions'
