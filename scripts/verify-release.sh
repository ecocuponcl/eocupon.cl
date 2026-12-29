#!/usr/bin/env bash
# Validaciones locales de release; no despliega ni ejecuta pruebas de pagos.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

pnpm lint
pnpm exec tsc --noEmit
pnpm build

node --experimental-strip-types scripts/test-creative-render.mjs
node --experimental-strip-types --test tests/creative-qr.test.mjs tests/creative.test.mjs
node --experimental-strip-types scripts/test-mcp-rc1-scope.mjs
node --experimental-strip-types --test scripts/test-publora-connection.mjs
node --experimental-strip-types --test scripts/test-rc1-security.mjs
node --test tests/plans.test.mjs
node scripts/test-jumpseller-catalog-fixture.mjs

printf '\nValidaciones locales finalizadas. E2E y pagos requieren un entorno aislado.\n'
