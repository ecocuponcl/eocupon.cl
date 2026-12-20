import Link from "next/link"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty"
import { AlertCircle, Plus, Ticket, Eye, QrCode, Instagram, ArrowRight } from "lucide-react"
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

      <Card className="border-border bg-gradient-to-r from-rose-50 to-orange-50">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-rose-600 shadow-sm">
              <Instagram className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Conecta Instagram</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Autoriza tu cuenta profesional desde el centro de integraciones. El acceso se completa en el inicio de sesión oficial de Meta.
              </p>
            </div>
          </div>
          <Button asChild className="shrink-0 gap-2">
            <Link href="/integraciones#comercios">
              Abrir conexión de Instagram
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>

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
