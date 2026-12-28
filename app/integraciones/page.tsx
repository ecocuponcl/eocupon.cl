import Connect from "./connect"
import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import { PublicCoupons } from "./public-coupons"
import { Copy } from "./copy"
import { createClient } from "@/lib/supabase/server"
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
  const start = user ? "/dashboard/crear" : "/auth/registro"
  return <EcoPage>
    {user ? <DashboardNav user={user}/> : <EcoHeader/>}
    <main className={"eco-container "+s.guide}>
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
          <a href="#canva">Diseño</a>
          <a href="#asistentes">Asistentes IA</a>
        </nav>
        <section className={s.panel} aria-labelledby="choose-path">
          <h2 id="choose-path">¿Cómo vendes?</h2>
          <div className={s.tiles}>
            <article className={s.tile}><h3>Emprendedor</h3><p>Vende por redes, ferias o servicios. Crea tu promoción con una foto propia y valida el canje con Ecocupon.</p><Link href={user ? "/integraciones?onboarding=instagram#comercios" : "/auth/registro"}>Empezar con Instagram</Link><p><Link href={start}>Continuar sin redes</Link></p></article>
            <article className={s.tile}><h3>Ecommerce</h3><p>Conecta Jumpseller, selecciona un producto y prepara una campaña. El descuento en tu tienda requiere una regla válida de checkout.</p><Link href={user ? "/integraciones?onboarding=jumpseller#comercios" : "/auth/registro"}>Conectar mi tienda</Link></article>
            <article className={s.tile}><h3>Otros canales</h3><p>Si vendes en otros marketplaces, usa el catálogo que ya sincronizas con Jumpseller o ingresa los datos reales de tu producto.</p><Link href={start}>Crear con mis datos</Link></article>
          </div>
        </section>
        <Connect/>
        <section id="canva" className={s.panel}>
          <div className={s.panelTitle}><div><h2>Diseña con Canva</h2><p>Emprendedor y Ecommerce · Trabaja con tu propia cuenta.</p></div></div>
          <div className={s.tile}>
            <h3>Crea una imagen para tu promoción</h3>
            <p>Usa Canva desde tu asistente o en su editor. Después, importa el diseño a tu promoción para añadir el QR real de Ecocupon.</p>
            <div className={s.actions}><a className="eco-btn eco-btn--primary" href="https://www.canva.com/es_es/help/connect-chatgpt-to-canva/" target="_blank" rel="noopener noreferrer">Cómo conectar Canva en ChatGPT ↗</a><a href="https://www.canva.com/" target="_blank" rel="noopener noreferrer">Abrir Canva ↗</a><a href="https://www.canva.com/es_419/help/mcp-agent-setup/" target="_blank" rel="noopener noreferrer">Canva con otros asistentes ↗</a><Link href={user ? "/dashboard/mis-cupones" : "/auth/login"}>Importar diseño</Link></div>
            <small>1. Inicia sesión en Canva. 2. Autoriza Canva desde tu asistente. 3. Descarga tu diseño e impórtalo en Ecocupon. No necesitas conectar una cuenta de Canva directamente a Ecocupon.</small>
          </div>
        </section>
        <section id="asistentes" className={s.panel}>
          <h2>Trabaja con tu asistente favorito</h2>
          <p>Usa la misma cuenta de Ecocupon para consultar tus promociones y preparar nuevas ofertas.</p>
          {!user && <Link className="eco-btn eco-btn--primary" href="/auth/login">Iniciar sesión</Link>}
          <div className={s.tiles}>
            <article className={s.tile} id="chatgpt"><h3>ChatGPT</h3><p>Consulta tu comercio y crea promociones mediante una conexión personalizada.</p><details><summary>Configurar conexión</summary><ol><li>En Plugins, añade un servidor MCP personalizado.</li><li>Copia la dirección y selecciona OAuth.</li><li>Autoriza tu cuenta de Ecocupon.</li></ol><Copy value={merchantUrl}/><a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Guía de conexión ↗</a></details><small>Requiere acceso a conexiones personalizadas. Complemento aún no disponible públicamente.</small></article>
            <article className={s.tile} id="claude"><h3>Claude</h3><p>Conecta tu comercio para trabajar con tus productos y cupones.</p><details><summary>Configurar conexión</summary><ol><li>En Claude, abre Personalizar → Conectores.</li><li>Añade un conector personalizado con esta dirección.</li><li>Inicia sesión y autoriza Ecocupon.</li></ol><Copy value={merchantUrl}/><a href="https://support.claude.com/en/articles/11176164">Guía de conexión ↗</a></details></article>
            <article className={s.tile} id="gemini"><h3>Gemini</h3><p>Prepara textos o imágenes y añádelos a tu promoción.</p><div className={s.actions}><a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer">Abrir Gemini ↗</a><Link href={start}>Crear promoción</Link></div><small>Utiliza archivos propios. No hay sincronización directa verificada.</small></article>
          </div>
          <div className={s.prompt}><h3>Prueba tu primera petición</h3><Copy value={merchantPrompt}/></div>
          <details id="conectar" className={s.advanced}><summary>Configuración avanzada (CLI y MCP)</summary>
            <p>Inicia sesión en Ecocupon y autoriza cada asistente por separado. Si falla el acceso, vuelve a autenticar el conector.</p>
            <h3>Servidor comercial</h3><Copy value={merchantUrl}/>
            <h3>Codex CLI</h3><Copy value={"codex mcp add ecocupon --url "+merchantUrl}/><Copy value="codex mcp login ecocupon"/><Copy value="codex mcp list"/>
            <h3>Claude Code</h3><Copy value={"claude mcp add --transport http ecocupon "+merchantUrl}/><p>Abre /mcp y selecciona Authenticate. Reinicia la sesión y consulta tu cuenta.</p>
            <h3>Kiro y otros clientes</h3><p>Utiliza Streamable HTTP y un cliente compatible con OAuth.</p>
          </details>
        </section>
        <section id="agencia" className={s.panel}><h2>¿Gestionas varios comercios?</h2><p>Consulta las opciones de Agencia. La gestión multicomercio todavía está en preparación.</p><Link href="/precios#agencia">Consultar Agencia →</Link></section>
        <section id="probar" className={s.panel}><h2>Explora la cuponera</h2><Link href="/cuponera">Ver ofertas públicas →</Link><details className={s.advanced}><summary>Acceso público para asistentes</summary><PublicCoupons/><Copy value={publicUrl}/><Copy value={publicPrompt}/><small>Solo lectura de promociones públicas.</small></details></section>
      </div>
    </main>
    {!user && <EcoFooter/>}
  </EcoPage>
}
