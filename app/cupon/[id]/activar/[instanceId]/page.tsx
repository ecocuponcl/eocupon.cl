// Página recuperable: el consumidor puede volver a ver su código de activación
// con solo guardar o compartir esta URL.
// El instanceId actúa como capacidad (igual que el UUID del cupón privado).
// No requiere sesión ni datos personales: quien tiene la URL, tiene el código.

import { notFound } from "next/navigation"
import Link from "next/link"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { CopyCodeButton } from "@/components/copy-code-button"
import { LoyaltyCard } from "@/components/loyalty-card"
import { AddToWalletButton } from "@/components/add-to-wallet-button"
import { SITE_URL } from "@/lib/site-url"
import { CheckCircle2, ArrowLeft, CalendarClock } from "lucide-react"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface PageProps {
  params: Promise<{ id: string; instanceId: string }>
}

export default async function InstanceRecuperablePage({ params }: PageProps) {
  const { id, instanceId } = await params

  if (!UUID_RE.test(id) || !UUID_RE.test(instanceId)) notFound()

  const admin = createAdminClient()
  const supabase = await createClient()
  const reader = admin ?? supabase

  // Leer instancia y verificar que pertenece al cupón de la URL
  const { data: instance } = await reader
    .from("coupon_instances")
    .select("id, consumer_name, consumer_phone, activated_at, expires_at, is_active, coupon_id, loyalty_reset_at")
    .eq("id", instanceId)
    .eq("coupon_id", id)
    .maybeSingle()

  if (!instance || !instance.is_active) notFound()

  // Leer datos del cupón para contexto
  const { data: coupon } = await reader
    .from("coupons")
    .select("title, business_name, coupon_code, discount_percentage, loyalty_goal, loyalty_prize")
    .eq("id", id)
    .maybeSingle()

  if (!coupon) notFound()

  // Sellos de la tarjeta actual: canjes confirmados desde el último reinicio.
  let stamps = 0
  if (coupon.loyalty_goal && admin) {
    let query = admin
      .from("redemptions")
      .select("id", { count: "exact", head: true })
      .eq("instance_id", instanceId)
    if (instance.loyalty_reset_at) {
      // Estrictamente después del reinicio: la tarjeta nueva no hereda sellos.
      query = query.gt("redeemed_at", instance.loyalty_reset_at)
    }
    const { count } = await query
    stamps = count ?? 0
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader
        action={
          <Link href={`/cupon/${id}`}>
            <Button variant="outline" size="sm">Ver cupón</Button>
          </Link>
        }
      />

      <main className="container mx-auto px-4 py-10 md:py-16">
        <Link
          href={`/cupon/${id}`}
          className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al cupón
        </Link>

        <div className="mx-auto max-w-md">
          <Card className="overflow-hidden border-border">
            <CardContent className="p-8 text-center">
              <div className="mb-6 flex justify-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
                  <CheckCircle2 className="h-10 w-10 text-primary" />
                </div>
              </div>

              <h1 className="mb-2 text-2xl font-bold text-foreground">
                {coupon.loyalty_goal ? "Tu tarjeta activa" : "Tu cupón activo"}
              </h1>
              <p className="mb-6 text-muted-foreground">
                Hola <span className="font-semibold text-foreground">{instance.consumer_name}</span>,
                tu cupón de <span className="font-semibold text-foreground">{coupon.business_name}</span> está activo.
              </p>

              {/* Beneficio */}
              <div className="mb-4 rounded-xl bg-secondary p-4">
                <p className="text-sm font-medium text-muted-foreground">Beneficio</p>
                <p className="mt-1 text-lg font-bold text-secondary-foreground">
                  {coupon.discount_percentage}% de descuento — {coupon.title}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-muted-foreground">
                  Código: {coupon.coupon_code}
                </p>
              </div>

              {coupon.loyalty_goal ? (
                <div className="mb-4 text-left">
                  <LoyaltyCard
                    businessName={coupon.business_name}
                    title={coupon.title}
                    prize={coupon.loyalty_prize}
                    goal={coupon.loyalty_goal}
                    stamps={stamps}
                    qrData={`${SITE_URL}/cupon/${id}/activar/${instanceId}`}
                  />
                  {/* Botón de Google Wallet — solo se muestra si las credenciales
                      están configuradas y el backend devuelve un JWT válido */}
                  <div className="mt-4 flex justify-center">
                    <AddToWalletButton instanceId={instanceId} />
                  </div>
                </div>
              ) : null}

              {/* Código de activación */}
              <div className="mb-4 rounded-xl bg-muted p-4">
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Tu código de activación
                </p>
                <p className="break-all font-mono text-sm font-bold text-foreground">
                  {instance.id}
                </p>
              </div>

              {/* Vigencia */}
              {instance.expires_at && (
                <div className="mb-6 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarClock className="h-4 w-4" />
                  Válido hasta{" "}
                  {new Date(instance.expires_at).toLocaleDateString("es-CL", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </div>
              )}

              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Muestra esta pantalla en el local para canjear tu beneficio.
                  Guarda esta URL para volver cuando quieras.
                </p>
                <CopyCodeButton code={instance.id} />
              </div>
            </CardContent>
          </Card>
        </div>
      </main>

      <SiteFooter />
    </div>
  )
}
