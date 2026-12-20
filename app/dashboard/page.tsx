import Link from "next/link"
import Image from "next/image"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty"
import { AlertCircle, Plus, Ticket, Eye, QrCode, ArrowRight } from "lucide-react"
import { CouponCard } from "@/components/coupon-card"

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // El layout ya redirige, pero esta página se ejecuta igual y sin esto la
  // consulta viaja con user_id = undefined (error de sintaxis UUID en Postgres).
  if (!user) {
    redirect("/auth/login")
  }

  const { data: coupons, error: couponsError } = await supabase
    .from("coupons")
    .select("id, title, business_name, coupon_code, discount_percentage, generated_image_url, is_public, views, shares_count, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })

  if (couponsError) {
    console.error("Error al cargar cupones:", couponsError.message)
  }

  // Los canjes son el número que al comerciante le importa: cuántos clientes
  // mostraron el cupón en el mostrador. Se cuenta sobre `redemptions` (la RLS
  // sólo deja ver las de los cupones propios).
  const { count: redemptions } = await supabase
    .from("redemptions")
    .select("id", { count: "exact", head: true })
    .eq("redeemed_by", user.id)

  const stats = {
    total: coupons?.length || 0,
    views: coupons?.reduce((acc, c) => acc + (c.views || 0), 0) || 0,
    redemptions: redemptions || 0,
  }

  return (
    <div className="space-y-8">
      {couponsError && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          No pudimos cargar tus cupones. Recarga la página para intentarlo de nuevo.
        </div>
      )}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Mis Cupones</h1>
          <p className="text-muted-foreground">Gestiona y crea nuevos cupones de descuento</p>
        </div>
        <Link href="/dashboard/crear">
          <Button className="gap-2">
            <Plus className="h-4 w-4" />
            Crear nuevo cupón
          </Button>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-border">
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
              <Ticket className="h-6 w-6 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stats.total}</p>
              <p className="text-sm text-muted-foreground">Cupones creados</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50">
              <Eye className="h-6 w-6 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stats.views}</p>
              <p className="text-sm text-muted-foreground">Visualizaciones</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50">
              <QrCode className="h-6 w-6 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stats.redemptions}</p>
              <p className="text-sm text-muted-foreground">Canjes registrados</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="integrations-title" className="space-y-3">
        <div>
          <h2 id="integrations-title" className="text-lg font-semibold text-foreground">Conexiones comerciales</h2>
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">Empieza creando cupones y compartiéndolos desde Instagram, WhatsApp o QR. No necesitas una tienda online: conecta Jumpseller u Omnisend solo si ya los usas.</p>
        </div>
        <div className="grid items-stretch gap-4 lg:grid-cols-3">
          <Card className="h-full border-emerald-200 bg-emerald-50/40">
            <CardContent className="flex h-full flex-col gap-4 p-5">
              <div className="flex min-h-10 items-center">
                <Image src="/integrations/jumpseller.svg" alt="Jumpseller" width={142} height={34} className="h-8 w-auto max-w-full object-contain object-left" />
                <h3 className="sr-only">Jumpseller</h3>
              </div>
              <p className="text-sm leading-6 text-muted-foreground">Opcional. Si ya vendes en Jumpseller, importa tus productos para preparar promociones con la información que tienes.</p>
              <ul className="flex-1 list-disc space-y-2 pl-5 text-sm text-foreground/80">
                <li>Productos, precios, SKU y variantes</li>
                <li>Selección del producto al crear el cupón</li>
                <li>Jumpseller conserva stock y catálogo maestro</li>
              </ul>
              <Button asChild variant="outline" className="mt-auto w-full justify-between border-emerald-200 bg-white">
                <Link href="/integraciones#comercios">Administrar tienda<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              </Button>
            </CardContent>
          </Card>
          <Card className="h-full border-rose-200 bg-rose-50/40">
            <CardContent className="flex h-full flex-col gap-4 p-5">
              <div className="flex min-h-10 items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white ring-1 ring-rose-100">
                  <Image src="/integrations/instagram.svg" alt="" width={23} height={23} />
                </span>
                <h3 className="font-semibold text-foreground">Instagram</h3>
              </div>
              <p className="text-sm leading-6 text-muted-foreground">Comparte promociones de Ecocupon con tus seguidores y llévalos al cupón o a tu tienda. La conexión profesional habilita funciones sujetas a permisos de Meta.</p>
              <ul className="flex-1 list-disc space-y-2 pl-5 text-sm text-foreground/80">
                <li>Cuenta profesional vinculada</li>
                <li>Enlace de promoción y QR para compartir</li>
                <li>Publicación e insights sujetos a permisos de Meta</li>
              </ul>
              <Button asChild variant="outline" className="mt-auto w-full justify-between border-rose-200 bg-white">
                <Link href="/integraciones#comercios">Ver conexión Instagram<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              </Button>
            </CardContent>
          </Card>
          <Card className="h-full border-lime-200 bg-lime-50/40">
            <CardContent className="flex h-full flex-col gap-4 p-5">
              <div className="flex min-h-10 items-center">
                <Image src="/integrations/omnisend.svg" alt="Omnisend" width={124} height={36} className="h-9 w-auto max-w-full object-contain object-left" />
                <h3 className="sr-only">Omnisend</h3>
              </div>
              <p className="text-sm leading-6 text-muted-foreground">Opcional. Sincroniza a Omnisend los eventos y emails que el cliente autorizó compartir. Social Capture de Omnisend requiere un plan de pago compatible.</p>
              <ul className="flex-1 list-disc space-y-2 pl-5 text-sm text-foreground/80">
                <li>Eventos de activación y canje</li>
                <li>Envío solo con consentimiento de email</li>
                <li>Clave cifrada y usada desde el servidor</li>
              </ul>
              <Button asChild variant="outline" className="mt-auto w-full justify-between border-lime-200 bg-white">
                <Link href="/integraciones#comercios">Administrar Omnisend<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              </Button>
            </CardContent>
          </Card>
        </div>
        <div className="rounded-2xl border border-border bg-muted/40 p-4 sm:p-5">
          <p className="mb-3 text-sm font-semibold text-foreground">Un flujo, con cada sistema en su lugar</p>
          <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["01", "Entrada", "Instagram, QR o tienda opcional"],
              ["02", "Promoción", "Ecocupon"],
              ["03", "Difusión", "Instagram o QR"],
              ["04", "Resultado", "Visitas y canjes"],
            ].map(([number, title, detail]) => (
              <div key={number} className="rounded-xl border border-border/70 bg-background px-3 py-3">
                <span className="mr-2 text-xs font-bold text-primary">{number}</span>
                <span className="font-medium text-foreground">{title}</span>
                <p className="mt-1 pl-7 text-xs text-muted-foreground">{detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Coupons Grid */}
      {coupons && coupons.length > 0 ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {coupons.map((coupon) => (
            <CouponCard key={coupon.id} coupon={coupon} previewFrom="panel" showActions />
          ))}
        </div>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Ticket className="h-10 w-10" />
            </EmptyMedia>
            <EmptyTitle>Sin cupones todavía</EmptyTitle>
            <EmptyDescription>
              Crea tu primer cupón de descuento y comienza a promocionar tu negocio
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/dashboard/crear">
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                Crear mi primer cupón
              </Button>
            </Link>
          </EmptyContent>
        </Empty>
      )}
    </div>
  )
}
