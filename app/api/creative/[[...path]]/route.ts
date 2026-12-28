import { creative } from "@/lib/creative/service"

export const maxDuration = 90
// Sólo se registra la acción conocida, el status y una referencia aleatoria.
// Nunca se registran cabeceras, tokens, cuerpo de la solicitud ni IDs de usuario.
const actions = new Set(["photos","imports","catalog-photos","generations","cover-photo","cover-piece","upload-urls","pieces","balance"])
async function handle(request:Request, context:{params:Promise<{path?:string[]}>}) {
  const path = (await context.params).path ?? []
  try {
    return await creative(request,path)
  } catch(error) {
    if(request.method !== "POST") {
      if(error instanceof Response) return error
      return Response.json({error:"No se pudo completar la solicitud"},{status:503})
    }
    const requestId = crypto.randomUUID()
    const status = error instanceof Response ? error.status : 503
    const body = error instanceof Response ? await error.json().catch(()=>null) : null
    console.warn("[creative] operation failed", {requestId, action:actions.has(path[0]) ? path[0] : "unknown", status})
    return Response.json({error:body?.error ?? "No se pudo completar la solicitud",requestId},{status})
  }
}
export { handle as GET, handle as POST }
