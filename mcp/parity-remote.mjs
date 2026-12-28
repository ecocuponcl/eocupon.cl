/**
 * mcp/parity-remote.mjs — guard de paridad MCP stdio/remoto.
 *
 * 1. Arranca el servidor stdio en modo demo y lista sus herramientas reales.
 * 2. Extrae los nombres declarados en el endpoint remoto
 *    (app/api/mcp/coupons/route.ts) y exige que estén declarados en tools,
 *    en TOOL_MINIMUM (gate de plan) y con un case de despacho.
 * 3. Exige que las operaciones Creative remotas deleguen en el mismo servicio
 *    del panel (lib/creative/service) para impedir lógica duplicada.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import assert from "node:assert/strict"

const repo = fileURLToPath(new URL("../", import.meta.url))
const remote = readFileSync(repo + "app/api/mcp/coupons/route.ts", "utf8")

const client = new Client({ name: "parity-check", version: "1" })
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("./server.mjs", import.meta.url)), "--demo"],
  }))
  const { tools } = await client.listTools()
  const stdioNames = tools.map(t => t.name).sort()
  assert.equal(stdioNames.length, 14, "el servidor stdio debe exponer 14 operaciones")

  const rename = { get_metrics: "get_coupon_metrics" }
  const requiredRemote = [
    ...stdioNames.map(n => rename[n] ?? n),
    "get_account", "get_coupon", "get_coupon_metrics", "get_creative_assets",
    "get_creative_history", "list_catalog", "link_jumpseller_product",
  ].sort()

  const declared = new Set([...remote.matchAll(/name:\s*"([a-z_]+)"/g)].map(m => m[1]))
  const minimumStart = remote.indexOf("TOOL_MINIMUM")
  const minimumBlock = remote.slice(minimumStart, remote.indexOf("}", minimumStart))

  const gateless = new Set(["get_account"])
  for (const name of requiredRemote) {
    assert(declared.has(name), `la herramienta remota falta o no está declarada: ${name}`)
    if (!gateless.has(name))
      assert(new RegExp(`\\b${name}\\s*:`).test(minimumBlock), `la herramienta remota sin gate de plan en TOOL_MINIMUM: ${name}`)
    assert(remote.includes(`case "${name}"`), `la herramienta remota sin case de despacho: ${name}`)
  }

  assert(remote.includes('from "@/lib/creative/service"'), "las ops Creative remotas deben reutilizar el servicio del panel")
  assert(!remote.includes("sharp("), "el endpoint MCP remoto no debe componer imágenes directamente")
  console.log("PASS paridad MCP: stdio", stdioNames.length, "ops · remotas exigidas", requiredRemote.length,
    "·", requiredRemote.join(","))
} finally {
  await client.close()
}
