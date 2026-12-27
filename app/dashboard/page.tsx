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
              {trialLeft > 0 ? ` · Prueba activa: ${trialLeft} ${trialLeft === 1 ? "día" : "días"}` : hasSubscription ? " · Suscripción activa" : plan === "free" ? "" : " · Acceso habilitado"}
              {trialLeft === 0 && planActive && paidUntil &&
                ` hasta ${paidUntil.toLocaleDateString("es-CL", { day: "2-digit", month: "long" })}`}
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

      <MerchantStart plan={plan} trialLeft={trialLeft} firstPromotion={stats.total === 0} />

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
            href={limits.jumpseller ? "/integraciones?onboarding=jumpseller#comercios" : "/dashboard/cuenta"}
            icon={<Store className="h-5 w-5" />}
            title="Desde catálogo"
            description="Importa un producto de Jumpseller"
            locked={!limits.jumpseller}
            lockLabel="Plan Ecommerce"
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


function MerchantStart({ plan, trialLeft, firstPromotion }: { plan: PlanType; trialLeft: number; firstPromotion: boolean }) {
  const hasStore = plan === "business" || plan === "agencia"
  return (
    <section aria-labelledby="merchant-start-title" className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="merchant-start-title" className="text-xl font-semibold">{firstPromotion ? "Crea tu primera promoción" : "Siguiente paso para vender más"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {trialLeft > 0 ? "Tu prueba de Emprendedor no requiere tarjeta ni se renueva automáticamente." :
              hasStore ? "Usa un producto real de tu tienda o crea una oferta con tus propios datos." :
              plan === "free" ? "Explora el recorrido y elige un plan cuando quieras ampliar tus funciones." :
              "Crea la oferta, prepara tu imagen y compártela con tu enlace o QR."}
          </p>
        </div>
        <Link href="/dashboard/cuenta" className="text-sm font-semibold text-primary underline">Ver condiciones de mi plan</Link>
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-emerald-100 bg-background p-4">
          <p className="font-semibold">{hasStore ? "¿Ya tienes una tienda online?" : "¿Tienes una cuenta de Instagram?"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{hasStore ? "Conecta Jumpseller para recuperar fotos, descripción, precio y disponibilidad. Si vendes por otro canal, puedes crear una promoción manual." : "Puedes promocionar sin tienda online. La conexión profesional es opcional; también puedes compartir tu publicidad manualmente."}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {hasStore ? <>
              <Button asChild size="sm"><Link href="/integraciones?onboarding=jumpseller#comercios">Ya tengo Jumpseller</Link></Button>
              <Button asChild size="sm" variant="outline"><a href="https://jumpseller.com?ref=eded027841" target="_blank" rel="sponsored noopener noreferrer">Crear tienda</a></Button>
              <Link href="/dashboard/crear" className="self-center text-sm font-medium text-primary underline">Vendo en otro canal</Link>
              <p className="basis-full text-xs text-muted-foreground">EcoCupon puede recibir una comisión por el enlace de creación de tienda.</p>
            </> : <>
              <Button asChild size="sm"><Link href={plan === "free" ? "/dashboard/cuenta" : "/integraciones?onboarding=instagram#comercios"}>Ya tengo Instagram</Link></Button>
              <Button asChild size="sm" variant="outline"><a href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer">Crear mi Instagram</a></Button>
              <Link href="/dashboard/crear" className="self-center text-sm font-medium text-primary underline">Continuar sin Instagram</Link>
            </>}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-background p-4">
          <p className="font-semibold">Crea, comparte y mide</p>
          <ol className="mt-2 space-y-2 text-sm text-muted-foreground">
            <li>1. Toma una foto y define una oferta para que tus clientes vuelvan.</li>
            <li>2. Desde el cupón, sube una imagen propia o de Canva, o pide ayuda a tu asistente externo.</li>
            <li>3. Descarga la publicidad, comparte el enlace y registra canjes con QR.</li>
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild size="sm"><Link href="/dashboard/crear">Crear promoción</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/dashboard/mis-cupones">Mis promociones</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/integraciones#canva">Diseñar con Canva</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/dashboard/preparar">Preparar con asistente</Link></Button>
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground"><strong>Video publicitario · Beta interna.</strong> Todavía no disponible; anunciaremos su lanzamiento si supera las pruebas.</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <Link href={hasStore ? "/integraciones?onboarding=jumpseller#comercios" : "/integraciones?onboarding=instagram#comercios"} className="font-medium text-primary underline">Gestionar conexiones</Link>
        <Link href="/integraciones#asistentes" className="font-medium text-primary underline">ChatGPT, Claude o Gemini</Link>
        <a href="https://wa.me/56979540471" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">Necesito ayuda</a>
      </div>
    </section>
  )
}
