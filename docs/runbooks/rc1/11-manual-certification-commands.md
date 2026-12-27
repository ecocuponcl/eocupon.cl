# 11 — Comandos de certificación manual

Ejecutar localmente; **no** disparar GitHub Actions para certificar (el job e2e
de pagos además depende de secretos de staging y hoy del sandbox de Flow caído).

```bash
# 0) Base y árbol
git log --oneline -1                       # HEAD de RC1
git status --short                          # limpio

# 1) Calidad
pnpm lint
pnpm exec tsc --noEmit
pnpm build

# 2) Unitarios de plan (precedencia plan>trial) y Motul inline (ya en CI)
node --test tests/plans.test.mjs

# 3) Supabase local + RLS/OAuth anónimo
npx supabase start
npx supabase db push                        # aplica pendientes locales
npx supabase migration list                 # paridad con remoto
ANON=sb_publishable_...   # de `npx supabase status`
SB=http://127.0.0.1:54321
for t in coupon_instances redemptions profiles flow_payments; do
  curl -s "$SB/rest/v1/$t?select=id&limit=1" -H "apikey: $ANON" \
       -H "Authorization: Bearer $ANON"; echo " <- $t (debe ser [])"
done
curl -s -X POST "$SB/rest/v1/rpc/mcp_oauth_read_v1" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "content-type: application/json" \
  -d '{"operation":"get_account"}'          # 42501 esperado

# 4) Cloud-sandbox transaccional (Supabase prod + Flow sandbox; usuarios demo)
set -a; source .env.test.sandbox; set +a
pnpm build && (pnpm start > /tmp/app.log 2>&1 &)
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/flow/callback \
  -H "content-type: application/x-www-form-urlencoded" --data "token=x"   # 500
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/flow/callback \
  -H "content-type: application/x-www-form-urlencoded" --data ""          # 400

# 5) Suite de pagos (cuando Flow restaure sandbox.flow.cl/api)
set -a; source .env.test.sandbox; set +a
E2E_ALLOW_PROD=1 PLAYWRIGHT_BASE_URL=http://localhost:3000 \
  pnpm exec playwright test e2e/pago-suscripcion.spec.ts --reporter=list

# 6) MCP público y privado en producción
curl -s https://www.ecocupon.cl/api/mcp -X POST \
  -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'                     # 2 tools públicas
curl -s -o /dev/null -w "%{http_code}\n" -X POST \
  https://www.ecocupon.cl/api/mcp/coupons \
  -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'                    # 401 sin Bearer

# 7) Storefront MCP de la tienda piloto
node /tmp/cert-storefront-mcp.mjs   # o reproducir desde 05-jumpseller-storefront-mcp.md

# 8) Privacidad desplegada
curl -s https://www.ecocupon.cl/privacidad | grep -ci "asistentes externos"   # >=1

# 9) Paquete del complemento
python3 -c "import json;d=json.load(open('plugin-package/plugin.json'));print(len(d['review']['testCases']),len(d['review']['negativeTestCases']))"  # 5 3
unzip -l docs/runbooks/rc1/ecocupon-plugin.zip
```

Variables del cloud-sandbox: `.env.test.sandbox` — archivo local, **no versionado**
(cubierto por `.gitignore`): crearlo a partir de `.env.local` + los valores
documentados en `01-flow-certification.md` (usuario `flowtest@gmail.com`,
`E2E_ALLOW_PROD=1` solo para certificación).
