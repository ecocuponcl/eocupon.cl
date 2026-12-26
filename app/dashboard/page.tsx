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
import {
  AlertCircle, Plus, Ticket, Eye, QrCode, ArrowRight, Lock,
  CheckCircle2, Sparkles, Store, Image as ImageIcon, Share2,
  BarChart3, Settings,
} from "lucide-react"
import { CouponCard } from "@/components/coupon-card"

// ────────────────────────────────────────────────────────────────────────────
// Integraciones disponibles por plan
// ────────────────────────────────────────────────────────────────────────────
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
    features: ["Cuenta profesional vinculada", "Publicación con imagen del cupón", "Seguimiento de publicaciones"],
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
    description: "Importa tu catálogo para crear cupones asociados a productos reales.",
    features: ["Productos, precios y variantes", "Autocompletado al crear cupón", "Publicación social incluida"],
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

// ────────────────────────────────────────────────────────────────────────────
// Página principal del dashboard
// ────────────────────────────────────────────────────────────────────────────
export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect("/auth/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at, billing_period, rut, business_name")
    .eq("id", user.id)
    .single()

  const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
  const limits = limitsFor(plan)
  const trialLeft = trialDaysLeft(profile?.trial_ends_at)
  const paidUntil = profile?.plan_ends_at ? new Date(profile.plan_ends_at) : null
  const planActive = plan !== "free" && paidUntil !== null && paidUntil > new Date()

  const businessName =
    profile?.business_name ||
    (user.user_metadata?.business_name as string | undefined) ||
    "Mi negocio"

  const { data: coupons, error: couponsError } = await supabase
    .from("coupons")
    .select(
      "id, title, business_name, coupon_code, discount_percentage, generated_image_url, is_public, views, shares_count, created_at",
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

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-8">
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
              {trialLeft > 0 && ` · ${trialLeft} días de prueba`}
              {planActive && paidUntil &&
                ` · vigente hasta ${paidUntil.toLocaleDateString("es-CL", { day: "2-digit", month: "long" })}`}
            </p>
            <h1 className="mt-1 text-2xl font-bold leading-tight">
              {businessName}
            </h1>
          </div>
          {/* CTA principal: crear cupón */}
          <Link href="/dashboard/crear">
            <Button
              className="gap-2 bg-[#bef264] text-[#142d24] hover:bg-[#d4f78a] font-semibold"
            >
              <Plus className="h-4 w-4" />
              Crear promoción
            </Button>
          </Link>
        </div>

        {/* Estado del plan */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4">
          <span className="text-xs text-white/60">
            {plan === "free"
              ? `${limits.couponsPerMonth} cupones al mes · sin logo · sin asistentes externos`
              : plan === "pro"
                ? `${limits.couponsPerMonth} cupones al mes · logo · Instagram · Publora · asistentes externos`
                : "Cupones ilimitados · Jumpseller · Instagram · asistentes externos · todo incluido"}
          </span>
          {plan !== "agencia" && (
            <Link
              href="/dashboard/cuenta"
              className="ml-auto text-xs font-semibold text-lime-300 hover:underline"
            >
              {planActive ? "Gestionar plan →" : plan === "free" ? "Suscribirme →" : "Activar plan →"}
            </Link>
          )}
        </div>
      </div>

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
          <QuickAction
            href={limits.jumpseller ? "/dashboard/crear?origen=catalogo" : "/dashboard/cuenta"}
            icon={<Store className="h-5 w-5" />}
            title="Desde catálogo"
            description="Importa un producto de Jumpseller"
            locked={!limits.jumpseller}
            lockLabel="Plan Jumpseller"
            accent
          />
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

      {/* ── Canales conectados ───────────────────────────────────────── */}
      <section aria-labelledby="integrations-title" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="integrations-title" className="text-lg font-semibold">
              Canales conectados
            </h2>
            <p className="text-sm text-muted-foreground">
              Las marcadas con{" "}
              <Lock className="inline h-3.5 w-3.5 text-muted-foreground/60" aria-hidden />
              {" "}requieren un plan superior.
            </p>
          </div>
          <Link
            href="/integraciones"
            className="text-sm font-medium text-primary hover:underline"
          >
            Gestionar →
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {INTEGRATIONS.map((integ) => {
            const available = planCovers(plan, integ.requiredPlan)
            const isComingSoon = integ.badge === "Próximamente"
            return (
              <Card
                key={integ.id}
                className={`border transition-colors ${
                  available
                    ? "border-border hover:border-primary/40"
                    : "border-dashed border-muted-foreground/30 opacity-70"
                }`}
              >
                <CardContent className="flex h-full flex-col gap-3 p-4">
                  <div className="flex min-h-8 items-center justify-between gap-2">
                    {integ.logo}
                    <div className="flex items-center gap-1.5">
                      {integ.badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            integ.badge === "Próximamente"
                              ? "bg-muted text-muted-foreground"
                              : integ.badge === "Add-on"
                                ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                                : "bg-primary/10 text-primary"
                          }`}
                        >
                          {integ.badge}
                        </span>
                      )}
                      {available && !isComingSoon ? (
                        <CheckCircle2
                          className="h-4 w-4 text-primary"
                          aria-label="disponible"
                        />
                      ) : !available ? (
                        <Lock
                          className="h-4 w-4 text-muted-foreground/50"
                          aria-label={`requiere plan ${PLAN_LIMITS[integ.requiredPlan].label}`}
                        />
                      ) : null}
                    </div>
                  </div>
                  <div className="flex-1">
                    <p className="mb-1 text-sm font-semibold">{integ.name}</p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {integ.description}
                    </p>
                  </div>
                  {!available && !isComingSoon ? (
                    <div className="mt-auto space-y-1.5">
                      <p className="text-xs text-muted-foreground">
                        Requiere plan{" "}
                        <strong>{PLAN_LIMITS[integ.requiredPlan].label}</strong>
                        {" · "}
                        {integ.requiredPlan === "pro"
                          ? `$${FLOW_PLANS.pro.mensual!.amount.toLocaleString("es-CL")}/mes`
                          : `$${FLOW_PLANS.business.mensual!.amount.toLocaleString("es-CL")}/mes`}
                      </p>
                      <Link href="/dashboard/cuenta">
                        <Button size="sm" className="w-full text-xs" variant="outline">
                          Suscribirme →
                        </Button>
                      </Link>
                    </div>
                  ) : isComingSoon ? (
                    <span className="mt-auto text-xs text-muted-foreground">
                      Disponible pronto
                    </span>
                  ) : (
                    <Link
                      href={integ.href}
                      target={integ.href.startsWith("http") ? "_blank" : undefined}
                      rel={
                        integ.href.startsWith("http") ? "noopener noreferrer" : undefined
                      }
                    >
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-auto w-full justify-between"
                      >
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
                El plan gratuito limita a {limits.couponsPerMonth} cupones al mes y no incluye logo,
                Instagram ni asistentes externos.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {profile?.rut ? (
                <>
                  <Link href="/dashboard/cuenta">
                    <Button size="sm" variant="default">
                      Activar plan Instagram · ${FLOW_PLANS.pro.mensual!.amount.toLocaleString("es-CL")}/mes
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

// ────────────────────────────────────────────────────────────────────────────
// Botón de suscripción (server component que redirige a la cuenta)
// El pago real sucede en /dashboard/cuenta mediante FlowSubscribe (client).
// ────────────────────────────────────────────────────────────────────────────
function SubscribeButton({
  planKey,
  label,
  price: _price,
}: {
  planKey: "pro" | "business"
  label: string
  price: number
}) {
  return (
    <Link href="/dashboard/cuenta">
      <Button size="sm" variant={planKey === "pro" ? "outline" : "default"}>
        {label}
      </Button>
    </Link>
  )
}
