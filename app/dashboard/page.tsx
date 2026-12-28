import Link from "next/link"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { effectivePlan, limitsFor, PLAN_LIMITS, trialDaysLeft, type PlanType } from "@/lib/plans"
import { FLOW_PLANS } from "@/lib/flow"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty, EmptyHeader, EmptyTitle,
  EmptyDescription, EmptyMedia, EmptyContent,
} from "@/components/ui/empty"
import {
  AlertCircle, Plus, Ticket, Eye, QrCode, Lock,
  Store, Image as ImageIcon, Share2,
} from "lucide-react"
import { CouponCard } from "@/components/coupon-card"
import { MerchantOnboarding } from "@/components/merchant-onboarding"
import { ONBOARDING_KEY, readPreferences, defaultPreferences, primaryRoute, type Preferences } from "@/lib/merchant-onboarding"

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
      <div className="rounded-2xl bg-[#142d24] px-6 py-6 text-white sm:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-lime-300">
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
          <Link href={actionRoute}>
            <Button
              className="gap-2 bg-[#bef264] text-[#142d24] hover:bg-[#d4f78a] font-semibold"
            >
              <Plus className="h-4 w-4" />
              {preferences.channel === "ecommerce" && plan !== "free" ? "Promocionar producto" : "Crear promoción"}
            </Button>
          </Link>
        </div>

        {/* Estado del plan */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
          <span className="text-xs text-white/60">
            {plan === "free"
              ? "Acceso limitado · elige un plan cuando lo necesites"
              : plan === "pro"
                ? `${limits.couponsPerMonth} cupones al mes · logo · publicidad para compartir · asistentes compatibles`
                : "Cupones ilimitados · catálogo Jumpseller · publicidad y asistentes compatibles"}
          </span>
          {plan !== "agencia" && (
            <Link
              href="/dashboard/cuenta"
              className="ml-auto text-xs font-semibold text-lime-300 hover:underline"
            >
              {hasSubscription ? "Gestionar mi suscripción →" : "Ver mi plan →"}
            </Link>
          )}
        </div>
      </div>

      <MerchantStart plan={plan} trialLeft={trialLeft} firstPromotion={stats.total === 0} preferences={preferences} />

      {/* ── Métricas reales ────────────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            icon: <Ticket className="h-5 w-5" style={{ color: "#142d24" }} />,
            value: stats.total,
            label: "Promociones creadas",
            bg: "bg-[#bef264]/20",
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
            icon: <QrCode className="h-5 w-5 text-emerald-600" />,
            value: stats.redemptions,
            label: "Canjes registrados",
            bg: "bg-emerald-50",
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

      {/* ── Acciones rápidas ──────────────────────────────────────────── */}
      <section aria-labelledby="quick-actions-title">
        <h2 id="quick-actions-title" className="mb-4 text-lg font-semibold">
          Acciones
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Crear desde catálogo */}
          {(preferences.channel === "ecommerce" || limits.jumpseller) && <QuickAction
            href={plan !== "free" ? "/integraciones?onboarding=jumpseller#comercios" : "/dashboard/cuenta"}
            icon={<Store className="h-5 w-5" />}
            title="Desde catálogo"
            description="Importa un producto de Jumpseller"
            locked={plan === "free"}
            lockLabel="Plan Emprendedor o superior"
            accent
          />}
          {/* Crear oferta manual */}
          <QuickAction
            href="/dashboard/crear"
            icon={<Plus className="h-5 w-5" />}
            title="Oferta manual"
            description="Sube foto y describe tu producto o servicio"
          />
          {/* Pieza gráfica: composición automática con la foto del comercio */}
          <QuickAction
            href="/dashboard/mis-cupones"
            icon={<ImageIcon className="h-5 w-5" />}
            title="Crear pieza gráfica"
            description="Compón tu publicidad con tu foto, el catálogo o una imagen externa"
          />
          {/* Mis cupones / difusión */}
          <QuickAction
            href="/dashboard/mis-cupones"
            icon={<Share2 className="h-5 w-5" />}
            title="Mis promociones"
            description="Ver, editar y compartir tus cupones activos"
          />
        </div>
      </section>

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
              Crea tu primera promoción y empieza a atraer clientes
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/dashboard/crear">
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                Crear mi primera promoción
              </Button>
            </Link>
          </EmptyContent>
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

// ────────────────────────────────────────────────────────────────────────────
// Componente de acción rápida
// ────────────────────────────────────────────────────────────────────────────
function QuickAction({
  href,
  icon,
  title,
  description,
  locked = false,
  lockLabel,
  accent = false,
}: {
  href: string
  icon: React.ReactNode
  title: string
  description: string
  locked?: boolean
  lockLabel?: string
  accent?: boolean
}) {
  return (
    <Link
      href={href}
      className={`group flex items-start gap-3 rounded-xl border p-4 transition-colors hover:border-primary/40 hover:bg-primary/5 ${
        accent ? "border-[#142d24]/20 bg-[#142d24]/5" : "border-border bg-background"
      } ${locked ? "opacity-70" : ""}`}
    >
      <span
        className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${
          accent ? "bg-[#142d24] text-[#bef264]" : "bg-muted text-foreground"
        }`}
      >
        {locked ? <Lock className="h-4 w-4" /> : icon}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold leading-tight">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {locked && lockLabel ? `Requiere ${lockLabel}` : description}
        </p>
      </div>
    </Link>
  )
}


function MerchantStart({ plan, trialLeft, firstPromotion, preferences }: { plan: PlanType; trialLeft: number; firstPromotion: boolean; preferences: Preferences }) {
  const shop = preferences.channel === "ecommerce"
  const assistant = preferences.assistant
  const assistantLabel = assistant === "chatgpt" ? "ChatGPT" : assistant === "claude" ? "Claude" : "Gemini"
  return (
    <section aria-labelledby="merchant-start-title" className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 sm:p-6">
      <h2 id="merchant-start-title" className="text-xl font-semibold">{firstPromotion ? "Tu primera promoción" : "Siguiente campaña"}</h2>
      {trialLeft > 0 && <p className="mt-1 text-sm text-muted-foreground">Prueba Emprendedor sin tarjeta ni renovación automática.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-background p-4">
          <p className="font-semibold">{shop ? "1. Selecciona un producto" : "1. Prepara tu oferta"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{shop ? "Utiliza el catálogo o crea con tus propios datos." : "Define producto, descuento y condiciones."}</p>
          <Button asChild size="sm" className="mt-3"><Link href={primaryRoute(preferences.channel,plan)}>{shop && plan!=="free" ? "Mi tienda" : "Crear promoción"}</Link></Button>
          {shop && <Link className="mt-2 block text-sm underline" href="/dashboard/crear">Crear manualmente</Link>}
        </div>
        <div className="rounded-xl border bg-background p-4">
          <p className="font-semibold">2. Crea tu publicidad</p>
          <p className="mt-1 text-sm text-muted-foreground">{preferences.design==="canva" ? "Exporta tu diseño de Canva e impórtalo en el cupón." : "Usa tu foto, catálogo o una imagen externa."}</p>
          <Button asChild size="sm" variant="outline" className="mt-3"><Link href="/dashboard/mis-cupones">Mis promociones</Link></Button>
          {preferences.design==="canva"&&<Link className="mt-2 block text-sm underline" href="/integraciones#canva">Guía de Canva</Link>}
        </div>
        <div className="rounded-xl border bg-background p-4">
          <p className="font-semibold">3. Comparte y mide</p><p className="mt-1 text-sm text-muted-foreground">Descarga imagen, enlace y QR. Revisa visitas y canjes.</p>
          <Button asChild size="sm" variant="outline" className="mt-3"><Link href="/dashboard/mis-cupones">Ver resultados</Link></Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        <Link href="/integraciones#comercios" className="font-medium text-primary underline">Gestionar conexiones</Link>
        {assistant!=="none" && <Link href={`/integraciones#${assistant}`} className="font-medium text-primary underline">Configurar {assistantLabel}</Link>}
        <Link href="/dashboard/cuenta" className="font-medium text-primary underline">Mi plan</Link>
      </div>
    </section>
  )
}
