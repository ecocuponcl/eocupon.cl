import { createAdminClient } from "@/lib/supabase/admin"
import { flowCall, type FlowPaymentStatus } from "@/lib/flow"
import { reconcile } from "@/lib/flow-reconciliation"

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null)
  const token = form?.get("token") || new URL(request.url).searchParams.get("token")
  if (!token || typeof token !== "string" || token.length > 512)
    return Response.json({ error: "Token inválido" }, { status: 400 })
  const db = createAdminClient()
  if (!db) return Response.json({ error: "Servicio no disponible" }, { status: 503 })
  try {
    const paid = await flowCall<FlowPaymentStatus>("payment/getStatus", { token })
    if ([1, 3, 4].includes(paid.status)) return Response.json({ status: paid.status })
    const result = await reconcile(db, paid)
    return Response.json({ ok: true, result, duplicated: result === "duplicate" })
  } catch {
    console.error("[flow] conciliación pendiente")
    return Response.json({ error: "Conciliación pendiente" }, { status: 503 })
  }
}
