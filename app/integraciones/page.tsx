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
import { ONBOARDING_KEY, readPreferences, defaultPreferences, type Assistant } from "@/lib/merchant-onboarding"
import { DashboardNav } from "@/components/dashboard-nav"
import s from "./guide.module.css"

export const metadata = pageMetadata({
  title: "Canales y asistentes · Ecocupon",
  description: "Conecta tus canales y trabaja con tu asistente.",
  path: "/integraciones",
})
const merchantUrl = "https://www.ecocupon.cl/api/mcp/coupons"
const publicUrl = "https://www.ecocupon.cl/api/mcp"
const merchantPrompt = "Consulta mi comercio y mi plan en Ecocupon. Ayúdame a preparar una promoción con los datos reales de mi producto. No inventes información ni publiques sin mi confirmación."
const publicPrompt = "Busca promociones públicas de Ecocupon y muestra sus condiciones y enlaces."
const assistants = ["chatgpt", "claude", "gemini"] as const
const names = { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini" }
type AssistantId = Exclude<Assistant, "none">

function AssistantGuide({ id, start, preferred = false }: { id: AssistantId; start: string; preferred?: boolean }) {
  return <article className={s.assistantCard} id={id}>
    <div className={s.assistantHead}>
      <h3>{names[id]}</h3>{preferred && <span className={s.status}>Tu elección</span>}
    </div>
    {id === "chatgpt" ? <>
      <p>Consulta tus cupones y crea promociones desde ChatGPT.</p>
      <p className={s.note}>El complemento está en revisión. Mientras tanto, puedes usar una conexión MCP personalizada si tu cuenta la admite.</p>
      <details open={preferred || undefined}>
        <summary>Configurar conexión</summary>
        <ol className={s.steps}>
          <li>En Plugins, añade un servidor MCP personalizado.</li>
          <li>Copia la dirección y selecciona OAuth.</li>
          <li>Autoriza tu cuenta de EcoCupon.cl.</li>
        </ol>
        <Copy value={merchantUrl}/>
        <a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Guía de conexión ↗</a>
      </details>
    </> : id === "claude" ? <>
      <p>Consulta tus productos y cupones con un conector personalizado.</p>
      <details open={preferred || undefined}>
        <summary>Configurar conexión</summary>
        <ol className={s.steps}>
          <li>Abre Personalizar → Conectores.</li>
          <li>Añade un conector personalizado con esta dirección.</li>
          <li>Inicia sesión y autoriza EcoCupon.cl.</li>
        </ol>
        <Copy value={merchantUrl}/>
        <a href="https://support.claude.com/en/articles/11176164">Guía de conexión ↗</a>
      </details>
    </> : <>
      <p>Prepara contenido externo y úsalo en tus promociones. Sin sincronización directa.</p>
      <div className={s.actions}><a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer">Abrir Gemini ↗</a><Link href={start}>Crear promoción</Link></div>
    </>}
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
  const alternatives = assistants.filter(id => id !== preferred)
  const assistantPanel = <section id="asistentes" className={s.panel} aria-labelledby="assistant-title">
    <div className={s.sectionHead}>
      <div><h2 id="assistant-title">{preferred === "none" ? "Asistente IA" : "Mi asistente"}</h2>
        <p>{preferred === "none" ? "Conectar un asistente es opcional." : "Accede a tu comercio desde el asistente que elegiste."}</p></div>
      {user && <Link href="/dashboard" className={s.textLink}>Cambiar preferencias ↗</Link>}
    </div>
    {!user && <Link className="eco-btn eco-btn--primary" href="/auth/login">Iniciar sesión</Link>}
    {preferred !== "none" && <AssistantGuide id={preferred} start={start} preferred/>}
    <details className={s.advanced}>
      <summary>{preferred === "none" ? "Ver asistentes disponibles" : "Ver otros asistentes"}</summary>
      <div className={s.assistantList}>{alternatives.map(id => <AssistantGuide key={id} id={id} start={start}/>)}</div>
    </details>
    <details className={s.advanced}><summary>Ejemplo de primera petición</summary><Copy value={merchantPrompt}/></details>
    <details id="conectar" className={s.advanced}><summary>Configuración avanzada (CLI y MCP)</summary>
      <p>Autoriza cada cliente por separado mediante OAuth. Si falla el acceso, vuelve a autenticar el conector.</p>
      <h3>Servidor comercial</h3><Copy value={merchantUrl}/>
      <h3>Codex CLI</h3><Copy value={"codex mcp add ecocupon --url "+merchantUrl}/><Copy value="codex mcp login ecocupon"/>
      <h3>Claude Code</h3><Copy value={"claude mcp add --transport http ecocupon "+merchantUrl}/><p>Abre /mcp y selecciona Authenticate.</p>
      <h3>Otros clientes</h3><p>Utiliza Streamable HTTP y un cliente compatible con OAuth.</p>
    </details>
  </section>
  return <EcoPage>
    <div className={user ? "min-h-dvh lg:flex lg:items-start" : undefined}>
      {user ? <DashboardNav user={user} catalogEnabled={catalogEnabled} sidebar/> : <EcoHeader/>}
      <main className={"eco-container "+s.guide+(user ? " "+s.authenticated+" min-w-0 flex-1" : "")}>
        <div className={s.workspace}>
          <header className={s.hero}>
            <div><h1>Canales e integraciones</h1><p>Conecta solo lo que necesitas para crear y compartir promociones.</p></div>
            <Link className="eco-btn eco-btn--primary" href={start}>{user ? "Crear promoción" : "Crear mi cuenta"}</Link>
          </header>
          <nav className={s.quickNav} aria-label="Secciones de integraciones">
            <a href="#comercios">Canales de venta</a>
            <a href="#asistentes">{preferred === "none" ? "Asistentes IA" : names[preferred]}</a>
            <a href="#probar">Acceso público</a>
          </nav>
          {!user && <section className={s.panel} aria-labelledby="choose-path">
            <h2 id="choose-path">¿Cómo vendes?</h2>
            <div className={s.tiles}>
              <article className={s.tile}><h3>Emprendedor</h3><p>Crea promociones con una foto propia y registra canjes.</p><Link href={start}>Empezar</Link></article>
              <article className={s.tile}><h3>Ecommerce</h3><p>Conecta tu tienda y crea promociones a partir de su catálogo.</p><Link href={start}>Empezar</Link></article>
            </div>
          </section>}
          {preferred !== "none" && assistantPanel}
          <Connect preferredChannel={prefs?.channel ?? null}/>
          {preferred === "none" && assistantPanel}
          <details id="probar" className={s.panel+" "+s.advanced}><summary>Cuponera y acceso público para asistentes</summary><Link href="/cuponera">Ver ofertas públicas →</Link><PublicCoupons/><Copy value={publicUrl}/><Copy value={publicPrompt}/><small>Solo lectura de promociones públicas.</small></details>
        </div>
      </main>
    </div>
    {!user && <EcoFooter/>}
  </EcoPage>
}
