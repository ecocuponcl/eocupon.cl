import { after, NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { notifyMerchant } from "@/lib/email/notify"
import { SITE_URL } from "@/lib/site-url"
import {
  dispatchOmnisendRedeemed,
  loadOmnisendAccount,
} from "@/lib/connect/omnisend"

// Registra un canje confirmado por el comercio.
// Requiere sesión autenticada: el handler verifica que el coupon_id del que se
// canjea pertenece al user_id autenticado.
//
// GET  /api/redeem?instance_id=...  → verificar sin confirmar (pre-check)
// POST /api/redeem                  → confirmar canje
//
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function rejected(result: {code:string;last_redeemed_at?:string}) {
  const message: Record<string,string> = {max_reached:"Se alcanzó el límite de canjes",
    already_redeemed:"Ya canjeó en este periodo",expired:"Cupón inactivo o vencido",unavailable:"Cupón no disponible"}
  return NextResponse.json({...result,error:message[result.code] ?? "No se pudo verificar el cupón"},
    {status:result.code==="unavailable"?404:result.code==="expired"?410:409})
}

export async function POST(req: NextRequest) {
  // 1. Sesión del comercio
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 })
  }

  // 2. Leer body
  let body: { coupon_id?: string; instance_id?: string; notes?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 })
  }

  const requestId = req.headers.get("idempotency-key")
  if (!body || (body.notes!=null && typeof body.notes!=="string") || (requestId && !UUID_RE.test(requestId)))
    return NextResponse.json({error:"Solicitud inválida"},{status:400})
  const { instance_id, notes } = body

  if (!instance_id || !UUID_RE.test(instance_id)) {
    return NextResponse.json({ error: "instance_id inválido" }, { status: 400 })
  }

  // 3. Leer la instancia y el cupón con admin para bypassear RLS
  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY no configurada" },
      { status: 500 }
    )
  }

  const { data: instance, error: instanceError } = await admin
    .from("coupon_instances")
    .select(`
      id,
      coupon_id,
      consumer_name,
      consumer_phone,
      consumer_email,
      email_marketing_opted_in_at,
      is_active,
      expires_at,
      loyalty_reset_at,
      coupons (
        id,
        user_id,
        title,
        business_name,
        discount_percentage,
        coupon_code,
        expires_campaign_at,
        redemption_period,
        max_total_redemptions,
        loyalty_goal,
        loyalty_prize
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

  if (coupon.user_id!==user.id || (body.coupon_id && body.coupon_id!==coupon.id))
    return rejected({code:"unavailable"})
  const {data:redemption,error} = await supabase.rpc("redeem_coupon",{
    p_instance:instance_id,p_coupon:coupon.id,p_confirm:true,p_request:requestId,p_notes:notes??null,
  })
  if (error || !redemption) {
    console.error("[redeem]",error?.code)
    return NextResponse.json({error:"No se pudo confirmar el canje"},{status:503})
  }
  if (redemption.code) return rejected(redemption)
  if (redemption.replayed) return NextResponse.json({redemption_id:redemption.id,redeemed_at:redemption.redeemed_at,
    consumer_name:instance.consumer_name,coupon_title:coupon.title,business_name:coupon.business_name,replayed:true})

  if (instance.consumer_email && instance.email_marketing_opted_in_at) {
    const account = await loadOmnisendAccount(admin, coupon.user_id)
    if (account) {
      after(async () => {
        await dispatchOmnisendRedeemed(admin, account, {
          redemptionId: redemption.id,
          redeemedAt: redemption.redeemed_at,
          email: instance.consumer_email!,
          coupon: {
            id: coupon.id,
            title: coupon.title,
            business_name: coupon.business_name,
            coupon_code: coupon.coupon_code,
          },
        })
      })
    }
  }

  // 9. Avisos al comercio. No bloquean: el canje ya quedó registrado, y
  //    notifyMerchant nunca lanza.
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

      if (coupon.loyalty_goal) {
        const { count: sellos } = await admin
          .from("redemptions")
          .select("id", { count: "exact", head: true })
          .eq("instance_id", instance_id)
          .gt("redeemed_at", instance.loyalty_reset_at ?? "1970-01-01T00:00:00.000Z")

        if (sellos === coupon.loyalty_goal) {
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
    }
  } catch (err) {
    console.error("[redeem] aviso al comercio:", err instanceof Error ? err.message : String(err))
  }

  return NextResponse.json({
    redemption_id: redemption.id,
    redeemed_at: redemption.redeemed_at,
    consumer_name: instance.consumer_name,
    coupon_title: coupon.title,
    business_name: coupon.business_name,
  })
}

// GET: verificar estado sin confirmar (pre-check para el validador)
export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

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

  const { data: instance, error: instanceError } = await admin
    .from("coupon_instances")
    .select(`
      id,
      coupon_id,
      consumer_name,
      consumer_phone,
      is_active,
      expires_at,
      coupons (
        id,
        user_id,
        title,
        business_name,
        expires_campaign_at,
        redemption_period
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
    expires_campaign_at: string | null
    redemption_period: string | null
  }

  const expected = searchParams.get("coupon_id")
  if (coupon.user_id!==user.id || (expected && expected!==coupon.id)) return rejected({code:"unavailable"})
  const {data:check,error} = await supabase.rpc("redeem_coupon",{
    p_instance:instance_id,p_coupon:coupon.id,p_confirm:false,p_request:null,p_notes:null,
  })
  if (error || !check) return NextResponse.json({error:"No se pudo consultar el canje"},{status:503})
  if (check.code) return rejected(check)

  return NextResponse.json({
    consumer_name: instance.consumer_name,
    consumer_phone: instance.consumer_phone,
    coupon_title: coupon.title,
    business_name: coupon.business_name,
  })
}
