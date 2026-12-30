#!/usr/bin/env bash
# =============================================================================
# test-loyalty-idempotency.sh
#
# Suite de validación del circuito de fidelización (sellos, idempotencia,
# concurrencia, aislamiento entre comercios, reinicio de tarjeta, instancia
# inactiva, campaña vencida y cupones tradicionales) contra el staging local
# de Supabase (`npx supabase start` + `npx supabase db push`).
#
# Requisitos: docker (contenedor supabase_db_*), python3, curl.
#
# Semillas que crea (idempotentes, SOLO staging):
#   users/profiles : 11111111-...0001 (dueño) · 22222222-...0002 (intruso)
#   coupons        : aaaaaaaa-...0001 (loyalty goal=3) · aaaaaaaa-...0002 (once)
#   instances      : bbbbbbbb-...0001 (loyalty) · bbbbbbbb-...0002 (tradicional)
#
# Uso:  bash scripts/test-loyalty-idempotency.sh
# Sale 0 si todo pasa; 1 si algún test falla.
# =============================================================================
set -uo pipefail

API="http://127.0.0.1:54321"
DB="supabase_db_eocupon.cl"
ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
SERVICE="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU"

I_LOY="bbbbbbbb-0000-0000-0000-000000000001"
I_TRD="bbbbbbbb-0000-0000-0000-000000000002"
C_LOY="aaaaaaaa-0000-0000-0000-000000000001"
C_TRD="aaaaaaaa-0000-0000-0000-000000000002"
M1="11111111-0000-0000-0000-000000000001"
M2="22222222-0000-0000-0000-000000000002"

PASS=0; FAIL=0
check() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS  $1"
  else FAIL=$((FAIL+1)); echo "FAIL  $1 — esperado: [$2] obtenido: [$3]"; fi
}
field() { python3 -c "import sys,json;d=json.load(sys.stdin);v=d.get('$1');print(v if v is not None else 'MISSING')"; }

# ── JWTs de prueba firmados con el secret del staging local, via archivos ────
python3 - <<'PY' > /tmp/eco-m1.jwt
import base64,json,hmac,hashlib,time
S=b"super-secret-jwt-token-with-at-least-32-characters-long"
b=lambda x: base64.urlsafe_b64encode(x.encode() if isinstance(x,str) else x).rstrip(b"=").decode()
t=lambda sub:(lambda now:h+"."+b(json.dumps(p))+"."+b(hmac.new(S,(h+"."+b(json.dumps(p))).encode(),hashlib.sha256).digest()))(int(time.time())) if False else None
now=int(time.time())
p={"iss":"supabase-demo","role":"authenticated","sub":"11111111-0000-0000-0000-000000000001","iat":now,"exp":now+3600}
h=b(json.dumps({"alg":"HS256","typ":"JWT"}))
print(h+"."+b(json.dumps(p))+"."+b(hmac.new(S,(h+"."+b(json.dumps(p))).encode(),hashlib.sha256).digest()))
PY
python3 - <<'PY' > /tmp/eco-m2.jwt
import base64,json,hmac,hashlib,time
S=b"super-secret-jwt-token-with-at-least-32-characters-long"
b=lambda x: base64.urlsafe_b64encode(x.encode() if isinstance(x,str) else x).rstrip(b"=").decode()
now=int(time.time())
p={"iss":"supabase-demo","role":"authenticated","sub":"22222222-0000-0000-0000-000000000002","iat":now,"exp":now+3600}
h=b(json.dumps({"alg":"HS256","typ":"JWT"}))
print(h+"."+b(json.dumps(p))+"."+b(hmac.new(S,(h+"."+b(json.dumps(p))).encode(),hashlib.sha256).digest()))
PY
M1_JWT="$(cat /tmp/eco-m1.jwt)"
M2_JWT="$(cat /tmp/eco-m2.jwt)"
[ -n "$M1_JWT" ] && [ -n "$M2_JWT" ] || { echo "No se pudieron generar JWTs de prueba"; exit 1; }

# ── Helpers RPC con payload construido como variable (evita quoting anidado) ──
call_stamp() { # call_stamp <jwt> <key> <instance>
  local jwt="$1" key="$2" inst="${3:-$I_LOY}"
  local payload
  payload=$(printf '{"p_instance_id":"%s","p_idempotency_key":"%s"}' "$inst" "$key")
  curl -s -X POST "$API/rest/v1/rpc/record_stamp" \
    -H "apikey: $ANON" -H "Authorization: Bearer $jwt" \
    -H "Content-Type: application/json" -d "$payload"
}
call_reset() { # call_reset <jwt> <instance>
  local jwt="$1" inst="$2"
  local payload
  payload=$(printf '{"p_instance_id":"%s"}' "$inst")
  curl -s -X POST "$API/rest/v1/rpc/reset_loyalty_card" \
    -H "apikey: $ANON" -H "Authorization: Bearer $jwt" \
    -H "Content-Type: application/json" -d "$payload"
}
count_rows() { # count_rows <sql>
  docker exec -i "$DB" psql -U postgres -d postgres -tAc "$1" | tr -d '[:space:]'
}

# ── Semillas (solo staging) ──────────────────────────────────────────────────
docker exec -i "$DB" psql -U postgres -d postgres >/dev/null 2>&1 <<'SQL'
INSERT INTO auth.users (id,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
VALUES ('11111111-0000-0000-0000-000000000001','merchant_test@ecocupon-staging.test','x',now(),now(),now(),'{"provider":"email"}','{"business_name":"Cafetería Test"}')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (id,email,plan_type,business_name) VALUES ('11111111-0000-0000-0000-000000000001','merchant_test@ecocupon-staging.test','pro','Cafetería Test') ON CONFLICT (id) DO NOTHING;
INSERT INTO auth.users (id,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
VALUES ('22222222-0000-0000-0000-000000000002','merchant_other@ecocupon-staging.test','x',now(),now(),now(),'{"provider":"email"}','{"business_name":"Otra Tienda"}')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (id,email,plan_type,business_name) VALUES ('22222222-0000-0000-0000-000000000002','merchant_other@ecocupon-staging.test','pro','Otra Tienda') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.coupons (id,user_id,title,business_name,coupon_code,discount_percentage,is_public,redemption_period,loyalty_goal,loyalty_prize)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','Tarjeta prueba sellos','Cafetería Test','TEST3',10,true,'unlimited',3,'Café gratis') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.coupons (id,user_id,title,business_name,coupon_code,discount_percentage,is_public,redemption_period)
VALUES ('aaaaaaaa-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','Cupón tradicional','Cafetería Test','TRAD10',10,true,'once') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.coupon_instances (id,coupon_id,consumer_name) VALUES ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Cliente Test') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.coupon_instances (id,coupon_id,consumer_name) VALUES ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000002','Cliente Tradicional') ON CONFLICT (id) DO NOTHING;
DELETE FROM public.redemptions WHERE instance_id IN ('bbbbbbbb-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002');
UPDATE public.coupon_instances SET loyalty_reset_at=NULL,is_active=true WHERE id IN ('bbbbbbbb-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002');
UPDATE public.coupons SET expires_campaign_at=NULL WHERE id IN ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002');
SQL

# ── T1: anon no puede ejecutar la RPC (revoke public/anon) ───────────────────
R1=$(curl -s -X POST "$API/rest/v1/rpc/record_stamp" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d "{\"p_instance_id\":\"$I_LOY\",\"p_idempotency_key\":\"t1\"}")
case "$R1" in *permission\ denied*) check "T1 anon sin sesión → permission denied" ok ok;; *) check "T1 anon sin sesión" ok "$R1";; esac

# ── T2-T5: sellos sucesivos con respuesta capturada en variable ──────────────
R2=$(call_stamp "$M1_JWT" "k-s1"); check "T2 primer sello stamps=1"        1   "$(printf '%s' "$R2" | field stamps)"
R3=$(call_stamp "$M1_JWT" "k-s1"); check "T3 misma clave → idempotent=True" True "$(printf '%s' "$R3" | field idempotent)"
check "T3b mismo redemption_id" "$(printf '%s' "$R2" | field redemption_id)" "$(printf '%s' "$R3" | field redemption_id)"
R4=$(call_stamp "$M1_JWT" "k-s2"); check "T4 segundo sello stamps=2"        2   "$(printf '%s' "$R4" | field stamps)"
R5=$(call_stamp "$M1_JWT" "k-s3"); check "T5 tercer sello stamps=3"         3   "$(printf '%s' "$R5" | field stamps)"

# ── T7/T8: reinicio de tarjeta y sello de la tarjeta nueva ────────────────────
R7=$(call_reset "$M1_JWT" "$I_LOY"); check "T7 reset por dueño → True" true "$(printf '%s' "$R7" | tr -d '[:space:]')"
R8=$(call_stamp "$M1_JWT" "k-pr");  check "T8 sello post-reset stamps=1" 1   "$(printf '%s' "$R8" | field stamps)"

# ── T10/T13: aislamiento entre comercios ─────────────────────────────────────
RA=$(call_stamp "$M2_JWT" "k-x"); check "T10 M2 no puede sellar → not_owned" not_owned "$(printf '%s' "$RA" | field reason)"
RB=$(call_reset "$M2_JWT" "$I_LOY"); check "T13 M2 no puede resetear → false" false "$(printf '%s' "$RB" | tr -d '[:space:]')"

# ── T11/T12: RLS sobre redemptions ───────────────────────────────────────────
N2=$(curl -s "$API/rest/v1/redemptions?select=id" -H "apikey: $ANON" -H "Authorization: Bearer $M2_JWT" | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")
check "T11 RLS M2 ve 0 canjes" 0 "$N2"
N1=$(curl -s "$API/rest/v1/redemptions?select=id" -H "apikey: $ANON" -H "Authorization: Bearer $M1_JWT" | python3 -c "import sys,json;print(len(json.load(sys.stdin)))")
if [ "${N1:-0}" -eq 4 ] 2>/dev/null; then PASS=$((PASS+1)); echo "PASS  T12 RLS M1 ve exactamente sus 4 canjes de la suite"
else FAIL=$((FAIL+1)); echo "FAIL  T12 RLS M1 ve sus canjes: $N1 (esperado 4 en este punto)"; fi

# ── T14/T14b: instancia inactiva y campaña vencida ───────────────────────────
curl -s -X PATCH "$API/rest/v1/coupon_instances?id=eq.$I_LOY" -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H "Prefer: return=minimal" -H "Content-Type: application/json" -d '{"is_active":false}' >/dev/null
RI=$(call_stamp "$M1_JWT" "k-i"); check "T14 instancia inactiva → inactive" inactive "$(printf '%s' "$RI" | field reason)"
curl -s -X PATCH "$API/rest/v1/coupon_instances?id=eq.$I_LOY" -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H "Prefer: return=minimal" -H "Content-Type: application/json" -d '{"is_active":true}' >/dev/null
curl -s -X PATCH "$API/rest/v1/coupons?id=eq.$C_LOY" -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H "Prefer: return=minimal" -H "Content-Type: application/json" -d '{"expires_campaign_at":"2026-12-01T00:00:00Z"}' >/dev/null
RE=$(call_stamp "$M1_JWT" "k-e"); check "T14b campaña vencida → campaign_expired" campaign_expired "$(printf '%s' "$RE" | field reason)"
curl -s -X PATCH "$API/rest/v1/coupons?id=eq.$C_LOY" -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H "Prefer: return=minimal" -H "Content-Type: application/json" -d '{"expires_campaign_at":null}' >/dev/null

# ── T15: cupón tradicional — el índice único bloquea el doble canje ──────────
docker exec -i "$DB" psql -U postgres -d postgres >/dev/null 2>&1 <<SQL
DELETE FROM public.redemptions WHERE instance_id='$I_TRD';
INSERT INTO public.redemptions (instance_id,redeemed_by,period) VALUES ('$I_TRD','$M1','once');
SQL
BEFORE=$(count_rows "SELECT count(*) FROM public.redemptions WHERE instance_id='$I_TRD';")
docker exec -i "$DB" psql -U postgres -d postgres >/dev/null 2>&1 <<SQL
INSERT INTO public.redemptions (instance_id,redeemed_by,period) VALUES ('$I_TRD','$M1','once');
SQL
AFTER=$(count_rows "SELECT count(*) FROM public.redemptions WHERE instance_id='$I_TRD';")
check "T15 doble canje tradicional bloqueado (filas 1→1)" "$BEFORE" "$AFTER"
[ "$AFTER" = "1" ] && { PASS=$((PASS+1)); echo "PASS  T15b conteo final tradicional=1"; } || { FAIL=$((FAIL+1)); echo "FAIL  T15b conteo tradicional=$AFTER"; }

# ── T16a: concurrencia real — 5 paralelas, misma clave → 1 fila nueva ────────
for i in 1 2 3 4 5; do
  call_stamp "$M1_JWT" "k-race-same" > "/tmp/eco-race-same-$i.json" &
done; wait
IDS=$(python3 -c "
import json,glob
ids={json.load(open(f)).get('redemption_id') for f in glob.glob('/tmp/eco-race-same-*.json')}
print(len(ids))")
check "T16a misma clave en paralelo → 1 redemption_id distinto" 1 "$IDS"

# ── T16b: concurrencia real — 5 paralelas, claves distintas → 5 ok ──────────
for i in 1 2 3 4 5; do
  call_stamp "$M1_JWT" "k-race-$i" > "/tmp/eco-race-diff-$i.json" &
done; wait
OKN=$(python3 -c "
import json,glob
print(sum(1 for f in glob.glob('/tmp/eco-race-diff-*.json') if json.load(open(f)).get('ok')))")
check "T16b claves distintas en paralelo → 5 respuestas ok" 5 "$OKN"

# ── T17: verificación física — filas == claves distintas (sin duplicados) ────
ROWS=$(count_rows "SELECT count(*) FROM public.redemptions WHERE instance_id='$I_LOY';")
KEYS=$(count_rows "SELECT count(DISTINCT idempotency_key) FROM public.redemptions WHERE instance_id='$I_LOY';")
check "T17 filas físicas == claves distintas" "$ROWS" "$KEYS"
[ "$ROWS" = "10" ] && { PASS=$((PASS+1)); echo "PASS  T17b total esperado de la suite = 10 filas"; } || { FAIL=$((FAIL+1)); echo "FAIL  T17b total=$ROWS (esperado 10)"; }

echo "────────────────────────────────────────────"
echo "Resultado: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
exit 0
