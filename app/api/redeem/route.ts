import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { notifyMerchant } from "@/lib/email/notify"
import { SITE_URL } from "@/lib/site-url"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const messages = {
  not_found: [404, "Instancia no encontrada"],
  forbidden: [403, "Sin permiso para este cupón"],
  inactive: [410, "Esta instancia está inactiva"],
  instance_expired: [410, "Esta instancia venció"],
  campaign_expired: [410, "La campaña venció"],
  already_redeemed: [409, "Ya se registró un canje para este periodo"],
  max_reached: [409, "Se alcanzó el límite de canjes para este cupón"],
} as const

type Result = {
  ok: boolean
  reason?: keyof typeof messages
  redemption_id: string | null
  redeemed_at: string | null
  consumer_name: string
  consumer_phone: string | null
  coupon_id: string
  coupon_title: string
  business_name: string
  campaign_total: number | null
  loyalty_goal: number | null
  loyalty_prize: string | null
  loyalty_reset_at: string | null
  last_redeemed_at?: string
}

async function redeem(req: NextRequest, confirm: boolean) {
  const session = await createClient()
  const {data: {user}, error: authError} = await session.auth.getUser()
  if (authError || !user) return NextResponse.json({error: "No autenticado"}, {status: 401})

  let instance_id: unknown = new URL(req.url).searchParams.get("instance_id")
  let notes: string | null = null
  if (confirm) {
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({error: "Body inválido"}, {status: 400})
    }
    instance_id = body.instance_id
    if (typeof body.notes === "string") notes = body.notes.trim().slice(0, 500)
  }
  if (typeof instance_id !== "string" || !UUID_RE.test(instance_id)) {
    return NextResponse.json({error: "instance_id inválido"}, {status: 400})
  }

  const admin = createAdminClient()
  if (!admin) return NextResponse.json({error: "Canje sin configurar"}, {status: 500})

  const {data, error} = await admin.rpc("merchant_redeem_coupon", {
    p_instance: instance_id, p_actor: user.id, p_confirm: confirm, p_notes: notes,
  })
  if (error || !data) {
    console.error("[redeem] Error procesando canje:", error?.message)
    return NextResponse.json({error: "No se pudo procesar el canje. Intenta de nuevo."}, {status: 500})
  }
  const row = data as Result
  if (!row.ok) {
    const detail = row.reason && Object.hasOwn(messages, row.reason) ? messages[row.reason] : null
    if (!detail) return NextResponse.json({error: "No se pudo verificar el canje"}, {status: 500})
    return NextResponse.json({
      error: detail[1], code: row.reason,
      ...(row.reason === "already_redeemed" ? {
        consumer_name: row.consumer_name, last_redeemed_at: row.last_redeemed_at,
      } : {}),
    }, {status: confirm && row.reason === "inactive" ? 409 : detail[0]})
  }
  if (!confirm) return NextResponse.json({
    consumer_name: row.consumer_name,
    consumer_phone: row.consumer_phone,
    coupon_title: row.coupon_title,
    business_name: row.business_name,
  })

  // Avisos al comercio. No bloquean: el canje ya quedó registrado, y
  //    notifyMerchant nunca lanza.
  try {
    const { data: perfil } = await admin
      .from("profiles")
      .select("email")
      .eq("id", user.id)
      .maybeSingle()
    const email = (perfil?.email as string | null | undefined)?.trim()
    const panelUrl = `${SITE_URL}/dashboard/${row.coupon_id}/canjes`

    if (email) {
      const total = row.campaign_total

      if (total === 1) {
        await notifyMerchant({
          to: email,
          subject: `Tu cupón "${row.coupon_title}" tuvo su primer canje`,
          heading: "Primer canje registrado",
          body: [
            `Alguien mostró tu cupón "${row.coupon_title}" y quedó anotado.`,
            "Cada canje que anotes en el mostrador es un cliente que vino por la promoción.",
          ],
          cta: { label: "Ver el historial", url: panelUrl },
        })
      } else if (total === 10) {
        await notifyMerchant({
          to: email,
          subject: `Llevas 10 canjes en "${row.coupon_title}"`,
          heading: "10 canjes acumulados",
          body: [
            `Ya anotaste 10 canjes en "${row.coupon_title}".`,
            "Ese número te dice si la promoción sirvió: compáralo con la semana pasada.",
          ],
          cta: { label: "Ver el historial", url: panelUrl },
        })
      }

      if (row.loyalty_goal) {
        const { count: sellos } = await admin
          .from("redemptions")
          .select("id", { count: "exact", head: true })
          .eq("instance_id", instance_id)
          .gt("redeemed_at", row.loyalty_reset_at ?? "1970-01-01T00:00:00.000Z")

        if (sellos === row.loyalty_goal) {
          await notifyMerchant({
            to: email,
            subject: `Tarjeta de premios completa en "${row.coupon_title}"`,
            heading: "Tarjeta completa",
            body: [
              `${row.consumer_name} completó los ${row.loyalty_goal} sellos de "${row.coupon_title}".`,
              row.loyalty_prize
                ? `Premio a entregar: ${row.loyalty_prize}.`
                : "Entrega el premio y comienza una tarjeta nueva desde el panel.",
            ],
            cta: { label: "Abrir el panel", url: `${SITE_URL}/dashboard/${row.coupon_id}/validar` },
          })
        }
      }
    }
  } catch (err) {
    console.error("[redeem] aviso al comercio:", err instanceof Error ? err.message : String(err))
  }

  return NextResponse.json({
    redemption_id: row.redemption_id,
    redeemed_at: row.redeemed_at,
    consumer_name: row.consumer_name,
    coupon_title: row.coupon_title,
    business_name: row.business_name,
  })
}

export function POST(req: NextRequest) {
  return redeem(req, true)
}

export function GET(req: NextRequest) {
  return redeem(req, false)
}
