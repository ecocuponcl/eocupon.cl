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
  title: "Ecocupon · Jumpseller, Instagram y asistentes IA",
  description: "Prueba los cupones públicos y conecta tu asistente con Ecocupon MCP. Tutorial en video y comandos listos para copiar.",
  path: "/integraciones",
})
const url = "https://www.ecocupon.cl/api/mcp"
const prompt = "Usa Ecocupon para buscar descuentos. Muéstrame el comercio, el porcentaje y el enlace de cada oferta. Si no hay resultados, avísame."
const terminals = [
  ["Codex CLI", "codex mcp add ecocupon --url ", "codex mcp list", "https://developers.openai.com/codex/mcp/"],
  ["Claude Code", "claude mcp add --transport http ecocupon ", "claude mcp list", "https://code.claude.com/docs/en/mcp"],
]

export default async function Integrations(){
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  return <EcoPage>
    {user ? <DashboardNav user={user}/> : <EcoHeader/>}
    <main className={"eco-container "+s.guide}>
      <Connect/>
      <section id="asistentes" className={s.intro}>
        <div>
          <p className={s.tag}>Ecocupon MCP · Guía de conexión</p>
          <h2>Encuentra descuentos desde tu asistente.</h2>
          <p>Prueba el catálogo público aquí mismo. Después, conecta tu asistente para pedirle ofertas y copiar el enlace que quieras compartir por WhatsApp.</p>
          <p><strong>La consulta es gratuita y no requiere una cuenta de Ecocupon.</strong></p>
          <a className="eco-btn eco-btn--primary" href="#probar">Probar sin instalar nada ↓</a>
        </div>
        <figure>
          <video controls muted playsInline preload="none" width="1080" height="900" aria-label="Video sin sonido. Los pasos se detallan debajo." poster="/tutorial/eco-mcp.jpg" src="/tutorial/eco-mcp.mp4"/>
          <figcaption>Guía visual · 48 segundos · Sin sonido · <a href="/tutorial/eco-mcp.mp4" download>Descargar video</a></figcaption>
        </figure>
      </section>
      <div className={s.body}>
        <section id="probar">
          <h2>Prueba la consulta en vivo</h2>
          <p>El botón consulta las promociones públicas. Abre un cupón para revisar su vigencia y condiciones antes de compartirlo.</p>
          <PublicCoupons/>
        </section>
        <section id="conectar">
          <h2>1. Copia la dirección del servidor</h2>
          <Copy value={url}/>
          <p>Al abrirla en el navegador volverás aquí. Para conectar tu asistente, pega la dirección que termina en <code>/api/mcp</code> en la configuración de tu herramienta.</p>
          <h2>2. Elige tu herramienta</h2>
          <p>Solo necesitas seguir una guía. En ChatGPT web la conexión MCP personalizada requiere un espacio Business, Enterprise o Edu con permisos para conectarla. El catálogo público también se puede consultar desde esta página sin cuenta.</p>
          <details open id="chatgpt"><summary>ChatGPT en la web</summary>
            <ol><li>En ChatGPT abre <strong>Plugins</strong>, pulsa + y elige <strong>Add custom MCP server</strong>.</li>
            <li>Escribe Ecocupon como nombre. En Connection, selecciona Server URL y pega la dirección.</li>
            <li>Elige <strong>No authentication</strong>. Revisa los permisos y el aviso antes de crear el plugin.</li>
            <li>Abre un chat nuevo y selecciona Ecocupon en las herramientas disponibles.</li></ol>
            <a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Guía oficial de ChatGPT ↗</a>
          </details>
          <details id="claude"><summary>Claude en la web y escritorio</summary>
            <ol><li>Abre <strong>Personalizar → Conectores</strong> y pulsa Añadir.</li>
            <li>Selecciona <strong>Personalizado → Web</strong>. Escribe Ecocupon, pega la dirección y continúa.</li>
            <li>Revisa la autenticación, selecciona <strong>No sign in</strong> y añade el conector. Actívalo en tu conversación.</li></ol>
            <a href="https://support.claude.com/en/articles/11176164">Guía oficial de Claude ↗</a>
          </details>
          {terminals.map(([name,cmd,list,docs])=><details key={name}><summary>{name}</summary>
            <p>Con {name} instalado, abre la terminal en tu proyecto y ejecuta esta línea completa.</p>
            <Copy value={cmd+url}/>
            <p>Comprueba que aparece <code>ecocupon</code> en la lista.</p>
            <Copy value={list}/>
            <p>Inicia una sesión nueva y prueba la pregunta del paso 3.</p>
            <a href={docs}>Documentación de {name} ↗</a>
          </details>)}
          <h2>3. Pide una recomendación</h2>
          <Copy value={prompt}/>
          <p>Compara los enlaces con el catálogo de arriba. Si el asistente no encuentra la herramienta, revisa que el conector esté activo y que la dirección termine en <code>/api/mcp</code>.</p>
        </section>
        <section id="skill">
          <p className={s.tag}>Opcional · Claude Skill</p>
          <h2>Prepara un mensaje para WhatsApp</h2>
          <p>La skill usa el conector de Claude para consultar el catálogo y redactar una recomendación con el descuento y el enlace. Tú decides si la envías.</p>
          <ol><li>Conecta Ecocupon siguiendo la guía de Claude.</li>
          <li>Descarga el ZIP. En Claude, abre Personalizar → Skills y elige la opción para subir una skill. Selecciona el ZIP sin descomprimir y actívala.</li>
          <li>Prueba la siguiente petición.</li></ol>
          <Copy value="Busca una oferta de Ecocupon y prepara un mensaje breve para compartirla por WhatsApp."/>
          <a className="eco-btn eco-btn--primary" href="/tutorial/ecocupon-ofertas.zip" download>Descargar skill de Claude</a>
        </section>
        <details><summary>Ficha técnica y límites</summary>
          <p>Streamable HTTP · JSON-RPC 2.0 · POST · Lectura pública sin token. La herramienta <code>list_public_coupons</code> recibe <code>{"{}"}</code> y devuelve hasta 12 ofertas. El resultado puede estar vacío.</p>
          <Copy value={`curl -X POST ${url} -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_public_coupons","arguments":{}}}'`}/>
          <p>El servidor público no crea cupones, genera anuncios ni accede a métricas privadas. Las 11 herramientas de la <a href="https://github.com/ecocuponcl/eocupon.cl/releases/tag/mcp-v1.0.0-beta.1">beta local</a> usan datos simulados en modo demo.</p>
        </details>
        <section>
          <h2>¿Tienes un comercio?</h2>
          <p>El MCP privado de EcoCupon.cl requiere autorización OAuth y opera con tu cuenta y los permisos de tu plan. Es un servidor distinto del catálogo público y no da acceso a otros comercios.</p>
          <Copy value="https://www.ecocupon.cl/api/mcp/coupons"/>
          <p>Para una CLI compatible, puedes registrar el servidor y completar el flujo de inicio de sesión OAuth en tu cliente.</p>
          <Copy value="codex mcp add ecocupon-comercio --url https://www.ecocupon.cl/api/mcp/coupons"/>
          <Copy value="codex mcp login ecocupon-comercio"/>
          <p>El complemento instalable de ChatGPT está en preparación: no está publicado en el directorio. No se debe confundir el acceso al panel web o un consentimiento incompleto con una conexión MCP autenticada.</p>
          <a href="https://help.openai.com/es-419/articles/12584461-connecting-custom-mcp-servers-in-chatgpt">Disponibilidad de conexiones personalizadas en ChatGPT ↗</a>
          <p>Entra al panel para crear y gestionar tus cupones. El acceso al catálogo público seguirá disponible sin iniciar sesión.</p>
          <div className={s.actions}><Link className="eco-btn eco-btn--primary" href="/auth/login">Iniciar sesión</Link><Link href="/auth/registro">Registrar mi comercio →</Link></div>
        </section>
      </div>
    </main>
    {!user && <EcoFooter/>}
  </EcoPage>
}
