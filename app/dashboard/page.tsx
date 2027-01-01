import Link from "next/link"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { effectivePlan, limitsFor, PLAN_LIMITS, trialDaysLeft } from "@/lib/plans"
import { FLOW_PLANS } from "@/lib/flow"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty, EmptyHeader, EmptyTitle,
  EmptyDescription, EmptyMedia,
} from "@/components/ui/empty"
import {
  AlertCircle, Plus, Ticket, Eye, QrCode,
} from "lucide-react"
import { CouponCard } from "@/components/coupon-card"
import Connect from "@/app/integraciones/connect"
import { MerchantOnboarding } from "@/components/merchant-onboarding"
import { ONBOARDING_KEY, readPreferences, defaultPreferences, primaryRoute } from "@/lib/merchant-onboarding"

// ────────────────────────────────────────────────────────────────────────────
// Página principal del dashboard
// ────────────────────────────────────────────────────────────────────────────
export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect("/auth/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at, billing_period, rut, business_name, flow_subscription_id")
    .eq("id", user.id)
    .single()

  const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
  const limits = limitsFor(plan)
  const trialLeft = trialDaysLeft(profile?.trial_ends_at)
  const paidUntil = profile?.plan_ends_at ? new Date(profile.plan_ends_at) : null
  const planActive = plan !== "free" && paidUntil !== null && paidUntil > new Date()
  const hasSubscription = Boolean(profile?.flow_subscription_id) && planActive

  const businessName =
    profile?.business_name ||
    (user.user_metadata?.business_name as string | undefined) ||
    "Mi negocio"

  const { data: coupons, error: couponsError } = await supabase
    .from("coupons")
    .select(
      "id, title, business_name, coupon_code, discount_percentage, generated_image_url, logo_url, is_public, views, shares_count, created_at",
    )
    .eq("user_id", user.id)
    .gt("discount_percentage", 0)
    .order("created_at", { ascending: false })

  const { count: redemptions } = await supabase
    .from("redemptions")
    .select("id", { count: "exact", head: true })
    .eq("redeemed_by", user.id)

  const stats = {
    total: coupons?.length ?? 0,
    views: coupons?.reduce((acc, c) => acc + (c.views || 0), 0) ?? 0,
    redemptions: redemptions ?? 0,
  }

  // Cupones recientes (últimos 3 en el panel principal)
  const recentCoupons = coupons?.slice(0, 3) ?? []

  const onboarding = readPreferences(user.user_metadata?.[ONBOARDING_KEY])
  const preferences = onboarding ?? defaultPreferences(plan)
  const actionRoute = primaryRoute(preferences.channel, plan)

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-8">
      <MerchantOnboarding plan={plan} initial={onboarding} firstPromotion={!couponsError && stats.total === 0} />
      {/* Error de carga */}
      {couponsError && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          No pudimos cargar tus cupones. Recarga la página.
        </div>
      )}

      {/* ── Encabezado del panel ─────────────────────────────────────────── */}
      <div className="rounded-2xl bg-[#123b31] px-6 py-6 text-white sm:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#ccf27f]">
              {PLAN_LIMITS[plan].label}
              {trialLeft > 0 ? ` · Prueba activa: ${trialLeft} ${trialLeft === 1 ? "día" : "días"}` : hasSubscription ? " · Suscripción activa" : plan === "free" ? "" : " · Acceso habilitado"}
              {trialLeft === 0 && planActive && paidUntil &&
                ` hasta ${paidUntil.toLocaleDateString("es-CL", { day: "2-digit", month: "long" })}`}
            </p>
            <h1 className="mt-1 text-2xl font-bold leading-tight">
              {businessName}
            </h1>
          </div>
          {/* CTA principal: crear cupón */}
          <Button asChild className="gap-2 bg-[#ccf27f] text-[#123b31] hover:bg-[#e1f5b4] font-semibold">
            <Link href={actionRoute}>
              <Plus className="h-4 w-4" />
              {preferences.channel === "ecommerce" && plan !== "free" ? "Promocionar producto" : "Crear promoción"}
            </Link>
          </Button>
        </div>

        {/* Estado del plan */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
          <span className="text-xs text-white/60">
            {plan === "free"
              ? "Acceso limitado · elige un plan cuando lo necesites"
              : plan === "pro"
                ? `${limits.couponsPerMonth} cupones al mes · logo · publicidad para compartir · ChatGPT opcional`
                : "Cupones ilimitados · catálogo Jumpseller · publicidad y ChatGPT opcional"}
          </span>
          {plan !== "agencia" && (
            <Link
              href="/dashboard/cuenta"
              className="ml-auto text-xs font-semibold text-[#ccf27f] hover:underline"
            >
              {hasSubscription ? "Gestionar mi suscripción →" : "Ver mi plan →"}
            </Link>
          )}
        </div>
      </div>

      {/* ── Métricas reales ────────────────────────────────────────────── */}
      <div id="resultados" className="grid scroll-mt-20 gap-4 sm:grid-cols-3">
        {[
          {
            icon: <Ticket className="h-5 w-5" style={{ color: "#123b31" }} />,
            value: stats.total,
            label: "Promociones creadas",
            bg: "bg-[#ccf27f]/20",
            href: "/dashboard/mis-cupones",
          },
          {
            icon: <Eye className="h-5 w-5 text-blue-600" />,
            value: stats.views,
            label: "Visualizaciones",
            bg: "bg-blue-50",
            href: null,
          },
          {
            icon: <QrCode className="h-5 w-5 text-primary" />,
            value: stats.redemptions,
            label: "Canjes registrados",
            bg: "bg-secondary",
            href: "/dashboard/mis-cupones",
          },
        ].map(({ icon, value, label, bg, href }) => {
          const inner = (
            <CardContent className="flex items-center gap-4 p-5">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${bg}`}>
                {icon}
              </div>
              <div>
                <p className="text-2xl font-bold">{value}</p>
                <p className="text-sm text-muted-foreground">{label}</p>
              </div>
            </CardContent>
          )
          return (
            <Card key={label} className="border-border">
              {href ? (
                <Link href={href} className="block hover:opacity-80 transition-opacity">
                  {inner}
                </Link>
              ) : (
                inner
              )}
            </Card>
          )
        })}
      </div>

      {stats.total > 0 && <Connect mode="results" />}

      {/* ── Promociones recientes ─────────────────────────────────────── */}
      {recentCoupons.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Promociones recientes</h2>
            {(coupons?.length ?? 0) > 3 && (
              <Link
                href="/dashboard/mis-cupones"
                className="text-sm font-medium text-primary hover:underline"
              >
                Ver todas ({coupons?.length}) →
              </Link>
            )}
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {recentCoupons.map((coupon) => (
              <CouponCard key={coupon.id} coupon={coupon} previewFrom="panel" showActions />
            ))}
          </div>
        </section>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Ticket className="h-10 w-10" />
            </EmptyMedia>
            <EmptyTitle>Sin promociones todavía</EmptyTitle>
            <EmptyDescription>
              Crea una promoción para empezar a medir tus visitas y canjes.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {/* ── Configuración / suscripción (zona secundaria) ────────────── */}
      {plan === "free" && (
        <div className="rounded-2xl border border-dashed border-muted-foreground/30 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">Sin plan activo</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tu acceso está limitado a {limits.couponsPerMonth} cupones al mes. Contrata Emprendedor o Ecommerce para ampliar las funciones.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {profile?.rut ? (
                <>
                  <Link href="/dashboard/cuenta">
                    <Button size="sm" variant="default">
                      Activar Emprendedor · ${FLOW_PLANS.pro.mensual!.amount.toLocaleString("es-CL")}/mes
                    </Button>
                  </Link>
                  <Link href="/prueba">
                    <Button size="sm" variant="outline">
                      Probar gratis →
                    </Button>
                  </Link>
                </>
              ) : (
                <Link href="/dashboard/cuenta">
                  <Button size="sm" variant="outline">
                    Completar datos para suscribirte →
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
