import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { notifyMerchant } from "@/lib/email/notify"
import { SITE_URL } from "@/lib/site-url"

export const dynamic = "force-dynamic"

/**
 * Reporte semanal por comercio, disparado por Vercel Cron (ver vercel.json).
 *
 * Requiere `CRON_SECRET` en el entorno. Vercel manda `Authorization: Bearer
 * <CRON_SECRET>` en cada ejecución. Si la variable no está, el endpoint falla
 * cerrado: nunca manda correos sin ese secreto.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error("[cron] falta CRON_SECRET: el reporte no se envía")
    return NextResponse.json({ error: "CRON_SECRET no configurada" }, { status: 500 })
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  }

  const admin = createAdminClient()
  if (!admin) {
    return NextResponse.json({ error: "sin service role" }, { status: 500 })
  }

  const { data: profiles, error } = await admin.from("profiles").select("id, email")
  if (error) {
    console.error("[cron] no se pudieron leer los perfiles:", error.message)
    return NextResponse.json({ error: "no se pudo leer" }, { status: 500 })
  }

  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString()
  let enviados = 0

  for (const p of profiles ?? []) {
    const email = (p.email as string | null)?.trim()
    if (!email) continue

    const { data: coupons } = await admin
      .from("coupons")
      .select("id, title")
      .eq("user_id", p.id)

    if (!coupons || coupons.length === 0) continue

    const ids = coupons.map((c) => c.id)

    const { count: semana } = await admin
      .from("redemptions")
      .select("id, coupon_instances!inner(coupon_id)", { count: "exact", head: true })
      .in("coupon_instances.coupon_id", ids)
      .gte("redeemed_at", desde)

    const { count: total } = await admin
      .from("redemptions")
      .select("id, coupon_instances!inner(coupon_id)", { count: "exact", head: true })
      .in("coupon_instances.coupon_id", ids)

    const n = semana ?? 0
    const t = total ?? 0

    const ok = await notifyMerchant({
      to: email,
      subject: n > 0 ? `Tus canjes de la semana: ${n}` : "Tu resumen semanal de Ecocupon.cl",
      heading: "Tu resumen de la semana",
      body: [
        n > 0
          ? `Esta semana anotaste ${n} ${n === 1 ? "canje" : "canjes"}.`
          : "Esta semana no anotaste canjes. Si promocionaste y nadie lo mostró, prueba cambiar la promo.",
        `En total llevas ${t} ${t === 1 ? "canje" : "canjes"}.`,
        "Recuerda anotar cada canje en el mostrador: ese número es el que te dice si la promoción sirvió.",
      ],
      cta: { label: "Ver mis cupones", url: `${SITE_URL}/dashboard` },
    })

    if (ok) enviados++
  }

  return NextResponse.json({ ok: true, comercios: (profiles ?? []).length, enviados })
}
