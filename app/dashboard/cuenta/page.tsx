import Link from "next/link"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { trialAllowsEmail, trialCampaignLimit } from "@/lib/trial/config"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { effectivePlan, PLAN_LIMITS, trialDaysLeft } from "@/lib/plans"
import { FLOW_PLANS } from "@/lib/flow"
import { RutForm } from "@/components/rut-form"
import { FlowSubscribe } from "@/components/flow-subscribe"
import { PlanCodeForm } from "@/components/plan-code-form"

const DATE = new Intl.DateTimeFormat("es-CL", {
  day: "2-digit",
  month: "long",
  year: "numeric",
  timeZone: "America/Santiago",
})

export const metadata = { title: "Mi cuenta" }

export default async function CuentaPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/auth/login")

  const { estado } = await searchParams

  const { data: profile } = await supabase
    .from("profiles")
    .select("rut, plan_type, trial_ends_at, plan_ends_at, billing_period, flow_subscription_id")
    .eq("id", user.id)
    .single()

  const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
  const trialLeft = trialDaysLeft(profile?.trial_ends_at)
  const paidUntil = profile?.plan_ends_at ? new Date(profile.plan_ends_at) : null
  const planActive = plan !== "free" && paidUntil !== null && paidUntil > new Date()
  const campaignLimit = trialAllowsEmail(user.email) ? trialCampaignLimit() : null
  const promoResult = campaignLimit ? await createAdminClient()?.rpc("ecocupon_referral_trial", {
    p_user: user.id, p_action: "status", p_ref: null, p_coupon: null, p_plan: null, p_limit: campaignLimit,
  }) : null
  const promo = promoResult?.data
  const promoActive = planActive && promo?.plan === plan && typeof promo?.active_until === "string" &&
    new Date(promo.active_until).getTime() === paidUntil?.getTime()

  return (
    <div className="mx-auto min-w-0 max-w-4xl space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Mi cuenta</h1>
        <p className="text-muted-foreground">Tu plan, tu RUT y la boleta de la suscripción.</p>
      </div>

      {estado === "activo" ? (
        <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
          Suscripción activa. Ya puedes usar las funciones de tu plan.
        </div>
      ) : null}
      {estado === "tarjeta" ? (
        <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          No quedó registrada la tarjeta. Inténtalo de nuevo.
        </div>
      ) : null}
      {estado === "pendiente" ? (
        <div className="rounded-lg bg-muted p-3 text-sm" role="status">
          Quedó pendiente confirmar el cobro con Flow. El acceso se activa cuando Flow confirme el
          pago; si tu tarjeta fue rechazada, escríbenos por WhatsApp.
        </div>
      ) : null}
      {estado === "error" ? (
        <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          No pudimos completar el cobro. Si te cobraron, escríbenos por WhatsApp.
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Plan actual</CardTitle>
          <CardDescription>
            {planActive && paidUntil
              ? promoActive ? `Prueba de ${PLAN_LIMITS[plan].label} hasta el ${DATE.format(paidUntil)}, sin renovación automática.`
                : `${PLAN_LIMITS[plan].label}, hasta el ${DATE.format(paidUntil)}${profile?.billing_period ? ` (plan ${profile.billing_period})` : ""}.`
              : plan === "business" || plan === "agencia" ? `${PLAN_LIMITS[plan].label}.`
              : plan === "pro" && trialLeft > 0
                ? `Prueba de Emprendedor: ${trialLeft} ${trialLeft === 1 ? "día" : "días"} restantes, sin tarjeta ni renovación automática.`
                : "Sin plan contratado. Crea tu primera promoción o elige un plan cuando quieras."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {plan === "business" || plan === "agencia"
              ? "Cupones ilimitados, catálogo Jumpseller, piezas gráficas por producto, logo, descarga y difusión manual, y asistentes compatibles."
              : plan === "pro"
                ? `${PLAN_LIMITS.pro.couponsPerMonth} cupones al mes, logo en el cupón, publicidad descargable, difusión manual y asistentes compatibles.`
                : "Con Emprendedor: 50 cupones al mes, logo en el cupón, diseños de Canva mediante importación y acceso con asistentes externos. Comparte manualmente tus promociones."}
          </p>

          {planActive || plan === "business" || plan === "agencia" ? null : (
            <div className="space-y-3">
              <h2 className="mb-2 text-sm font-medium">Suscribirme</h2>
              <FlowSubscribe
                plans={[
                  { key: "pro", label: "Emprendedor", price: FLOW_PLANS.pro.mensual!.amount },
                  { key: "business", label: "Ecommerce", price: FLOW_PLANS.business.mensual!.amount },
                ]}
                disabled={!profile?.rut}
              />
              <p className="text-sm text-muted-foreground">
                ¿Administrarás promociones de varios comercios?{" "}
                <a
                  className="font-semibold text-primary underline underline-offset-2"
                  href="https://wa.me/56979540471?text=Hola,%20me%20interesa%20el%20plan%20Agencia%20de%20Ecocupon"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Consultar el plan Agencia
                </a>
              </p>
            </div>
          )}
          {campaignLimit && !planActive && plan !== "business" && plan !== "agencia" && (
            <Link href="/prueba" className="inline-flex text-sm font-semibold text-primary underline">
              Probar Emprendedor o Ecommerce sin tarjeta
            </Link>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Código de prueba</CardTitle>
          <CardDescription>
            Si te enviamos un código por WhatsApp o correo, canjéalo aquí para activar un plan
            por unos días, sin tarjeta.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PlanCodeForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Datos de la boleta</CardTitle>
          <CardDescription>El RUT con el que se emite cada cobro de Flow.</CardDescription>
        </CardHeader>
        <CardContent>
          <RutForm rut={profile?.rut ?? null} />
        </CardContent>
      </Card>
    </div>
  )
}