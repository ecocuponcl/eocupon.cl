#!/usr/bin/env bash
set -euo pipefail
# Por defecto sin red. PILOT_LOCAL publica solo HTTP en loopback y usa datos efímeros.
name="eco-test-$$"
net=(--network none)
host=127.0.0.1
if [[ ${PILOT_LOCAL:-0} == 1 ]]; then
  # Solo los dos puertos HTTP en loopback. PostgreSQL permanece sin publicar.
  net=(-p 127.0.0.1::9999 -p 127.0.0.1::3000)
  host=0.0.0.0
fi
docker run "${net[@]}" -d --name "$name" -e POSTGRES_PASSWORD=test-only -e POSTGRES_DB=postgres public.ecr.aws/supabase/postgres:17.12.0.006 >/dev/null
trap 'docker rm -fv "$name" >/dev/null' EXIT
db() { docker exec -i "$name" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
for n in {1..60}; do
 if docker logs "$name" 2>&1 | grep 'init process complete' >/dev/null && db -c 'select 1' >/dev/null 2>&1; then break; fi
 sleep 1
done
secret=$(openssl rand -hex 32)
rest="$name-rest"
auth="$name-auth"
trap 'docker rm -fv "$auth" "$rest" "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$auth" --network "container:$name" \
  -e API_EXTERNAL_URL=http://127.0.0.1:33391/auth/v1 -e GOTRUE_SITE_URL=http://localhost:3307 \
  -e GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED=true -e GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI=pg-functions://postgres/public/qa_token \
  -e GOTRUE_OAUTH_SERVER_ENABLED=true -e GOTRUE_OAUTH_SERVER_ALLOW_DYNAMIC_REGISTRATION=true \
  -e GOTRUE_OAUTH_SERVER_AUTHORIZATION_PATH=/oauth/consent -e GOTRUE_JWT_ISSUER=http://127.0.0.1:33391/auth/v1 \
  -e GOTRUE_API_HOST="$host" -e GOTRUE_API_PORT=9999 -e GOTRUE_DB_DRIVER=postgres \
  -e GOTRUE_DB_DATABASE_URL='postgres://supabase_auth_admin:test-only@127.0.0.1:5432/postgres?sslmode=disable' \
  -e GOTRUE_JWT_SECRET="$secret" -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true \
  public.ecr.aws/supabase/gotrue:v2.199.0 >/dev/null
for n in {1..60}; do
  if docker logs "$auth" 2>&1 | grep 'started on' >/dev/null; then break; fi
  if [ "$(docker inspect -f '{{.State.Running}}' "$auth")" != true ]; then docker logs "$auth" 2>&1 | tail -4; exit 1; fi
  sleep 1
done
{ echo "set storage.install_roles='false';"
  docker run --rm --network none --entrypoint sh public.ecr.aws/supabase/storage-api:v1.106.5 -c 'cat migrations/tenant/0002-*; echo; cat migrations/tenant/0008-*'
  echo
  echo "grant all on storage.objects,storage.buckets to postgres; alter table storage.objects owner to postgres;"
} | docker exec -i "$name" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1
{ echo 'set client_min_messages=warning;'
  for f in supabase/migrations/*.sql; do
    if [[ $f == *20261222000100_billing.sql ]]; then
      echo '\echo PRE-35'; cat scripts/qa/schema.sql; echo; echo '\echo END-35'
      cat scripts/qa/flow-historico.sql; echo
    fi
    echo "\\echo $f"; cat "$f"; echo
  done
} | db | awk '/^PRE-35$/{p=1;next}/^END-35$/{p=0}p' | diff -u scripts/qa/schema-35.txt -
for f in tests/sql/*.sql; do db < "$f"; done
db < tests/connect/audience.sql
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

# El contenedor PostgREST comparte únicamente el loopback del PostgreSQL aislado.
docker run -d --name "$rest" --network "container:$name" \
  -e PGRST_DB_URI=postgres://postgres:test-only@127.0.0.1:5432/postgres \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$secret" public.ecr.aws/supabase/postgrest:v16.7 >/dev/null
docker run --rm -i --network "container:$name" -e FIXTURE_KEY="$secret" \
  --entrypoint node public.ecr.aws/supabase/storage-api:v1.106.5 --input-type=module <tests/http-isolation.mjs

docker run --rm -i --network "container:$name" --entrypoint node public.ecr.aws/supabase/storage-api:v1.106.5 \
  --input-type=module <tests/auth-local.mjs || { docker logs "$auth" 2>&1 | tail -6; exit 1; }

if [[ ${PILOT_LOCAL:-0} == 1 ]]; then
  FIXTURE_KEY="$secret" AUTH_PORT="$(docker port "$name" 9999/tcp | cut -d: -f2)" \
    REST_PORT="$(docker port "$name" 3000/tcp | cut -d: -f2)" node tests/connect/local.mjs
fi
