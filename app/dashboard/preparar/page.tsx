import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { CouponPrepWizard } from "@/components/coupon-prep-wizard"

export const metadata = { title: "Preparar cupón" }

/**
 * /dashboard/preparar — Asistente conversacional para preparar una oferta.
 *
 * Guía al comercio por 5 preguntas secuenciales (nombre, descuento, vigencia,
 * condiciones, resumen) y redirige a /dashboard/crear con los datos precargados.
 * No escribe en base de datos: es un puente entre la intención del comercio y
 * el formulario de creación completo.
 *
 * Accesible desde el dashboard principal como alternativa al formulario largo.
 */
export default async function PrepararPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/auth/login")

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Preparar una oferta</h1>
        <p className="text-muted-foreground">
          Responde algunas preguntas para definir tu promoción. Al finalizar se abrirá
          el formulario con los datos ya cargados, listo para personalizar y publicar.
        </p>
      </div>
      <CouponPrepWizard />
    </div>
  )
}
