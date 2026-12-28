// Solo descubrimiento del endpoint público del complemento, sin credenciales.
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const file = path => readFileSync(new URL("../plugin-package/"+path,import.meta.url),"utf8")
const config = JSON.parse(file("mcp.json")).mcpServers.ecocupon
const notes = file("skills/ecocupon/SKILL.md")
const expected = [...new Set(notes.match(/\b[a-z]+(?:_[a-z]+)+\b/g))]
  .filter(n=>!["paid_generation_available","request_id"].includes(n)).sort()
const url = new URL(config.url)
const client = new Client({name:"ecocupon-review-check",version:"1"})
try {
  await client.connect(new StreamableHTTPClientTransport(url))
  const {tools} = await client.listTools()
  console.log(client.getServerVersion(), tools.length)
  assert.equal(tools.length,20)
  assert.deepEqual(tools.map(t=>t.name).sort(),expected)
  for(const tool of tools) {
    assert.equal(tool.inputSchema.type,"object",tool.name)
    for (const key of ["readOnlyHint","destructiveHint","openWorldHint"])
      assert.equal(typeof tool.annotations?.[key],"boolean",tool.name+" "+key)
  }
  console.log("OK · SDK MCP, esquemas básicos, anotaciones y guía de uso")
} finally { await client.close() }
