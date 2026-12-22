import { createHash } from "node:crypto"
import { after, NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  dispatchOmnisendActivated,
  loadOmnisendAccount,
} from "@/lib/connect/omnisend"
import { allowInstance } from "@/lib/rate-limit"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const rate = await allowInstance(req, "GET")
  if (!rate.allowed) {
    return NextResponse.json({ marketing_email_enabled: false }, { status: 429 })
  }
  const couponId = req.nextUrl.searchParams.get("coupon_id") || ""
  if (!UUID_RE.test(couponId))
    return NextResponse.json({ marketing_email_enabled: false }, { status: 400 })
  const admin = createAdminClient()
  if (!admin) return NextResponse.json({ marketing_email_enabled: false })
  const { data: coupon } = await admin
    .from("coupons")
    .select("user_id")
    .eq("id", couponId)
    .maybeSingle()
  if (!coupon) return NextResponse.json({ marketing_email_enabled: false })
  const { data: account } = await admin
    .from("connect_accounts")
    .select("id")
    .eq("owner_id", coupon.user_id)
    .eq("provider", "omnisend")
    .maybeSingle()
  return NextResponse.json({ marketing_email_enabled: !!account }, {
    headers: { "Cache-Control": "private, no-store" },
  })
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

  if (!body || typeof body.consumer_name !== "string" ||
    (body.consumer_phone != null && typeof body.consumer_phone !== "string") ||
    (body.consumer_email != null && typeof body.consumer_email !== "string"))
    return NextResponse.json({error:"Datos inválidos"},{status:400})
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

  const phone = (consumer_phone ?? "").trim() || null
  const email = (body.consumer_email ?? "").trim().toLowerCase()
  if ((phone && !/^[+0-9 ()-]{8,30}$/.test(phone)) || email.length>254)
    return NextResponse.json({error:"Contacto inválido"},{status:400})
  const marketingOptIn = body.marketing_opt_in === true
  if (marketingOptIn && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Ingresa un email válido para autorizar el envío de promociones" },
      { status: 400 },
    )
  }

  const admin = createAdminClient()
  if (!admin) return NextResponse.json({error:"Servicio no disponible"},{status:503})
  const { data: coupon, error: couponError } = await admin
    .from("coupons")
    .select("id, user_id, title, business_name, coupon_code, expires_campaign_at, redemption_period, is_active_campaign:is_public")
    .eq("id", coupon_id)
    .maybeSingle()

  if (couponError || !coupon) {
    return NextResponse.json({ error: "Cupón no encontrado" }, { status: 404 })
  }

  const key = req.headers.get("idempotency-key") ?? crypto.randomUUID()
  if (!UUID_RE.test(key)) return NextResponse.json({error:"Solicitud inválida"},{status:400})
  const {data:instance,error} = await admin.rpc("claim_coupon",{
    p_coupon:coupon_id,p_name:name,p_phone:phone,p_email:marketingOptIn?email:null,
    p_visit:body.visit && UUID_RE.test(body.visit)?body.visit:null,
    p_key:createHash("sha256").update(key).digest("hex"),
  })
  if (error || !instance) {
    console.error("[claim]",error?.code)
    return NextResponse.json({error:"No se pudo activar el cupón"},{status:503})
  }
  if (instance.code) {
    const expired = instance.code==="expired"
    return NextResponse.json({error:expired?"La campaña venció":"Revisa los datos o usa tu enlace de activación anterior."},
      {status:expired?410:instance.code==="existing"?409:400})
  }
  if (instance.new_consent) {
    const instanceId = instance.id
    const consentAt = instance.consent_at
    const account = await loadOmnisendAccount(admin, coupon.user_id)
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    const userAgent = req.headers.get("user-agent") || undefined
    after(async () => {
      if (account) await dispatchOmnisendActivated(admin, account, {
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

  return NextResponse.json({
    id: instance.id,
    reactivated: instance.reactivated,
    coupon_id: instance.coupon_id,
    consumer_name: instance.consumer_name,
    activated_at: instance.activated_at,
    expires_at: instance.expires_at,
    coupon_title: coupon.title,
    business_name: coupon.business_name,
    coupon_code: coupon.coupon_code,
  })
}
