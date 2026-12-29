/**
 * Tests de los callbacks de Meta: /deauthorize y /deletion
 *
 * Cubre:
 *   - Firma válida: se procesa correctamente
 *   - Firma inválida: se rechaza con 403
 *   - Payload vacío / sin signed_request: 400
 *   - Sin META_APP_SECRET configurado: 403
 *   - Aislamiento: solo se elimina la cuenta del user_id del payload
 *   - Errores de BD: completed_at no se marca si DELETE falla
 *   - Idempotencia: segunda llamada con el mismo user_id no produce error
 *   - /deletion: completed_at solo cuando DELETE fue exitoso
 *
 * Estrategia: se prueba la lógica de los handlers de route.ts
 * invocando las funciones de providers.ts directamente (decodeSignedRequest,
 * hash) y verificando el comportamiento de los mock de BD.
 */
import assert from "node:assert/strict"
import test from "node:test"
import { createHmac, createHash } from "node:crypto"
import { decodeSignedRequest, hash } from "../../lib/connect/providers.ts"

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeSignedRequest(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const sig = createHmac("sha256", secret).update(encoded).digest("base64url")
  return sig + "." + encoded
}

function simulateDeauthorizeHandler(sr, appSecret, dbCalls) {
  // Replica la lógica del handler de /deauthorize en route.ts
  if (!appSecret) return 403
  const payload = decodeSignedRequest(sr, appSecret)
  if (!payload) return 403
  const facebookUserId = String(payload.user_id || "")
  if (!facebookUserId) return 400
  const accounts = dbCalls.find(facebookUserId) ?? []
  if (accounts.error) return 503
  if (accounts.length) {
    const result = dbCalls.delete(accounts.map((a) => a.id))
    if (result?.error) return 503
  }
  return 200
}

function simulateDeletionHandler(sr, appSecret, dbCalls) {
  // Replica la lógica del handler de /deletion en route.ts
  if (!appSecret) return { status: 403 }
  const payload = decodeSignedRequest(sr, appSecret)
  if (!payload) return { status: 403 }
  const metaUserId = String(payload.user_id || "")
  const confirmationCode = hash("deletion:" + metaUserId).slice(0, 16)
  if (!metaUserId) return { status: 400 }

  // 1. Registrar en deletion_requests
  const upsertErr = dbCalls.upsertDeletion(confirmationCode, metaUserId)
  const registroFallido = upsertErr ? String(upsertErr) : null

  // 2. Buscar cuentas
  const { data: targets, error: findErr } = dbCalls.findByFbUid(metaUserId)

  // 3. DELETE real
  let deleteOk = false
  let deleteNote = null
  if (findErr) {
    deleteNote = "BD error al buscar: " + findErr
  } else if (targets?.length) {
    const { error: delErr } = dbCalls.deleteAccounts(targets.map((r) => r.id))
    if (delErr) {
      deleteNote = "BD error al eliminar: " + delErr
    } else {
      deleteOk = true
    }
  } else {
    deleteOk = true // No había cuentas — idempotente
  }

  // 4. Marcar completed_at solo si deleteOk
  const tracking = dbCalls.updateDeletion(confirmationCode, deleteOk, deleteNote)
  if (registroFallido || tracking?.error || !deleteOk) return { status: 503 }

  return { status: 200, body: { confirmation_code: confirmationCode } }
}

// ── Tests de decodeSignedRequest ──────────────────────────────────────────────

test("decodeSignedRequest valida firma correcta y devuelve payload", () => {
  const secret = "test-secret-abc"
  const payload = { user_id: "user123", algorithm: "HMAC-SHA256", expires: 9999999999 }
  const sr = makeSignedRequest(payload, secret)
  const result = decodeSignedRequest(sr, secret)
  assert.ok(result !== null)
  assert.equal(result.user_id, "user123")
})

test("decodeSignedRequest rechaza firma incorrecta → null", () => {
  const sr = makeSignedRequest({ user_id: "user123" }, "real-secret")
  assert.equal(decodeSignedRequest(sr, "wrong-secret"), null)
})

test("decodeSignedRequest rechaza formato sin punto → null", () => {
  assert.equal(decodeSignedRequest("nodotinhere", "secret"), null)
})

test("decodeSignedRequest rechaza JSON inválido en payload → null", () => {
  const encoded = Buffer.from("{bad json").toString("base64url")
  const sig = createHmac("sha256", "s").update(encoded).digest("base64url")
  assert.equal(decodeSignedRequest(sig + "." + encoded, "s"), null)
})

// ── Tests de /deauthorize ─────────────────────────────────────────────────────

test("/deauthorize sin META_APP_SECRET → 403", () => {
  const sr = makeSignedRequest({ user_id: "u1" }, "any")
  const deleted = []
  const dbCalls = {
    find: () => [{ id: "acc-1" }],
    delete: (ids) => deleted.push(...ids),
  }
  assert.equal(simulateDeauthorizeHandler(sr, "", dbCalls), 403)
  assert.equal(deleted.length, 0, "No debe eliminar nada sin secret")
})

test("/deauthorize con firma inválida → 403", () => {
  const sr = makeSignedRequest({ user_id: "u1" }, "real-secret")
  const deleted = []
  const dbCalls = {
    find: () => [{ id: "acc-1" }],
    delete: (ids) => deleted.push(...ids),
  }
  assert.equal(simulateDeauthorizeHandler(sr, "wrong-secret", dbCalls), 403)
  assert.equal(deleted.length, 0)
})

test("/deauthorize con firma válida y cuenta existente → DELETE y 200", () => {
  const secret = "app-secret-valid"
  const userId = "meta-user-asid-123"
  const sr = makeSignedRequest({ user_id: userId }, secret)
  const deleted = []
  const dbCalls = {
    find: (uid) => uid === userId ? [{ id: "acc-ig-1" }, { id: "acc-ig-2" }] : [],
    delete: (ids) => deleted.push(...ids),
  }
  assert.equal(simulateDeauthorizeHandler(sr, secret, dbCalls), 200)
  assert.deepEqual(deleted, ["acc-ig-1", "acc-ig-2"])
})

test("/deauthorize con firma válida pero sin cuenta → 200 (idempotente)", () => {
  const secret = "app-secret-valid"
  const sr = makeSignedRequest({ user_id: "unknown-user" }, secret)
  const deleted = []
  const dbCalls = {
    find: () => [],
    delete: (ids) => deleted.push(...ids),
  }
  assert.equal(simulateDeauthorizeHandler(sr, secret, dbCalls), 200)
  assert.equal(deleted.length, 0, "Sin cuentas no hace DELETE pero responde 200")
})

test("/deauthorize aislamiento: solo elimina cuentas del user_id del payload", () => {
  const secret = "app-secret-valid"
  const userId = "asid-pedro"
  const otraUserId = "asid-otro-comercio"
  const sr = makeSignedRequest({ user_id: userId }, secret)
  const deleted = []
  const allAccounts = {
    [userId]: [{ id: "acc-pedro" }],
    [otraUserId]: [{ id: "acc-otro" }],
  }
  const dbCalls = {
    find: (uid) => allAccounts[uid] ?? [],
    delete: (ids) => deleted.push(...ids),
  }
  assert.equal(simulateDeauthorizeHandler(sr, secret, dbCalls), 200)
  assert.deepEqual(deleted, ["acc-pedro"], "Solo elimina la cuenta de pedro, no la del otro comercio")
})

// ── Tests de /deletion ────────────────────────────────────────────────────────

test("/deletion con firma válida: registra, elimina y marca completed_at", () => {
  const secret = "app-secret"
  const userId = "asid-deletion-test"
  const sr = makeSignedRequest({ user_id: userId }, secret)
  const expectedCode = hash("deletion:" + userId).slice(0, 16)

  const deletionRequests = {}
  const deletedAccounts = []

  const dbCalls = {
    upsertDeletion: (code, uid) => {
      deletionRequests[code] = { facebook_user_id: uid, completed_at: null, note: null }
      return null // sin error
    },
    findByFbUid: (uid) => ({
      data: uid === userId ? [{ id: "acc-ig-del" }] : [],
      error: null,
    }),
    deleteAccounts: (ids) => {
      deletedAccounts.push(...ids)
      return { error: null }
    },
    updateDeletion: (code, ok, note) => {
      if (deletionRequests[code]) {
        deletionRequests[code].completed_at = ok ? new Date().toISOString() : null
        deletionRequests[code].note = note
      }
    },
  }

  const result = simulateDeletionHandler(sr, secret, dbCalls)
  assert.equal(result.status, 200)
  assert.equal(result.body.confirmation_code, expectedCode)
  assert.deepEqual(deletedAccounts, ["acc-ig-del"])
  assert.ok(deletionRequests[expectedCode].completed_at, "completed_at debe estar marcado")
  assert.equal(deletionRequests[expectedCode].note, null, "Sin nota de error")
})

test("/deletion: completed_at NO se marca si DELETE falla", () => {
  const secret = "app-secret"
  const userId = "asid-db-error"
  const sr = makeSignedRequest({ user_id: userId }, secret)
  const expectedCode = hash("deletion:" + userId).slice(0, 16)

  const deletionRequests = {}
  const dbCalls = {
    upsertDeletion: (code, uid) => {
      deletionRequests[code] = { completed_at: null, note: null }
      return null
    },
    findByFbUid: (uid) => ({ data: [{ id: "acc-ig" }], error: null }),
    deleteAccounts: () => ({ error: "FK constraint violation" }), // fallo simulado
    updateDeletion: (code, ok, note) => {
      if (deletionRequests[code]) {
        deletionRequests[code].completed_at = ok ? new Date().toISOString() : null
        deletionRequests[code].note = note
      }
    },
  }

  const result = simulateDeletionHandler(sr, secret, dbCalls)
  assert.equal(result.status, 503) // No confirmar la eliminación si falló la base de datos
  assert.equal(deletionRequests[expectedCode].completed_at, null, "completed_at debe ser null tras error de BD")
  assert.match(deletionRequests[expectedCode].note, /BD error al eliminar/, "debe registrar el error en note")
})

test("/deletion idempotente: segunda llamada con el mismo user_id no produce error", () => {
  const secret = "app-secret"
  const userId = "asid-idempotente"
  const sr = makeSignedRequest({ user_id: userId }, secret)
  const expectedCode = hash("deletion:" + userId).slice(0, 16)

  let upsertCount = 0
  const deletionRequests = {}
  const dbCalls = {
    upsertDeletion: (code, uid) => {
      upsertCount++
      deletionRequests[code] = { completed_at: null, note: null }
      return null
    },
    findByFbUid: () => ({ data: [], error: null }), // ya no hay cuentas (segunda llamada)
    deleteAccounts: (ids) => ({ error: null }),
    updateDeletion: (code, ok, note) => {
      if (deletionRequests[code]) deletionRequests[code].completed_at = ok ? "now" : null
    },
  }

  // Primera llamada
  const r1 = simulateDeletionHandler(sr, secret, dbCalls)
  // Segunda llamada
  const r2 = simulateDeletionHandler(sr, secret, dbCalls)

  assert.equal(r1.status, 200)
  assert.equal(r2.status, 200)
  assert.equal(r1.body.confirmation_code, r2.body.confirmation_code, "Mismo código ambas veces")
  assert.equal(upsertCount, 2, "Upsert llamado dos veces (idempotente por onConflict)")
  assert.ok(deletionRequests[expectedCode].completed_at, "completed_at marcado en segunda llamada (idempotente)")
})

test("/deletion aislamiento: solo elimina cuentas del user_id del payload", () => {
  const secret = "app-secret"
  const userId = "asid-aislamiento"
  const otroUserId = "asid-otro"
  const sr = makeSignedRequest({ user_id: userId }, secret)
  const deletedIds = []
  const dbCalls = {
    upsertDeletion: () => null,
    findByFbUid: (uid) => ({
      data: uid === userId ? [{ id: "acc-correcto" }] : [{ id: "acc-incorrecto" }],
      error: null,
    }),
    deleteAccounts: (ids) => { deletedIds.push(...ids); return { error: null } },
    updateDeletion: () => {},
  }

  simulateDeletionHandler(sr, secret, dbCalls)
  assert.deepEqual(deletedIds, ["acc-correcto"], "Solo elimina la cuenta del user_id del signed_request")
})

test("/deletion sin META_APP_SECRET → status 403", () => {
  const sr = makeSignedRequest({ user_id: "u1" }, "any")
  const result = simulateDeletionHandler(sr, "", {})
  assert.equal(result.status, 403)
})

test("/deletion con firma inválida → status 403", () => {
  const sr = makeSignedRequest({ user_id: "u1" }, "real-secret")
  const result = simulateDeletionHandler(sr, "wrong-secret", {})
  assert.equal(result.status, 403)
})

 test("deauthorize devuelve 503 si falla la búsqueda", () => {
 const sr=makeSignedRequest({user_id:"demo-asid"},"secret")
 assert.equal(simulateDeauthorizeHandler(sr,"secret",{find:()=>({error:"db"}),delete:()=>{throw Error("unexpected")}}),503)
})
test("deletion devuelve 503 si no se pudo registrar la solicitud", () => {
 const sr=makeSignedRequest({user_id:"demo-asid"},"secret")
 assert.equal(simulateDeletionHandler(sr,"secret",{upsertDeletion:()=>"db",findByFbUid:()=>({data:[],error:null}),updateDeletion:()=>{}}).status,503)
})
test("callbacks rechazan payload firmado sin identidad", () => {
 const sr=makeSignedRequest({},"secret")
 assert.equal(simulateDeauthorizeHandler(sr,"secret",{}),400)
 assert.equal(simulateDeletionHandler(sr,"secret",{}).status,400)
})
