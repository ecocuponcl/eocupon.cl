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
import { DashboardNav } from "@/components/dashboard-nav"
import s from "./guide.module.css"

export const metadata = pageMetadata({
  title: "Canales y asistentes · Ecocupon",
  description: "Conecta tus canales, prepara tus promociones y trabaja con tus asistentes.",
  path: "/integraciones",
})
const merchantUrl = "https://www.ecocupon.cl/api/mcp/coupons"
const publicUrl = "https://www.ecocupon.cl/api/mcp"
const merchantPrompt = "Consulta mi comercio y mi plan en Ecocupon. Ayúdame a preparar una promoción con los datos reales de mi producto. No inventes información ni publiques sin mi confirmación."
const publicPrompt = "Busca promociones públicas de Ecocupon y muestra sus condiciones y enlaces."

export default async function Integrations(){
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: profile } = user ? await supabase.from("profiles").select("plan_type, trial_ends_at, plan_ends_at").eq("id",user.id).single() : { data: null }
  const catalogEnabled = user ? limitsFor(effectivePlan(profile?.plan_type,profile?.trial_ends_at,profile?.plan_ends_at)).catalogAccess : false
  const start = user ? "/dashboard/crear" : "/auth/registro"
  return <EcoPage>
    <div className={user ? "min-h-screen lg:flex" : undefined}>
    {user ? <DashboardNav user={user} catalogEnabled={catalogEnabled} sidebar/> : <EcoHeader/>}
    <main className={"eco-container "+s.guide+(user ? " min-w-0 flex-1" : "")}>
      <div className={s.workspace}>
        <header className={s.hero}>
          <div><h1>Canales y asistentes</h1>
            <p>Conecta tu negocio, diseña una promoción y compártela con tus clientes.</p>
            <div className={s.actions}>
              <Link className="eco-btn eco-btn--primary" href={start}>{user ? "Crear promoción" : "Crear mi cuenta"}</Link>
              <a href="#asistentes">Usar mi asistente</a>
              {!user && <Link href="/auth/login">Ya tengo cuenta</Link>}
            </div>
          </div>
        </header>
        <nav className={s.quickNav} aria-label="Conexiones">
          <a href="#comercios">Mi comercio y redes</a>
          <a href="#asistentes">Asistentes IA</a>
        </nav>
        {!user && <section className={s.panel} aria-labelledby="choose-path">
          <h2 id="choose-path">¿Cómo vendes?</h2>
          <div className={s.tiles}>
            <article className={s.tile}><h3>Emprendedor</h3><p>Vende por redes, ferias o servicios. Crea tu promoción con una foto propia y valida el canje con Ecocupon.</p><Link href={user ? "/integraciones?onboarding=instagram#comercios" : "/auth/registro"}>Empezar con Instagram</Link><p><Link href={start}>Continuar sin redes</Link></p></article>
            <article className={s.tile}><h3>Ecommerce</h3><p>Conecta Jumpseller, selecciona un producto y prepara una campaña. El descuento en tu tienda requiere una regla válida de checkout.</p><Link href={user ? "/integraciones?onboarding=jumpseller#comercios" : "/auth/registro"}>Conectar mi tienda</Link></article>
          </div>
        </section>}
        <Connect/>
        <section id="asistentes" className={s.panel}>
          <h2>Trabaja con tu asistente favorito</h2>
          <p>Usa la misma cuenta de Ecocupon para consultar tus promociones y preparar nuevas ofertas.</p>
          {!user && <Link className="eco-btn eco-btn--primary" href="/auth/login">Iniciar sesión</Link>}
          <div className={s.tiles}>
            <article className={s.tile} id="chatgpt"><h3>ChatGPT</h3><p>Consulta tu comercio y crea promociones mediante una conexión personalizada.</p><details><summary>Configurar conexión</summary><ol><li>En Plugins, añade un servidor MCP personalizado.</li><li>Copia la dirección y selecciona OAuth.</li><li>Autoriza tu cuenta de Ecocupon.</li></ol><Copy value={merchantUrl}/><a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Guía de conexión ↗</a></details><small>Requiere acceso a conexiones personalizadas. Complemento aún no disponible públicamente.</small></article>
            <article className={s.tile} id="claude"><h3>Claude</h3><p>Conecta tu comercio para trabajar con tus productos y cupones.</p><details><summary>Configurar conexión</summary><ol><li>En Claude, abre Personalizar → Conectores.</li><li>Añade un conector personalizado con esta dirección.</li><li>Inicia sesión y autoriza Ecocupon.</li></ol><Copy value={merchantUrl}/><a href="https://support.claude.com/en/articles/11176164">Guía de conexión ↗</a></details></article>
            <article className={s.tile} id="gemini"><h3>Gemini</h3><p>Prepara textos o imágenes y añádelos a tu promoción.</p><div className={s.actions}><a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer">Abrir Gemini ↗</a><Link href={start}>Crear promoción</Link></div><small>Utiliza archivos propios. No hay sincronización directa verificada.</small></article>
          </div>
          <details className={s.advanced}><summary>Ejemplo de primera petición</summary><Copy value={merchantPrompt}/></details>
          <details id="conectar" className={s.advanced}><summary>Configuración avanzada (CLI y MCP)</summary>
            <p>Inicia sesión en Ecocupon y autoriza cada asistente por separado. Si falla el acceso, vuelve a autenticar el conector.</p>
            <h3>Servidor comercial</h3><Copy value={merchantUrl}/>
            <h3>Codex CLI</h3><Copy value={"codex mcp add ecocupon --url "+merchantUrl}/><Copy value="codex mcp login ecocupon"/><Copy value="codex mcp list"/>
            <h3>Claude Code</h3><Copy value={"claude mcp add --transport http ecocupon "+merchantUrl}/><p>Abre /mcp y selecciona Authenticate. Reinicia la sesión y consulta tu cuenta.</p>
            <h3>Kiro y otros clientes</h3><p>Utiliza Streamable HTTP y un cliente compatible con OAuth.</p>
          </details>
        </section>
        <details id="probar" className={s.advanced}><summary>Cuponera y acceso público para asistentes</summary><Link href="/cuponera">Ver ofertas públicas →</Link><PublicCoupons/><Copy value={publicUrl}/><Copy value={publicPrompt}/><small>Solo lectura de promociones públicas.</small></details>
      </div>
    </main>
    </div>
    {!user && <EcoFooter/>}
  </EcoPage>
}
