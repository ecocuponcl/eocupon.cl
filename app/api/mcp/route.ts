import { createClient } from "@supabase/supabase-js"
import { SITE_URL } from "@/lib/site-url"

const versions = ["2025-06-18","2025-03-26","2025-11-25"]
const tool = {
  name:"list_public_coupons",
  description:"Consulta hasta 12 promociones públicas de Ecocupon. Verifica condiciones al abrir cada enlace.",
  inputSchema:{type:"object",properties:{},additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:true}
}

const onboardingTool = {
  name: "get_onboarding_status",
  description: "Presenta las opciones iniciales de EcoCupon.cl y explica cómo acceder a las funciones comerciales. No consulta datos privados.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
}

export async function POST(req:Request) {
  const origin=req.headers.get("origin")
  if(origin && origin!==new URL(req.url).origin && origin!==SITE_URL) return new Response(null,{status:403})
  if(!req.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:415})
  if(Number(req.headers.get("content-length"))>16384) return new Response(null,{status:413})
  const msg=await req.json().catch(()=>null)
  const id=msg?.id ?? null
  const error=(code:number,message:string)=>Response.json({jsonrpc:"2.0",id,error:{code,message}})
  const reply=(result:unknown)=>Response.json({jsonrpc:"2.0",id,result})
  if(msg?.jsonrpc!=="2.0" || typeof msg.method!=="string") return error(-32600,"Solicitud no válida")
  if(id===null) return new Response(null,{status:202})
  if(typeof id!=="string" && !Number.isSafeInteger(id)) return error(-32600,"Identificador no válido")
  if(msg.method==="initialize") return reply({
    protocolVersion:versions.includes(msg.params?.protocolVersion)?msg.params.protocolVersion:versions[0],
    serverInfo:{name:"ecocupon-public",version:"1.0.0"},capabilities:{tools:{}},
    instructions:"Responde siempre en español. Presenta una bienvenida breve y ofrece consultar promociones públicas o abrir la plataforma para crear publicidad. No solicites configuración técnica ni prometas operaciones que este servidor no admite."
  })
  if(msg.method==="ping") return reply({})
  if(msg.method==="tools/list") return reply({tools:[tool,onboardingTool]})
  if(msg.method!=="tools/call") return error(-32601,"Método no encontrado")
  if(msg.params?.name===onboardingTool.name) {
    const args=msg.params.arguments??{}
    if(typeof args!=="object" || Array.isArray(args) || Object.keys(args).length) return error(-32602,"Argumentos no válidos")
    const status={
      mode:"public_demo",
      accountStatus:"not_checked",
      welcome:"¡Bienvenido a EcoCupon.cl! ¿Qué quieres promocionar?",
      nextStep:"Para gestionar tu comercio, inicia sesión en la web o conecta un cliente MCP con OAuth. Elige un producto sincronizado o carga tus propios datos y fotografía.",
      platformUrl:SITE_URL,
      registrationUrl:SITE_URL+"/auth/registro",
      merchantMcpUrl:SITE_URL+"/api/mcp/coupons",
      availableActions:[{name:"list_public_coupons",label:"Ver promociones públicas"}],
      commercialActions:["Promocionar un producto","Crear publicidad desde una foto en el panel","Administrar mis cupones"],
      commercialActionsAvailableViaMcp:false,
      integrationsUrl:SITE_URL+"/integraciones"
    }
    return reply({structuredContent:status,content:[{type:"text",text:JSON.stringify(status)}]})
  }
  if(msg.params?.name!==tool.name || Object.keys(msg.params.arguments??{}).length) return error(-32602,"Herramienta o argumentos no válidos")

  // Always use the anonymous role, even when the caller has a dashboard session.
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {auth:{persistSession:false,autoRefreshToken:false}})
  const {data,error:dbError}=await db.from("coupons")
    .select("id,title,business_name,discount_percentage,expires_campaign_at")
    .eq("is_public",true).or("expires_campaign_at.is.null,expires_campaign_at.gt."+new Date().toISOString())
    .order("created_at",{ascending:false}).limit(12)
  if(dbError) return reply({isError:true,content:[{type:"text",text:"No se pudo consultar la cuponera."}]})
  const coupons=data.map(c=>({...c,url:SITE_URL+"/cupon/"+c.id}))
  return reply({structuredContent:{coupons},content:[{type:"text",text:JSON.stringify({coupons})}]})
}

// Browser visits go to the demo. This stateless transport has no SSE stream.
export function GET(req: Request) {
  const headers = { Vary: "Accept", "Cache-Control": "no-store" }
  if (req.headers.get("accept")?.includes("text/event-stream")) {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } })
  }
  return new Response(null, { status: 307, headers: { ...headers, Location: "/integraciones" } })
}
