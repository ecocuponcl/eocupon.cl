import Link from "next/link"
import Image from "next/image"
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
import { AlertCircle, Plus, Ticket, Eye, QrCode, ArrowRight, Lock, CheckCircle2 } from "lucide-react"
import { CouponCard } from "@/components/coupon-card"

// ── Integraciones disponibles por plan ────────────────────────────────────────
const INTEGRATIONS: Array<{
  id: string
  name: string
  logo: React.ReactNode
  description: string
  features: string[]
  href: string
  requiredPlan: PlanType
  badge?: string
}> = [
  {
    id: "instagram",
    name: "Instagram",
    logo: (
      <span className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-xl bg-white ring-1 ring-rose-100">
        <Image src="/integrations/instagram.svg" alt="" width={22} height={22} />
      </span>
    ),
    description: "Publica tus cupones en Instagram directamente desde el panel.",
    features: ["Cuenta profesional vinculada", "Publicación de cupones con imagen", "Seguimiento de publicaciones"],
    href: "/integraciones#comercios",
    requiredPlan: "pro",
  },
  {
    id: "jumpseller",
    name: "Jumpseller",
    logo: (
      <Image src="/integrations/jumpseller.svg" alt="Jumpseller" width={130} height={32}
        className="h-7 w-auto object-contain object-left" />
    ),
    description: "Importa tu catálogo para crear cupones asociados a productos.",
    features: ["Productos, precios y variantes", "Cupones vinculados al catálogo", "Publicación social incluida"],
    href: "/integraciones#comercios",
    requiredPlan: "business",
  },
  {
    id: "publora",
    name: "Publora",
    logo: (
      <span className="text-[1.1rem] font-black tracking-tight text-[#1a1a2e]">Publora</span>
    ),
    description: "Programa y publica contenido en múltiples redes desde un solo lugar.",
    features: ["15 publicaciones al mes", "3 cuentas sociales", "Programación hasta 7 días"],
    href: "/integraciones#comercios",
    requiredPlan: "pro",
    badge: "Publicación social",
  },
  {
    id: "metricool",
    name: "Metricool",
    logo: (
      <span className="text-[1.1rem] font-black tracking-tight" style={{ color: "#FF5C6A" }}>metricool</span>
    ),
    description: "Analítica y programación de contenido para redes sociales.",
    features: ["Analítica de redes sociales", "Programación de publicaciones", "Reportes de rendimiento"],
    href: "https://metricool.com",
    requiredPlan: "pro",
    badge: "Próximamente",
  },
  {
    id: "omnisend",
    name: "Omnisend",
    logo: (
      <Image src="/integrations/omnisend.svg" alt="Omnisend" width={110} height={30}
        className="h-7 w-auto object-contain object-left" />
    ),
    description: "Email marketing con eventos de activación y canje de cupones.",
    features: ["Eventos de activación y canje", "Solo con consentimiento del cliente", "Clave cifrada en servidor"],
    href: "/integraciones#comercios",
    requiredPlan: "free",
    badge: "Add-on",
  },
]

const PLAN_RANK: Record<PlanType, number> = { free: 0, pro: 1, business: 2, agencia: 3 }
function planCovers(user: PlanType, required: PlanType) {
  return PLAN_RANK[user] >= PLAN_RANK[required]
}

// ── Plan badges ──────────────────────────────────────────────────────────────
const UPGRADE_LABEL: Record<PlanType, string> = {
  free:     "Plan Instagram",
  pro:      "Plan Jumpseller",
  business: "Plan Agencia",
  agencia:  "",
}

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect("/auth/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at, billing_period, rut")
    .eq("id", user.id)
    .single()

  const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
  const limits = limitsFor(plan)
  const trialLeft = trialDaysLeft(profile?.trial_ends_at)
  const paidUntil = profile?.plan_ends_at ? new Date(profile.plan_ends_at) : null
  const planActive = plan !== "free" && paidUntil !== null && paidUntil > new Date()

  const { data: coupons, error: couponsError } = await supabase
    .from("coupons")
    .select("id, title, business_name, coupon_code, discount_percentage, generated_image_url, is_public, views, shares_count, created_at")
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

  const monthlyPrice = plan === "free"
    ? FLOW_PLANS.pro.mensual!.amount
    : plan === "pro"
      ? FLOW_PLANS.business.mensual!.amount
      : null

  return (
    <div className="space-y-8">
      {couponsError && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          No pudimos cargar tus cupones. Recarga la página.
        </div>
      )}

      {/* ── Encabezado ── */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Mi panel</h1>
          <p className="text-muted-foreground">
            Plan <strong>{PLAN_LIMITS[plan].label}</strong>
            {trialLeft > 0 && ` · ${trialLeft} días de prueba`}
            {planActive && paidUntil && ` · vigente hasta ${paidUntil.toLocaleDateString("es-CL", { day: "2-digit", month: "long" })}`}
          </p>
        </div>
        <Link href="/dashboard/crear">
          <Button className="gap-2">
            <Plus className="h-4 w-4" />
            Crear cupón
          </Button>
        </Link>
      </div>

      {/* ── Carrito / plan ── */}
      <div className="rounded-2xl border border-border bg-muted/30 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-foreground">
              {planActive
                ? `Suscrito al plan ${PLAN_LIMITS[plan].label}`
                : plan !== "free"
                  ? `${PLAN_LIMITS[plan].label} · sin suscripción activa`
                  : "Sin plan contratado"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {plan === "free"
                ? `${limits.couponsPerMonth} cupones al mes · sin logo · sin Instagram`
                : plan === "pro"
                  ? `${limits.couponsPerMonth} cupones al mes · logo · Instagram · Publora`
                  : "Cupones ilimitados · todo incluido · Jumpseller"}
            </p>
          </div>
          {/* Botones de suscripción / upgrade */}
          {plan !== "agencia" && plan !== ("agencia" as PlanType) && (
            <div className="flex flex-wrap gap-3">
              {!planActive && plan === "pro" && profile?.rut && (
                <SubscribeButton planKey="pro" label="Activar Instagram" price={FLOW_PLANS.pro.mensual!.amount} />
              )}
              {plan === "free" && profile?.rut && (
                <SubscribeButton planKey="pro" label={`Instagram · $${FLOW_PLANS.pro.mensual!.amount.toLocaleString("es-CL")}/mes`} price={FLOW_PLANS.pro.mensual!.amount} />
              )}
              {(plan === "free" || plan === "pro") && profile?.rut && (
                <SubscribeButton planKey="business" label={`Jumpseller · $${FLOW_PLANS.business.mensual!.amount.toLocaleString("es-CL")}/mes`} price={FLOW_PLANS.business.mensual!.amount} />
              )}
              {!profile?.rut && (
                <Link href="/dashboard/cuenta">
                  <Button variant="outline" size="sm">Completar datos para suscribirte →</Button>
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Extras disponibles */}
        {plan !== "free" && (
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-full bg-background px-3 py-1 text-xs font-medium ring-1 ring-border">
              + Omnisend <Link href="/integraciones#comercios" className="ml-1 text-primary hover:underline">conectar</Link>
            </span>
            <span className="rounded-full bg-background px-3 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border">
              + Metricool <span className="ml-1 text-muted-foreground/60">próximamente</span>
            </span>
            <Link href="/dashboard/cuenta" className="rounded-full bg-background px-3 py-1 text-xs font-medium text-primary ring-1 ring-primary/40 hover:bg-primary/5">
              Gestionar suscripción →
            </Link>
          </div>
        )}
        {plan === "free" && (
          <p className="mt-3 text-xs text-muted-foreground">
            Sin tarjeta para registrarte.{" "}
            <Link href="/prueba" className="font-semibold text-primary hover:underline">
              Probar un plan sin pagar →
            </Link>
          </p>
        )}
      </div>

      {/* ── Stats ── */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { icon: <Ticket className="h-5 w-5 text-primary" />, value: stats.total, label: "Cupones creados", bg: "bg-primary/10" },
          { icon: <Eye className="h-5 w-5 text-blue-600" />, value: stats.views, label: "Visualizaciones", bg: "bg-blue-50" },
          { icon: <QrCode className="h-5 w-5 text-emerald-600" />, value: stats.redemptions, label: "Canjes registrados", bg: "bg-emerald-50" },
        ].map(({ icon, value, label, bg }) => (
          <Card key={label} className="border-border">
            <CardContent className="flex items-center gap-4 p-5">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${bg}`}>{icon}</div>
              <div>
                <p className="text-2xl font-bold">{value}</p>
                <p className="text-sm text-muted-foreground">{label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ── Integraciones según plan ── */}
      <section aria-labelledby="integrations-title" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="integrations-title" className="text-lg font-semibold">Integraciones</h2>
            <p className="text-sm text-muted-foreground">
              Las marcadas con{" "}
              <Lock className="inline h-3.5 w-3.5 text-muted-foreground/60" aria-hidden />
              {" "}requieren un plan superior.
            </p>
          </div>
          <Link href="/integraciones" className="text-sm font-medium text-primary hover:underline">
            Gestionar →
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((integ) => {
            const available = planCovers(plan, integ.requiredPlan)
            const isComingSoon = integ.badge === "Próximamente"
            return (
              <Card
                key={integ.id}
                className={`border transition-colors ${available ? "border-border hover:border-primary/40" : "border-dashed border-muted-foreground/30 opacity-70"}`}
              >
                <CardContent className="flex h-full flex-col gap-3 p-5">
                  <div className="flex min-h-8 items-center justify-between gap-2">
                    {integ.logo}
                    <div className="flex items-center gap-1.5">
                      {integ.badge && (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          integ.badge === "Próximamente"
                            ? "bg-muted text-muted-foreground"
                            : integ.badge === "Add-on"
                              ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                              : "bg-primary/10 text-primary"
                        }`}>
                          {integ.badge}
                        </span>
                      )}
                      {available && !isComingSoon
                        ? <CheckCircle2 className="h-4 w-4 text-primary" aria-label="disponible" />
                        : !available
                          ? <Lock className="h-4 w-4 text-muted-foreground/50" aria-label={`requiere plan ${PLAN_LIMITS[integ.requiredPlan].label}`} />
                          : null}
                    </div>
                  </div>
                  <div className="flex-1">
                    <p className="mb-1 text-sm font-semibold">{integ.name}</p>
                    <p className="text-xs leading-5 text-muted-foreground">{integ.description}</p>
                  </div>
                  <ul className="space-y-1">
                    {integ.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5 text-xs text-foreground/70">
                        <span className="mt-0.5 text-primary">·</span>{f}
                      </li>
                    ))}
                  </ul>
                  {!available && !isComingSoon ? (
                    <div className="mt-auto space-y-1.5">
                      <p className="text-xs text-muted-foreground">
                        Requiere plan{" "}
                        <strong>{PLAN_LIMITS[integ.requiredPlan].label}</strong>
                        {" "}·{" "}
                        {integ.requiredPlan === "pro"
                          ? `$${(FLOW_PLANS.pro.mensual!.amount).toLocaleString("es-CL")}/mes`
                          : `$${(FLOW_PLANS.business.mensual!.amount).toLocaleString("es-CL")}/mes`}
                      </p>
                      <Link href="/dashboard/cuenta">
                        <Button size="sm" className="w-full text-xs" variant="outline">
                          Suscribirme →
                        </Button>
                      </Link>
                    </div>
                  ) : isComingSoon ? (
                    <span className="mt-auto text-xs text-muted-foreground">Disponible pronto</span>
                  ) : (
                    <Link href={integ.href} target={integ.href.startsWith("http") ? "_blank" : undefined}
                      rel={integ.href.startsWith("http") ? "noopener noreferrer" : undefined}>
                      <Button size="sm" variant="outline" className="mt-auto w-full justify-between">
                        Gestionar <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      {/* ── Cupones ── */}
      {coupons && coupons.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Mis cupones</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {coupons.map((coupon) => (
              <CouponCard key={coupon.id} coupon={coupon} previewFrom="panel" showActions />
            ))}
          </div>
        </section>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><Ticket className="h-10 w-10" /></EmptyMedia>
            <EmptyTitle>Sin cupones todavía</EmptyTitle>
            <EmptyDescription>Crea tu primer cupón y empieza a promocionar</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/dashboard/crear">
              <Button className="gap-2"><Plus className="h-4 w-4" />Crear mi primer cupón</Button>
            </Link>
          </EmptyContent>
        </Empty>
      )}
    </div>
  )
}

// ── Componente de botón de suscripción (client component embebido) ─────────────
// Necesita ser client para hacer el fetch POST, pero lo declaramos aquí como
// componente de servidor que renderiza el botón: el formulario hace un POST
// directo al endpoint y redirige, sin necesidad de JS en el cliente.
function SubscribeButton({ planKey, label, price: _price }: { planKey: "pro" | "business"; label: string; price: number }) {
  return (
    <form action="/api/flow/subscribe" method="POST" className="inline">
      <input type="hidden" name="plan" value={planKey} />
      <input type="hidden" name="period" value="mensual" />
      {/* El endpoint espera JSON, no form-data: usamos el componente cliente */}
      <Link href="/dashboard/cuenta">
        <Button size="sm" variant={planKey === "pro" ? "outline" : "default"} type="button">
          {label}
        </Button>
      </Link>
    </form>
  )
}
