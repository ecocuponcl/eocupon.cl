import Link from "next/link"
import { notFound } from "next/navigation"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { EcoPage } from "@/components/eco-page"
import { createClient } from "@/lib/supabase/server"
import { trialAuthLink, trialPath, trialUuid } from "@/lib/trial/navigation"
import { TrialPanel } from "./trial-panel"

export const metadata = {
  title: "30 días de EcoCupón Pro",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function TrialPage({ searchParams }: { searchParams: Promise<{ ref?: string | string[] }> }) {
  if (process.env.TRIAL_REFERRAL_ENABLED !== "true") notFound()
  const query = await searchParams
  const ref = typeof query.ref === "string" && trialUuid.test(query.ref) ? query.ref : null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const next = trialPath(ref)
  return <EcoPage>
    <EcoHeader/>
    <main className="eco-container max-w-3xl py-12 sm:py-16">
      <p className="mb-2 font-semibold">Piloto EcoCupón</p>
      <h1 className="mb-3 text-4xl font-bold">Gana 30 días de EcoCupón Pro</h1>
      <p>Verifica tu correo, comparte tu enlace por WhatsApp o redes y pide a una persona que confirme tu invitación con su cuenta verificada. Te mandamos el cupón a tu correo.</p>
      <p className="mt-2 text-sm">Sin tarjeta ni renovación automática. Una prueba por cuenta, para quienes no tienen un plan de pago activo.</p>
      {!user ? <div className="mt-6 flex flex-wrap gap-4">
        <Link className="eco-btn eco-btn--primary" href={trialAuthLink("/auth/registro", next)}>Crear mi cuenta</Link>
        <Link className="eco-btn" href={trialAuthLink("/auth/login", next)}>Ya tengo cuenta</Link>
      </div> : !user.email_confirmed_at ? <p className="mt-6">Confirma el correo de tu cuenta y vuelve a esta página.</p> :
        <TrialPanel invitedBy={ref}/>}
    </main>
    <EcoFooter/>
  </EcoPage>
}
