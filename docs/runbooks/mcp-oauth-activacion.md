# OAuth para MCP

> Para la revisión posterior a `a69fa93`, prevalece [Homologación de 4Time](homologacion-4time.md). La evidencia anterior corresponde a su propia versión.

Para la versión local seguir [el cierre técnico](cierre-local.md). Se requiere un cliente OAuth con audiencia específica, identidad verificada y consentimiento granular persistido. La ruta de consentimiento es `/oauth/consent`. Los alias anteriores remiten a ella. Los permisos se revocan desde Mi cuenta. El transporte stdio usa llamadas JSON-RPC para cupones y conserva la API de Creative.

## Antecedentes históricos

Los apartados siguientes corresponden a otra revisión. No prueban el estado de la versión local ni el del entorno alojado.

**Estado:** código desplegado en producción · activación manual pendiente  
**Commit:** `4995b66` (merge PR #4 `feat/mcp-oauth-discovery`)

---

## Qué está desplegado

| Endpoint | Estado |
|---|---|
| `GET /.well-known/oauth-protected-resource` | ✅ Activo — devuelve metadata con Supabase como AS |
| `GET /.well-known/oauth-authorization-server` | ✅ Activo — redirige al OIDC discovery de Supabase |
| `GET /oauth/authorize` | ✅ Activo — pantalla de consentimiento OAuth |
| `POST /api/oauth/authorize` | ✅ Activo — procesa la aprobación |
| `POST /api/mcp/coupons` | 🔒 Responde 404 hasta activar `ECOCUPON_MCP_ENABLED` |

---

## Estado al 2026-12-21

### Qué está activo en producción ahora

| Componente | Estado | Evidencia |
|---|---|---|
| `/.well-known/oauth-protected-resource` | ✅ Activo | 9/9 pruebas pasan |
| `/.well-known/oauth-authorization-server` | ✅ Activo | Redirige al OIDC de Supabase |
| `POST /api/mcp/coupons` | ✅ Activo | `ECOCUPON_MCP_ENABLED=true` en Vercel |
| HTTP 401 + `WWW-Authenticate` | ✅ Activo | 7/7 pruebas pasan |
| Validación de issuer y expiración | ✅ Activo | Pruebas de token inválido pasan |
| `initialize` / `ping` / `tools/list` sin token | ✅ Activo | 9/9 pruebas pasan |
| Pantalla de consentimiento `/oauth/authorize` | ✅ Desplegada | Ruta activa, requiere Supabase AS |
| **Supabase OAuth Server** | 🔒 **Pendiente** | Token de gestión vencido |

Resultado total de pruebas: **33/33 PASS** (todo lo que no depende del AS de Supabase).

### Paso A — Habilitar OAuth Server en Supabase (5 min)

1. Ir a [supabase.com/dashboard/project/vwjdfyljacoxwabtfoco/auth/oauth-server](https://supabase.com/dashboard/project/vwjdfyljacoxwabtfoco/auth/oauth-server)
2. Activar **OAuth 2.1 Server**
3. En **Authorization UI URL**, pegar: `https://www.ecocupon.cl/oauth/authorize`
4. Habilitar **Dynamic Client Registration** (permite que Claude/Kiro/Codex se registren solos)
5. Guardar

### Paso B — Activar el MCP privado en Vercel (2 min)

1. Ir a [vercel.com/ecocupon/ecocupon.cl/settings/environment-variables](https://vercel.com/ecocupon/ecocupon.cl/settings/environment-variables)
2. Agregar:
   ```
   Name:    ECOCUPON_MCP_ENABLED
   Value:   true
   Environment: Production
   ```
3. Guardar — Vercel redespliega automáticamente

### Paso C — Verificar

```bash
BASE_URL=https://www.ecocupon.cl node scripts/test-mcp-oauth.mjs
```

Resultado esperado: **todos los tests pasan excepto los de token válido real**
(esos requieren un JWT real de un usuario de Ecocupon).

---

## Prueba manual con un cliente MCP real

### Con Kiro (configuración en `.mcp.json` del proyecto)

```json
{
  "mcpServers": {
    "ecocupon": {
      "type": "http",
      "url": "https://www.ecocupon.cl/api/mcp/coupons"
    }
  }
}
```

Al conectarse, Kiro detectará el 401 con `WWW-Authenticate`, irá al
`oauth-protected-resource`, descubrirá Supabase como AS, abrirá el
navegador en `https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1/oauth/authorize`,
el usuario entrará a Ecocupon, aprobará en `/oauth/authorize` y el token
quedará guardado en Kiro.

### Con Claude Code

```bash
claude mcp add --transport http ecocupon https://www.ecocupon.cl/api/mcp/coupons
# Claude abre el navegador automáticamente para el login
```

### Con Codex

```bash
codex mcp add ecocupon --url https://www.ecocupon.cl/api/mcp/coupons
codex mcp login ecocupon
```

---

## Issuer verificado

```
https://vwjdfyljacoxwabtfoco.supabase.co/auth/v1
```

Confirmado con `GET /auth/v1/.well-known/openid-configuration` el 2026-12-21.

---

## Revocar acceso de un agente

Una vez que el usuario haya autorizado un agente, puede revocar el acceso desde:

**Dashboard Supabase** → Authentication → Users → [usuario] → Sessions → Revocar

En el futuro se implementará una interfaz de revocación en `/dashboard/cuenta`
(P2 del roadmap de OAuth).
