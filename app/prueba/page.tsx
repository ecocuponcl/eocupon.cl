import Link from "next/link"
import { notFound } from "next/navigation"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { EcoPage } from "@/components/eco-page"
import { createClient } from "@/lib/supabase/server"
import { trialAuthLink, trialPath, trialUuid } from "@/lib/trial/navigation"
import { trialAllowsEmail, trialCampaignLimit, trialPilotRestricted } from "@/lib/trial/config"
import { isTrialPlan } from "@/lib/trial/plans"
import { TrialPanel } from "./trial-panel"

export const metadata = {
  title: "Prueba Ecocupon.cl Pro o Business por 30 días",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function TrialPage({ searchParams }: { searchParams: Promise<{ ref?: string | string[]; plan?: string | string[] }> }) {
  if (!trialCampaignLimit()) notFound()
  const query = await searchParams
  const ref = typeof query.ref === "string" && trialUuid.test(query.ref) ? query.ref : null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const plan = isTrialPlan(query.plan) ? query.plan : "pro"
  const next = trialPath(ref, plan)
  if (trialPilotRestricted()) {
    if (user && !trialAllowsEmail(user.email)) notFound()
    if (!user) return <EcoPage>
      <EcoHeader accountMode="hidden" />
      <main className="eco-container max-w-3xl py-12">
        <h1 className="mb-3 text-3xl font-bold">Prueba privada de Ecocupon.cl</h1>
        <Link href={trialAuthLink("/auth/login", next)} className="eco-btn eco-btn--primary">Iniciar sesión</Link>
      </main>
      <EcoFooter hideLogin />
    </EcoPage>
  }
  return <EcoPage>
    <EcoHeader accountMode={user ? "member" : "hidden"} />
    <main className="eco-container eco-pricing-offer max-w-3xl py-12 sm:py-16">
      <p className="mb-2 font-semibold">Piloto Ecocupon.cl</p>
      <h1 className="mb-3 text-4xl font-bold">Prueba Ecocupon.cl por 30 días</h1>
      <p>Elige Pro o Business y verifica el correo de tu cuenta. Te enviamos un cupón para activar el plan que elijas. Compartir es opcional.</p>
      <p className="mt-2 text-sm">Sin tarjeta ni renovación automática. Una prueba por cuenta, con cupos limitados, para quienes no tienen un plan de pago activo.</p>
      {!user ? <div className="mt-6 flex flex-wrap gap-4">
        <Link className="eco-btn eco-trial-cta" href={trialAuthLink("/auth/registro", next)}>Crear mi cuenta</Link>
        <Link className="eco-btn" href={trialAuthLink("/auth/login", next)}>Ya tengo cuenta</Link>
      </div> : !user.email_confirmed_at ? <p className="mt-6">Confirma el correo de tu cuenta y vuelve a esta página.</p> :
        <TrialPanel invitedBy={ref} initialPlan={plan}/>}
    </main>
    <EcoFooter hideLogin />
  </EcoPage>
}
