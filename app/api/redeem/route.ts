import { after, NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { notifyMerchant } from "@/lib/email/notify"
import { SITE_URL } from "@/lib/site-url"
import {
  dispatchOmnisendRedeemed,
  loadOmnisendAccount,
} from "@/lib/connect/omnisend"
import { syncWalletStamps, isWalletAvailable } from "@/lib/wallet/google"

/**
 * Registra un canje confirmado por el comercio.
 *
 * GET  /api/redeem?instance_id=<uuid>
 *   Pre-check: verifica vigencia y propiedad sin escribir. El cliente pasa
 *   también un `request_id` (UUID v4 generado antes de confirmar) que reusará
 *   en el POST.
 *
 * POST /api/redeem
 *   Body: { instance_id, coupon_id, request_id, notes? }
 *
 * Idempotencia: delegada a `redeem_coupon()` en producción, que usa
 * `request_id` como clave idempotente con SELECT FOR UPDATE. Esta función
 * existe en producción desde el inicio y maneja correctamente:
 *   - Tarjetas de premios (loyalty_goal) → period aleatorio por sello
 *   - Cupones simples → coupon_period() basada en redemption_period
 *   - campaign_redemption_limit (límite total entre instancias)
 *   - Escudo contra acceso MCP: bloquea si client_id presente en JWT
 *
 * El cliente debe generar el request_id una sola vez (cripto.randomUUID())
 * antes de mostrar el diálogo de confirmación, y usarlo en el POST.
 * Si la red falla y reintenta, el mismo request_id devuelve la fila existente
 * con {replayed:true}, sin duplicar el sello.
 *
 * NOTA: record_stamp (introducido en staging) NO existe en producción.
 * Esta reescritura usa la RPC canónica de producción para ambos tipos de cupón.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest) {
  // 1. Sesión del comercio
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 })
  }

  // 2. Body
  let body: {
    instance_id?: string
    coupon_id?: string
    request_id?: string
    notes?: string
    // Legacy: idempotency_key de staging (ignorado en producción; se usa request_id)
    idempotency_key?: string
  }
  try { body = await req.json() }
  catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }) }

  const { instance_id, notes } = body
  const coupon_id = body.coupon_id ?? ""
  // request_id: el cliente debe enviarlo; si no lo envía (clientes antiguos)
  // generamos uno en el servidor — el comportamiento sigue siendo correcto
  // aunque no sea reintentos seguros para ese request en particular.
  const request_id = body.request_id && UUID_RE.test(body.request_id)
    ? body.request_id
    : crypto.randomUUID()

  if (!instance_id || !UUID_RE.test(instance_id)) {
    return NextResponse.json({ error: "instance_id inválido" }, { status: 400 })
  }

  // coupon_id es necesario para redeem_coupon; si no viene, lo leemos de la BD.
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY no configurada" },
      { status: 500 },
    )
  }

  // 3. Leer instancia + cupón para validaciones previas y para los avisos post-canje.
  const { data: instance, error: instanceError } = await admin
    .from("coupon_instances")
    .select(`
      id, coupon_id, consumer_name, consumer_phone,
      consumer_email, email_marketing_opted_in_at,
      is_active, expires_at, loyalty_reset_at,
      coupons (
        id, user_id, title, business_name,
        discount_percentage, coupon_code,
        expires_campaign_at, redemption_period,
        max_total_redemptions, loyalty_goal, loyalty_prize
      )
    `)
    .eq("id", instance_id)
    .maybeSingle()

  if (instanceError || !instance) {
    return NextResponse.json({ error: "Instancia no encontrada" }, { status: 404 })
  }

  const coupon = instance.coupons as unknown as {
    id: string
    user_id: string
    title: string
    business_name: string
    discount_percentage: number
    coupon_code: string
    expires_campaign_at: string | null
    redemption_period: string | null
    max_total_redemptions: number | null
    loyalty_goal: number | null
    loyalty_prize: string | null
  }

  // 4. Verificar propiedad
  if (coupon.user_id !== user.id) {
    return NextResponse.json({ error: "Sin permiso para este cupón" }, { status: 403 })
  }

  // 5. Invocar redeem_coupon() con sesión del comercio (auth.uid() resuelto).
  //    p_confirm=true → escribe la fila de redemption.
  //    La RPC maneja atómicamente vigencia, límites, idempotencia y period.
  if (coupon_id && coupon_id !== coupon.id) return NextResponse.json({ error: "La tarjeta pertenece a otro programa" }, { status: 404 })
  const effectiveCouponId = coupon.id

  const { data: rpcResult, error: rpcError } = await supabase.rpc("redeem_coupon", {
    p_instance:  instance_id,
    p_coupon:    effectiveCouponId,
    p_confirm:   true,
    p_request:   request_id,
    p_notes:     notes?.trim().slice(0, 500) ?? null,
  })

  if (rpcError) {
    // 42501 = insufficient_privilege (bloqueo MCP o sin sesión)
    if (rpcError.code === "42501") {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }
    if (rpcError.code === "23514" && rpcError.message.includes("reward_card_complete")) return NextResponse.json({ error: "Tarjeta completa. Escanea de nuevo para entregar el premio.", code: "reward_card_complete" }, { status: 409 })
    console.error("[redeem] redeem_coupon error:", rpcError.code, rpcError.message)
    return NextResponse.json(
      { error: "Error al registrar el canje. Intenta de nuevo." },
      { status: 500 },
    )
  }

  const result = rpcResult as {
    code?: string
    id?: string
    redeemed_at?: string
    replayed?: boolean
    valid?: boolean
  }

  // 6. Mapear respuestas de error de la RPC
  if (result.code) {
    const codeMap: Record<string, { msg: string; status: number }> = {
      unavailable:    { msg: "Cupón o instancia no disponible", status: 404 },
      expired:        { msg: "Esta instancia o campaña venció", status: 410 },
      already_redeemed: { msg: "Ya se registró un canje para este periodo", status: 409 },
      max_reached:    { msg: "Se alcanzó el límite de canjes", status: 409 },
      campaign_full:  { msg: "Se alcanzó el límite de campaña", status: 409 },
    }
    const mapped = codeMap[result.code] ?? { msg: `Error: ${result.code}`, status: 409 }
    return NextResponse.json(
      { error: mapped.msg, code: result.code },
      { status: mapped.status },
    )
  }

  if (!result.id || !result.redeemed_at) {
    return NextResponse.json({ error: "Respuesta inesperada del servidor" }, { status: 500 })
  }

  // 7. Post-canje: Omnisend, avisos al comercio, Wallet — todos asíncronos/best-effort.
  if (instance.consumer_email && instance.email_marketing_opted_in_at) {
    const account = await loadOmnisendAccount(admin, coupon.user_id)
    if (account) {
      after(async () => {
        await dispatchOmnisendRedeemed(admin, account, {
          redemptionId: result.id!,
          redeemedAt:   result.redeemed_at!,
          email:        instance.consumer_email!,
          coupon: {
            id:            coupon.id,
            title:         coupon.title,
            business_name: coupon.business_name,
            coupon_code:   coupon.coupon_code,
          },
        })
      })
    }
  }

  // Contar sellos actuales (para avisos de tarjeta y Wallet)
  let stamps: number | null = null
  if (coupon.loyalty_goal) {
    const { count } = await admin
      .from("redemptions")
      .select("id", { count: "exact", head: true })
      .eq("instance_id", instance_id)
      .gt("redeemed_at", instance.loyalty_reset_at ?? "1970-01-01T00:00:00Z")
    stamps = count ?? 0
  }

  // Avisos al comercio
  try {
    const { data: perfil } = await admin
      .from("profiles")
      .select("email")
      .eq("id", coupon.user_id)
      .maybeSingle()
    const email = (perfil?.email as string | null | undefined)?.trim()
    const panelUrl = `${SITE_URL}/dashboard/${coupon.id}/canjes`

    if (email) {
      const { count: total } = await admin
        .from("redemptions")
        .select("id, coupon_instances!inner(coupon_id)", { count: "exact", head: true })
        .eq("coupon_instances.coupon_id", coupon.id)

      if (total === 1) {
        await notifyMerchant({
          to: email,
          subject: `Tu cupón "${coupon.title}" tuvo su primer canje`,
          heading: "Primer canje registrado",
          body: [
            `Alguien mostró tu cupón "${coupon.title}" y quedó anotado.`,
            "Cada canje que anotes en el mostrador es un cliente que vino por la promoción.",
          ],
          cta: { label: "Ver el historial", url: panelUrl },
        })
      } else if (total === 10) {
        await notifyMerchant({
          to: email,
          subject: `Llevas 10 canjes en "${coupon.title}"`,
          heading: "10 canjes acumulados",
          body: [
            `Ya anotaste 10 canjes en "${coupon.title}".`,
            "Ese número te dice si la promoción sirvió: compáralo con la semana pasada.",
          ],
          cta: { label: "Ver el historial", url: panelUrl },
        })
      }

      if (coupon.loyalty_goal && stamps !== null && stamps >= coupon.loyalty_goal) {
        await notifyMerchant({
          to: email,
          subject: `Tarjeta de premios completa en "${coupon.title}"`,
          heading: "Tarjeta completa",
          body: [
            `${instance.consumer_name} completó los ${coupon.loyalty_goal} sellos de "${coupon.title}".`,
            coupon.loyalty_prize
              ? `Premio a entregar: ${coupon.loyalty_prize}.`
              : "Entrega el premio y comienza una tarjeta nueva desde el panel.",
          ],
          cta: { label: "Abrir el panel", url: `${SITE_URL}/dashboard/${coupon.id}/validar` },
        })
      }
    }
  } catch (err) {
    console.error("[redeem] aviso al comercio:", err instanceof Error ? err.message : String(err))
  }

  // Wallet: sincronización best-effort
  if (isWalletAvailable() && coupon.loyalty_goal && stamps !== null) {
    after(async () => {
      await syncWalletStamps({
        couponId:     coupon.id,
        instanceId:   instance_id,
        consumerName: instance.consumer_name,
        stamps,
        goal:         coupon.loyalty_goal!,
        prize:        coupon.loyalty_prize,
      })
    })
  }

  return NextResponse.json({
    redemption_id:  result.id,
    redeemed_at:    result.redeemed_at,
    consumer_name:  instance.consumer_name,
    coupon_title:   coupon.title,
    business_name:  coupon.business_name,
    ...(coupon.loyalty_goal !== null && { stamps, goal: coupon.loyalty_goal }),
    idempotent:     result.replayed ?? false,
  })
}

// GET: pre-check — verifica sin confirmar (el cliente genera request_id aquí)
export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const instance_id = searchParams.get("instance_id") ?? ""
  if (!UUID_RE.test(instance_id)) {
    return NextResponse.json({ error: "instance_id inválido" }, { status: 400 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY no configurada" }, { status: 500 })
  }

  // Resolver el cupón real y verificar propiedad antes de exponer datos.
  const requestedCoupon = searchParams.get("coupon_id")
  const { data: instance, error: readError } = await admin.from("coupon_instances")
    .select("id,coupon_id,consumer_name,consumer_phone,is_active,expires_at,loyalty_reset_at,coupons(id,user_id,title,business_name,expires_campaign_at,loyalty_goal,discount_percentage)")
    .eq("id", instance_id).maybeSingle()
  if (readError || !instance) return NextResponse.json({ error: "Instancia no encontrada" }, { status: 404 })
  const c = instance.coupons as unknown as { id: string; user_id: string; title: string; business_name: string; expires_campaign_at: string | null; loyalty_goal: number | null; discount_percentage: number }
  if (!c || c.user_id !== user.id) return NextResponse.json({ error: "Sin permiso para este cupón" }, { status: 403 })
  if (requestedCoupon && requestedCoupon !== c.id) return NextResponse.json({ error: "Esta tarjeta pertenece a otro programa" }, { status: 404 })
  if (!instance.is_active || (instance.expires_at && Date.parse(instance.expires_at) <= Date.now()) ||
      (c.expires_campaign_at && Date.parse(c.expires_campaign_at) <= Date.now())) {
    return NextResponse.json({ error: "Instancia o campaña no vigente" }, { status: 410 })
  }
  const identity = { consumer_name: instance.consumer_name, consumer_phone: instance.consumer_phone, coupon_title: c.title, business_name: c.business_name }
  if (c.loyalty_goal && c.discount_percentage === 0) {
    const { count, error } = await admin.from("redemptions").select("id",{count:"exact",head:true})
      .eq("instance_id",instance_id).gt("redeemed_at",instance.loyalty_reset_at ?? "1970-01-01T00:00:00Z")
    if (error) return NextResponse.json({ error: "No se pudo consultar la tarjeta" }, { status: 503 })
    if ((count ?? 0) >= c.loyalty_goal) return NextResponse.json({ ...identity, reward_ready: true, stamps: count, goal: c.loyalty_goal })
  }

  const request_id = crypto.randomUUID()
  const { data: rpcResult, error: rpcError } = await supabase.rpc("redeem_coupon", {
    p_instance: instance_id, p_coupon: c.id, p_confirm: false, p_request: request_id, p_notes: null,
  })
  if (rpcError) {
    if (rpcError.code === "42501") return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    return NextResponse.json({ error: "No se pudo verificar el canje" }, { status: 503 })
  }
  const r = rpcResult as { code?: string; valid?: boolean } | null
  if (r?.code === "already_redeemed") {
    const { data: last } = await admin.from("redemptions").select("redeemed_at")
      .eq("instance_id",instance_id).order("redeemed_at",{ascending:false}).limit(1).maybeSingle()
    return NextResponse.json({ error: "Ya canjeó en este periodo", code: r.code, consumer_name: instance.consumer_name, last_redeemed_at: last?.redeemed_at ?? null }, { status: 409 })
  }
  if (r?.code) {
    const status = r.code === "unavailable" ? 404 : r.code === "expired" ? 410 : 409
    return NextResponse.json({ error: "Canje no disponible", code: r.code }, { status })
  }
  if (!r || r.valid === false) return NextResponse.json({error:"No se pudo verificar el canje"}, {status:409})
  return NextResponse.json({ ...identity, request_id })
}
