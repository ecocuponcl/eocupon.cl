#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"

if (process.argv.includes("--check")) {
  await import("./check.mjs")
  process.exit(0)
}
const simulation = process.argv.includes("--demo")
const server = new McpServer({ name: "ecocupon", version: "1.0.0" })
const scopes = new Set((process.env.ECOCUPON_SCOPES || "").split(",").map(s => s.trim()))
const id = z.string().uuid()
const text = value => ({ content: [{ type: "text", text: JSON.stringify(value) }] })
const coupons = "/api/mcp/coupons"
const creative = "/api/creative/"

async function request(path, body, extra = {}) {
  if (simulation) return (await import("./demo.mjs")).demo(path,body,extra)
  const token = process.env.ECOCUPON_ACCESS_TOKEN
  const base = process.env.ECOCUPON_URL
  if (!base || !token) throw new Error("Configura ECOCUPON_URL y ECOCUPON_ACCESS_TOKEN")
  const url = new URL(base)
  if (url.origin !== base.replace(/\/$/, "") ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1","localhost"].includes(url.hostname)))) {
    throw new Error("Se requiere un origen HTTPS o localhost")
  }
  const binary = Buffer.isBuffer(body)
  const res = await fetch(url.origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + token, Origin: url.origin, ...extra,
      ...(binary ? {"Content-Length": String(body.length)} : {"Content-Type":"application/json"}) },
    body: binary ? body : JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(95000)
  })
  if (!res.ok) throw new Error("Ecocupon HTTP " + res.status)
  if (res.headers.get("content-type")?.startsWith("image/png")) {
    return {content:[{type:"image",mimeType:"image/png",data:Buffer.from(await res.arrayBuffer()).toString("base64")}]}
  }
  return text(await res.json())
}

function tool(name, description, schema, scope, run) {
  if (!simulation && scope && !scopes.has(scope)) return
  server.registerTool(name, {
    description, inputSchema: z.object(schema).strict(),
    annotations: { readOnlyHint: !scope, destructiveHint: name === "revoke_creative", openWorldHint: true }
  }, async input => {
    try { return await run(input) }
    catch (error) {
      const message = /^(Ecocupon HTTP \d+|Configura ECOCUPON_|Se requiere un origen)/.test(error.message)
        ? error.message : "Error de conexión o respuesta. Verifica el resultado antes de reintentar."
      return { ...text(message), isError:true }
    }
  })
}

tool("list_coupons","Lista hasta 25 cupones propios.",{offset:z.number().int().min(0).max(100000).default(0)},null,
  ({offset}) => request(coupons+"?offset="+offset))
tool("get_metrics","Vistas, compartidos y canjes del cupón propio.",{couponId:id},null,
  ({couponId})=>request(coupons+"?id="+couponId))
tool("create_coupon","Crea un cupón privado de canje único. No publicar ni reintentar automáticamente.",{
  title:z.string().trim().min(1).max(100), business_name:z.string().trim().min(1).max(100),
  discount_percentage:z.number().int().min(1).max(100), coupon_code:z.string().regex(/^[A-Z0-9_-]{3,32}$/)
},"draft",input=>request(coupons,input))
tool("get_balance","Saldo mensual de Creative.",{},null,()=>request(creative+"balance"))
tool("upload_photo","Carga una foto del producto en base64 sin prefijo. Máximo 10 MiB.",{
  couponId:id,mime:z.enum(["image/png","image/jpeg","image/webp"]),
  base64:z.string().min(4).max(13981016).base64()
},"generate",({couponId,mime,base64})=>request(creative+"photos/"+couponId,Buffer.from(base64,"base64"),{"Content-Type":mime}))
tool("create_photo_reference","Devuelve una URL de carga firmada para subir la imagen externa directamente a Supabase Storage, sin pasar base64 por el modelo.",{
  couponId:id
},"generate",({couponId})=>request(creative+"upload-urls/"+couponId,{}))
tool("register_import","Registra la imagen ya subida con la URL firmada y la asocia al cupón. Requiere couponId y photoId.",{
  couponId:id,photoId:id
},"generate",({couponId,photoId})=>request(creative+"imports/"+photoId+"/complete",{couponId}))
tool("import_photo","Importa una imagen externa (por ejemplo la generada por el asistente del comercio) en base64 y la asocia al cupón.",{
  couponId:id,mime:z.enum(["image/png","image/jpeg","image/webp"]),
  base64:z.string().min(4).max(13981016).base64()
},"generate",({couponId,mime,base64})=>request(creative+"imports/"+couponId,Buffer.from(base64,"base64"),{"Content-Type":mime}))
tool("generate_creative","Consume una unidad por tres formatos. mode compose usa composición automática sin IA; mode ai requiere proveedor contratado. Reutiliza requestId al reintentar.",{
  photoId:id,requestId:id,mode:z.enum(["compose","ai"]).default("compose")
},"generate",({photoId,requestId,mode})=>request(creative+"generations",{photoId,mode},{"Idempotency-Key":requestId}))
tool("get_creative","Consulta formatos y estado de una generación.",{generationId:id},null,
  ({generationId})=>request(creative+"generations/"+generationId))
tool("preview_creative","Devuelve la imagen PNG privada de un formato.",{pieceId:id},null,
  ({pieceId})=>request(creative+"pieces/"+pieceId+"/preview"))
tool("save_creative","Guarda los tres formatos revisados.",{generationId:id},"generate",
  ({generationId})=>request(creative+"generations/"+generationId+"/save",{}))
tool("share_creative","Crea un enlace público de 30 días a una pieza guardada. No envía mensajes.",{pieceId:id},"share",
  ({pieceId})=>request(creative+"pieces/"+pieceId+"/links",{}))
tool("revoke_creative","Revoca todos los enlaces de un formato.",{pieceId:id},"share",
  ({pieceId})=>request(creative+"pieces/"+pieceId+"/revoke",{}))

await server.connect(new StdioServerTransport())
