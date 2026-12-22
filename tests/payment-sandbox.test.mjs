import test from "node:test"
import assert from "node:assert/strict"
import { asegurarUsuario, destinoSandbox, suscribirse } from "../e2e/pago-helpers.ts"

test("Flow E2E valida el destino antes de navegar e incluye un solo token", async () => {
  for (const url of ["https://www.flow.cl", "http://sandbox.flow.cl", "https://sandbox.flow.cl.example.org"]) {
    assert.throws(() => destinoSandbox(url, "test"), /fuera/)
  }
  assert.throws(() => destinoSandbox("https://sandbox.flow.cl"), /Falta/)
  const target = new URL(destinoSandbox("https://sandbox.flow.cl/?token=old", "a+b"))
  assert.deepEqual(target.searchParams.getAll("token"), ["a+b"])
  let visited
  await suscribirse({
    request: { post: async (path, options) => {
      assert.equal(path, "/api/flow/subscribe")
      assert.deepEqual(options.data, { plan: "pro", period: "anual" })
      return { ok: () => true, json: async () => ({ url: target.href }) }
    } },
    goto: async url => { visited = url },
  })
  assert.equal(visited, target.href)
})

test("Flow E2E no modifica una cuenta de prueba existente", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 422 }))
  await assert.rejects(asegurarUsuario(), /422/)
  assert.equal(request.mock.callCount(), 1)
})
