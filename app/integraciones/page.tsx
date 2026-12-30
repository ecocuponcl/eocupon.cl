import Connect from "./connect"
import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import { PublicCoupons } from "./public-coupons"
import { Copy } from "./copy"
import { createClient } from "@/lib/supabase/server"
import { effectivePlan, limitsFor } from "@/lib/plans"
import { ONBOARDING_KEY, readPreferences, defaultPreferences } from "@/lib/merchant-onboarding"
import { DashboardNav } from "@/components/dashboard-nav"
import { commercialPrompts } from "@/lib/commercial-guide"
import s from "./guide.module.css"

export const metadata = pageMetadata({
  title: "Canales y asistentes · Ecocupon",
  description: "Conecta tu tienda, Instagram y ChatGPT para preparar promociones.",
  path: "/integraciones",
})
const merchantUrl = "https://www.ecocupon.cl/api/mcp/coupons"
const publicUrl = "https://www.ecocupon.cl/api/mcp"
const publicPrompt = "Busca promociones públicas de Ecocupon y muestra sus condiciones y enlaces."

function ChatGPTGuide({ preferred }: { preferred: boolean }) {
  return <article className={s.assistantCard+" scroll-mt-24"} id="chatgpt">
    <div className={s.assistantHead}>
      <h3>ChatGPT</h3>{preferred && <span className={s.status}>Tu elección</span>}
    </div>
    <p>Consulta tu comercio, prepara ofertas y crea imágenes para tus promociones.</p>
    <p className={s.note}>El complemento sigue en revisión. Mientras tanto, puedes usar una conexión MCP personalizada si tu cuenta la admite. La publicación en Instagram y el descuento en tienda se gestionan por separado.</p>
    <details>
      <summary>Configurar conexión paso a paso</summary>
      <ol className={s.steps}>
        <li>En Plugins, añade una conexión MCP personalizada si tu cuenta lo permite.</li>
        <li>Copia la dirección de EcoCupon y selecciona OAuth.</li>
        <li>Autoriza tu cuenta y confirma que ChatGPT reconoce el comercio correcto.</li>
      </ol>
      <Copy value={merchantUrl}/>
      <a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Guía de conexión ↗</a>
    </details>
  </article>
}

export default async function Integrations(){
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: profile } = user ? await supabase.from("profiles").select("plan_type, trial_ends_at, plan_ends_at").eq("id",user.id).single() : { data: null }
  const plan = effectivePlan(profile?.plan_type,profile?.trial_ends_at,profile?.plan_ends_at)
  const catalogEnabled = Boolean(user && limitsFor(plan).catalogAccess)
  const prefs = user ? readPreferences(user.user_metadata?.[ONBOARDING_KEY]) ?? defaultPreferences(plan) : null
  const preferred = prefs?.assistant ?? "none"
  const start = user ? "/dashboard/crear" : "/auth/registro"
  const assistantPanel = <section id="asistentes" className={s.panel} aria-labelledby="assistant-title">
    <div className={s.sectionHead}>
      <div><h2 id="assistant-title">Trabaja con ChatGPT</h2>
        <p>Un asistente comercial para preparar ofertas, revisar resultados y crear imágenes.</p></div>
      {user && <Link href="/dashboard" className={s.textLink}>Cambiar preferencias ↗</Link>}
    </div>
    {!user && <Link className="eco-btn eco-btn--primary" href="/auth/login">Iniciar sesión</Link>}
    <ChatGPTGuide preferred={preferred === "chatgpt"}/>
    <details className={s.advanced}><summary>Qué puedes pedirle: ejemplos prácticos</summary>
      {commercialPrompts(catalogEnabled).map(({title,prompt}) => <div key={title}><h3>{title}</h3><Copy value={prompt}/></div>)}
    </details>
    {catalogEnabled && <details className={s.advanced}><summary>Recupera ventas con tu tienda</summary>
      <p>Prepara el texto y el cupón desde EcoCupon. Activa la recuperación de carritos y los recordatorios desde Jumpseller; todavía no se envían automáticamente desde ChatGPT.</p>
      <ul className={s.steps}>
        <li><a href="https://es.jumpseller.com/support/abandoned-orders/" target="_blank" rel="noopener noreferrer">Recuperar pedidos abandonados</a></li>
        <li><a href="https://es.jumpseller.com/support/automations/" target="_blank" rel="noopener noreferrer">Automatizaciones y recompra de clientes</a></li>
        <li><a href="https://es.jumpseller.com/support/promotions/" target="_blank" rel="noopener noreferrer">Configurar el mismo descuento en tu tienda</a></li>
      </ul>
    </details>}
    <details id="conectar" className={s.advanced}><summary>Otros asistentes y configuración avanzada (CLI y MCP)</summary>
      <p>Trabajar con ChatGPT es opcional. Puedes seguir utilizando cualquier cliente compatible con Streamable HTTP y OAuth. Autoriza cada conexión por separado.</p>
      <h3>Servidor comercial</h3><Copy value={merchantUrl}/>
      <h3>Codex CLI</h3><Copy value={"codex mcp add ecocupon --url "+merchantUrl}/><Copy value="codex mcp login ecocupon"/>
      <h3>Claude Code</h3><Copy value={"claude mcp add --transport http ecocupon "+merchantUrl}/><p>Abre /mcp y selecciona Authenticate.</p>
    </details>
  </section>
  return <EcoPage>
    <div className={user ? "min-h-dvh lg:flex lg:items-start" : undefined}>
      {user ? <DashboardNav user={user} catalogEnabled={catalogEnabled} loyaltyEnabled={limitsFor(plan).loyalty} sidebar/> : <EcoHeader/>}
      <main className={"eco-container "+s.guide+(user ? " "+s.authenticated+" min-w-0 flex-1" : "")}>
        <div className={s.workspace}>
          <header className={s.hero}>
            <div><h1>Canales e integraciones</h1><p>Conecta solo lo que necesitas para crear y compartir promociones.</p></div>
            <Link className="eco-btn eco-btn--primary" href={start}>{user ? "Crear promoción" : "Crear mi cuenta"}</Link>
          </header>
          <nav className={s.quickNav} aria-label="Secciones de integraciones">
            <a href="#comercios">Canales de venta</a>
            <a href="#asistentes">ChatGPT</a>
            <a href="#probar">Acceso público</a>
          </nav>
          {!user && <section className={s.panel} aria-labelledby="choose-path">
            <h2 id="choose-path">¿Cómo vendes?</h2>
            <div className={s.tiles}>
              <article className={s.tile}><h3>Emprendedor</h3><p>Crea promociones con una foto propia y registra canjes.</p><Link href={start}>Empezar</Link></article>
              <article className={s.tile}><h3>Ecommerce</h3><p>Conecta tu tienda y crea promociones a partir de su catálogo.</p><Link href={start}>Empezar</Link></article>
            </div>
          </section>}
          <Connect preferredChannel={prefs?.channel ?? null}/>
          {assistantPanel}
          <details id="probar" className={s.panel+" "+s.advanced}><summary>Cuponera y acceso público para asistentes</summary><Link href="/cuponera">Ver ofertas públicas →</Link><PublicCoupons/><Copy value={publicUrl}/><Copy value={publicPrompt}/><small>Solo lectura de promociones públicas.</small></details>
        </div>
      </main>
    </div>
    {!user && <EcoFooter/>}
  </EcoPage>
}
