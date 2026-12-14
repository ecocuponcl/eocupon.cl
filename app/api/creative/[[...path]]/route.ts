import { creative } from "@/lib/creative/service"

export const maxDuration = 90
async function handle(request:Request, context:{params:Promise<{path?:string[]}>}) {
  try {
    return await creative(request,(await context.params).path ?? [])
  } catch(error) {
    if(error instanceof Response) return error
    return Response.json({error:"No se pudo completar la solicitud"},{status:503})
  }
}
export { handle as GET, handle as POST }
