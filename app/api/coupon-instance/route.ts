import { after, NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { createClient as createServerClient } from "@/lib/supabase/server"
import {
  dispatchOmnisendActivated,
  loadOmnisendAccount,
} from "@/lib/connect/omnisend"
import { allowInstance } from "@/lib/rate-limit"

// Activa una instancia de cupón para un consumidor.
// No requiere sesión de consumidor: el UUID del cupón actúa como capacidad.
// La creación de la fila se hace con service role para bypassear RLS (la policy
// de INSERT en coupon_instances solo permite el dueño del cupón).
//
// Protección básica contra spam: Vercel añade `x-forwarded-for`; limitamos a
// una activación por IP cada 60 segundos a nivel de BD con un índice parcial.
// Para rate-limiting real en producción usar Upstash o el middleware de Vercel.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const rate = await allowInstance(req, "GET")
  if (!rate.allowed) {
    return NextResponse.json({ marketing_email_enabled: false }, { status: 429 })
  }
  const couponId = req.nextUrl.searchParams.get("coupon_id") || ""
  if (!UUID_RE.test(couponId))
    return NextResponse.json({ marketing_email_enabled: false }, { status: 400 })
  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null
  if (!admin) return NextResponse.json({ marketing_email_enabled: false })
  const { data: coupon } = await admin
    .from("coupons")
    .select("user_id,loyalty_goal,discount_percentage")
    .eq("id", couponId)
    .maybeSingle()
  if (!coupon) return NextResponse.json({ marketing_email_enabled: false })
  const { data: account } = await admin
    .from("connect_accounts")
    .select("id")
    .eq("owner_id", coupon.user_id)
    .eq("provider", "omnisend")
    .maybeSingle()
  return NextResponse.json({ marketing_email_enabled: !!account, rewards_card: !!coupon.loyalty_goal && coupon.discount_percentage === 0 }, {
    headers: { "Cache-Control": "private, no-store" },
  })
}

function computeExpiresAt(
  redemptionPeriod: string | null,
  months?: number | null
): string | null {
  // Si la campaña no tiene política de expiración de instancia, sin vencimiento.
  if (!months) return null
  const d = new Date()
  d.setMonth(d.getMonth() + months)
  return d.toISOString()
}

export async function POST(req: NextRequest) {
  // Rate limit antes de cualquier lectura o escritura de la base.
  const rate = await allowInstance(req, "POST")
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Demasiadas activaciones seguidas. Espera un minuto." },
      { status: 429 },
    )
  }

  // 1. Leer y validar el body
  let body: { visit?: string; coupon_id?: string; consumer_name?: string; consumer_phone?: string; consumer_email?: string; marketing_opt_in?: boolean }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 })
  }

  const { coupon_id, consumer_name, consumer_phone } = body

  if (!coupon_id || !UUID_RE.test(coupon_id)) {
    return NextResponse.json({ error: "coupon_id inválido" }, { status: 400 })
  }

  const name = (consumer_name ?? "").trim()
  if (!name || name.length < 2 || name.length > 100) {
    return NextResponse.json(
      { error: "El nombre debe tener entre 2 y 100 caracteres" },
      { status: 400 }
    )
  }

  const phone = (consumer_phone ?? "").trim().slice(0, 30) || null
  const email = (body.consumer_email ?? "").trim().toLowerCase()
  const marketingOptIn = body.marketing_opt_in === true
  if (marketingOptIn && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Ingresa un email válido para autorizar el envío de promociones" },
      { status: 400 },
    )
  }

  // 2. Verificar que el cupón existe y está activo
  //    Usamos el cliente server normal (RLS permite leer cupones públicos o propios).
  //    Para cupones privados usamos admin como en /cupon/[id].
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!

  const admin = serviceKey
    ? createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null

  const reader = admin ?? (await createServerClient())

  const { data: coupon, error: couponError } = await reader
    .from("coupons")
    .select("id, user_id, title, business_name, coupon_code, expires_campaign_at, redemption_period, loyalty_goal, discount_percentage, is_active_campaign:is_public")
    .eq("id", coupon_id)
    .maybeSingle()

  if (couponError || !coupon) {
    return NextResponse.json({ error: "Cupón no encontrado" }, { status: 404 })
  }

  // Verificar vencimiento de campaña
  if (
    coupon.expires_campaign_at &&
    new Date() > new Date(coupon.expires_campaign_at)
  ) {
    return NextResponse.json({ error: "Esta campaña ya venció" }, { status: 410 })
  }

  // Control de acceso: draft (is_public=false sin instancias) no es activable.
  // unlisted (is_public=false con instancias) sí: ya fue distribuido.
  // Si is_public=false, verificar si tiene instancias para distinguir los dos estados.
  if (!coupon.is_active_campaign) {
    if (!admin) {
      // Sin service key no podemos verificar; permitir por conservación de enlaces existentes
      console.warn("[coupon-instance] is_public=false pero no hay service key para verificar instancias")
    } else {
      const { count } = await admin
        .from("coupon_instances")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", coupon_id)
        .limit(1)
      const hasInstances = (count ?? 0) > 0
      if (!hasInstances) {
        // Es un draft: no activable (el dueño no debería haber distribuido este enlace)
        return NextResponse.json({ error: "Este cupón no está disponible para canje" }, { status: 403 })
      }
      // Es unlisted: tiene instancias, el enlace fue distribuido → permitir
    }
  }

  // 3. Crear la instancia con service role.
  // Si el consumidor ya tiene una instancia activa para este cupón (mismo teléfono),
  // devolvemos la existente en lugar de crear un duplicado. Para cupones 'once'
  // esto evita que el mismo cliente acumule múltiples instancias canjeables.
  if (!admin) {
    console.warn("[coupon-instance] SUPABASE_SERVICE_ROLE_KEY no configurada")
    return NextResponse.json(
      { error: "El servidor no está configurado correctamente" },
      { status: 500 }
    )
  }

  const expiresAt = computeExpiresAt(coupon.redemption_period, null)
  const consentAt = marketingOptIn ? new Date().toISOString() : null

  const scheduleOmnisendSync = async (instanceId: string) => {
    if (!consentAt) return
    const account = await loadOmnisendAccount(admin, coupon.user_id)
    if (!account) return
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    const userAgent = req.headers.get("user-agent") || undefined
    after(async () => {
      await dispatchOmnisendActivated(admin, account, {
        instanceId,
        email,
        name,
        consentAt,
        ip,
        userAgent,
        coupon: {
          id: coupon.id,
          title: coupon.title,
          business_name: coupon.business_name,
          coupon_code: coupon.coupon_code,
        },
      })
    })
  }

  // Si hay teléfono, buscar instancia existente activa para este cupón y teléfono
  if (phone && !(coupon.loyalty_goal && coupon.discount_percentage === 0)) {
    const { data: existing } = await admin
      .from("coupon_instances")
      .select("id, coupon_id, consumer_name, activated_at, expires_at")
      .eq("coupon_id", coupon_id)
      .eq("consumer_phone", phone)
      .eq("is_active", true)
      .maybeSingle()

    if (existing) {
      if (consentAt && email) {
        await admin
          .from("coupon_instances")
          .update({
            consumer_email: email,
            email_marketing_opted_in_at: consentAt,
          })
          .eq("id", existing.id)
        await scheduleOmnisendSync(existing.id)
      }
      return NextResponse.json({
        id: existing.id,
        coupon_id: existing.coupon_id,
        consumer_name: existing.consumer_name,
        activated_at: existing.activated_at,
        expires_at: existing.expires_at,
        coupon_title: coupon.title,
        business_name: coupon.business_name,
        coupon_code: coupon.coupon_code,
        reactivated: true,
      })
    }
  }

  const { data: instance, error: instanceError } = await admin
    .from("coupon_instances")
    .insert({
      coupon_id,
      consumer_name: name,
      consumer_phone: coupon.loyalty_goal && coupon.discount_percentage === 0 ? null : phone,
      consumer_email: consentAt ? email : null,
      email_marketing_opted_in_at: consentAt,
      expires_at: expiresAt,
    })
    .select("id, coupon_id, consumer_name, activated_at, expires_at")
    .single()

  if (instanceError) {
    console.error("[coupon-instance] Error creando instancia:", instanceError.message)
    return NextResponse.json(
      { error: "No se pudo activar el cupón. Intenta de nuevo." },
      { status: 500 }
    )
  }

  await scheduleOmnisendSync(instance.id)

  if (body.visit && UUID_RE.test(body.visit)) {
    await admin.from("connect_visits").update({ instance_id: instance.id })
      .eq("id", body.visit).eq("coupon_id", coupon_id).is("instance_id", null)
  }

  return NextResponse.json({
    id: instance.id,
    coupon_id: instance.coupon_id,
    consumer_name: instance.consumer_name,
    activated_at: instance.activated_at,
    expires_at: instance.expires_at,
    coupon_title: coupon.title,
    business_name: coupon.business_name,
    coupon_code: coupon.coupon_code,
    rewards_card: !!coupon.loyalty_goal && coupon.discount_percentage === 0,
  })
}
