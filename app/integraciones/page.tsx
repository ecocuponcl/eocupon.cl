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
  title: "EcoCupon.cl · Conecta tu comercio y tus asistentes",
  description: "Crea promociones con tu catálogo o tus propias fotos. Guía para comenzar en la web, ChatGPT, Claude y herramientas MCP.",
  path: "/integraciones",
})
const merchantUrl = "https://www.ecocupon.cl/api/mcp/coupons"
const publicUrl = "https://www.ecocupon.cl/api/mcp"
const merchantPrompt = "Identifica mi comercio y consulta mis cupones. Si tengo una tienda conectada, muestra mi catálogo real. Ayúdame a preparar una promoción; confirma sus datos y condiciones conmigo antes de crearla. No publiques nada."
const publicPrompt = "Busca promociones públicas de EcoCupon y muestra sus condiciones y enlaces."

export default async function Integrations(){
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const start = user ? "/dashboard/crear" : "/auth/registro"

  return <EcoPage>
    {user ? <DashboardNav user={user}/> : <EcoHeader/>}
    <main className={"eco-container "+s.guide}>
      <div className={s.body}>
        <section>
          <h1>Tu próxima promoción empieza aquí.</h1>
          <p>Transforma un producto, servicio u oferta de tu comercio en una publicidad con QR y enlace. Compártela donde están tus clientes y consulta las visitas y canjes registrados.</p>
          <div className={s.actions}>
            <Link className="eco-btn eco-btn--primary" href={start}>{user ? "Crear promoción" : "Registrar mi comercio"}</Link>
            <a href="#asistentes">Conectar mi asistente →</a>
          </div>
          <h2>¿Qué quieres promocionar?</h2>
          <details open><summary>Vendo por Instagram o todavía no tengo tienda</summary>
            <p>Empieza con Emprendedor. Conecta una cuenta profesional si ya tienes una, o crea una en Instagram. También puedes empezar sin redes: crea tu promoción, añade una imagen propia, de Canva o de tu asistente y comparte el enlace y QR por el canal que prefieras.</p>
            <Link href={user ? "/integraciones?onboarding=instagram#comercios" : "/auth/registro"}>Empezar con Instagram →</Link>
          </details>
          <details><summary>Tengo una tienda Jumpseller</summary>
            <p>Conecta la tienda autorizada, sincroniza y selecciona un producto con su foto, descripción, precio y disponibilidad. Revisa los datos, define el beneficio y crea la publicidad desde el cupón, o importa un diseño de Canva con la foto de tu producto. El QR abre EcoCupon; desde allí el cliente puede continuar a tu tienda. Los descuentos no se aplican automáticamente en el checkout.</p>
            <Link href="/integraciones?onboarding=jumpseller#comercios">Conectar o sincronizar tienda →</Link>
          </details>
          <details><summary>Vendo por Mercado Libre, Falabella, Google u otro canal</summary>
            <p>Si tus productos ya están sincronizados con Jumpseller, usa ese catálogo cuando estén disponibles allí. Si no, crea una promoción con tu propia foto, nombre, descripción, precio y enlace comercial. No se requiere una tienda Jumpseller ni se promete una sincronización directa con estos canales.</p>
            <Link href={start}>Crear con datos propios →</Link>
          </details>
          <details><summary>Tengo un servicio, negocio local o promoción sin producto</summary>
            <p>Sube una foto propia o crea una oferta general con tu identidad comercial. Define condiciones y vigencia. Comparte la imagen y el enlace: el cliente abre el cupón en EcoCupon y el comercio valida el canje. No necesitas ecommerce.</p>
            <Link href={start}>Crear mi primera promoción →</Link>
          </details>
          <details><summary>Gestiono campañas para distintos comercios</summary>
            <p>El Plan Agencia está en preparación, con objetivo de hasta 10 comercios aislados para profesionales y equipos de marketing. El objetivo es coordinar promociones de clientes, investigación y análisis con herramientas autorizadas, sin compartir credenciales entre comercios.</p>
            <a href="#agencia">Conocer el onboarding de Agencia →</a>
          </details>
          <p>La composición publicitaria utiliza los datos reales de tu cupón. Revisa y descarga la pieza desde «Crear publicidad» en el panel; comparte la imagen junto con el enlace. La generación está sujeta al plan, disponibilidad y saldo.</p>
        </section>
      </div>
      <Connect/>
      <div className={s.body}>
        <section id="canva">
          <h2>Diseña con Canva</h2>
          <p>Disponible como flujo externo en Emprendedor (Instagram) y Ecommerce (Jumpseller). Usa tu propia cuenta de Canva; no necesitas una suscripción Pro para empezar con sus funciones compatibles. Canva y sus planes son independientes de EcoCupon.</p>
          <ol><li>Crea una promoción en EcoCupon, desde tu producto o desde el catálogo autorizado.</li><li>Prepara la imagen en Canva sin inventar precios, logos ni QR. Descarga PNG o JPG.</li><li>En Mis promociones, abre Crear pieza gráfica → Importar imagen externa. Selecciona tu archivo y compón la publicidad con el QR real del cupón. Revisa el resultado y compártelo con su enlace.</li></ol>
          <p>En un asistente compatible puedes conectar Canva por separado y usar sus herramientas después de consultar tus datos autorizados de EcoCupon. No es una conexión automática entre los dos servicios; el complemento de EcoCupon para ChatGPT continúa en revisión de alcance y certificación.</p>
          <div className={s.actions}><a className="eco-btn eco-btn--primary" href="https://www.canva.com/" target="_blank" rel="noopener noreferrer">Abrir Canva</a><a href="https://www.canva.com/help/connect-chatgpt-to-canva/" target="_blank" rel="noopener noreferrer">Guía oficial: Canva en ChatGPT ↗</a><Link href={user ? "/dashboard/mis-cupones" : "/auth/registro"}>Volver a mis promociones →</Link></div>
        </section>
        <section id="asistentes">
          <h2>Gestiona tu comercio desde un asistente</h2>
          <p>Tu cuenta y tus promociones son las mismas en la web y en los clientes MCP autorizados. El acceso comercial requiere iniciar sesión y autorizar permisos. No compartas contraseñas ni tokens en un chat.</p>
          <p><strong>Estado RC1:</strong> las siguientes instrucciones son para conexión personalizada y validación; no constituyen aprobación ni disponibilidad en el directorio de ChatGPT. Las acciones dependen de las herramientas que descubra tu cliente y de tu plan.</p>
          <section id="conectar">
            <h3>Servidor comercial (OAuth)</h3>
            <Copy value={merchantUrl}/>
            <p><strong>Antes de gestionar promociones:</strong> inicia sesión con la cuenta de tu comercio, conecta el servidor comercial en el asistente y acepta el consentimiento OAuth. Entrar a la web por sí solo no autoriza al asistente. Si recibes un 401, vuelve a autenticar el conector; nunca pegues tokens ni modifiques manualmente el enlace OAuth.</p>
            {!user && <Link className="eco-btn eco-btn--primary" href="/auth/login">Iniciar sesión en EcoCupon.cl</Link>}
            <details open id="chatgpt"><summary>ChatGPT</summary>
              <ol><li>Con una cuenta habilitada para conectores personalizados, abre Plugins, pulsa + y elige Add custom MCP server.</li>
              <li>Selecciona Server URL, pega la dirección comercial y elige autenticación OAuth. Escanea las herramientas y autoriza tu cuenta de EcoCupon.</li>
              <li>En un chat nuevo activa EcoCupon y prueba la consulta de tu comercio. Si no aparece el acceso personalizado, usa la web mientras se habilita o revisa el complemento.</li></ol>
              <a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">Guía oficial de ChatGPT ↗</a>
            </details>
            <details id="claude"><summary>Claude en web y escritorio</summary>
              <ol><li>Abre Personalizar → Conectores → Añadir → Personalizado → Web.</li>
              <li>Indica el nombre EcoCupon y la URL comercial. Inicia sesión cuando se solicite y autoriza los permisos.</li>
              <li>Habilita el conector en tu conversación y verifica las herramientas disponibles.</li></ol>
              <a href="https://support.claude.com/en/articles/11176164">Guía oficial de Claude ↗</a>
            </details>
            <details id="gemini"><summary>Gemini</summary><p>Usa Gemini para preparar el texto de tu oferta o una imagen con los recursos que tienes derecho a utilizar. Copia el texto a EcoCupon y sube la imagen desde Mis promociones → Crear pieza gráfica. No anunciamos una conexión MCP directa con Gemini hasta verificarla.</p><a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer">Abrir Gemini ↗</a></details>
            <details><summary>Codex CLI</summary>
              <Copy value={"codex mcp add ecocupon --url "+merchantUrl}/>
              <Copy value="codex mcp login ecocupon"/>
              <Copy value="codex mcp list"/>
              <p>Abre una sesión nueva y comprueba las herramientas.</p>
              <a href="https://developers.openai.com/codex/mcp/">Documentación de Codex ↗</a>
            </details>
            <details><summary>Claude Code</summary>
              <Copy value={"claude mcp add --transport http ecocupon "+merchantUrl}/>
              <Copy value="claude mcp list"/>
              <p>En Claude Code, abre <code>/mcp</code>, selecciona EcoCupon y elige Authenticate. Completa el inicio de sesión y el consentimiento en el navegador; vuelve al cliente cuando termine. Si aparece invalid redirect_uri, inicia una autorización nueva desde el cliente, sin reutilizar ni editar la URL. Después prueba get_account antes de crear promociones.</p>
              <a href="https://code.claude.com/docs/en/mcp">Documentación de Claude Code ↗</a>
            </details>
            <details><summary>Kiro y otros clientes MCP</summary>
              <p>Agrega un servidor remoto Streamable HTTP con la URL comercial. El cliente debe admitir OAuth y descubrimiento de recursos protegidos; si no, utiliza la web. No desactives la autenticación para intentar acceder a datos privados.</p>
            </details>
            <h3>Primera petición</h3>
            <Copy value={merchantPrompt}/>
            <p>Comprueba que el comercio corresponde a tu cuenta. Para preparar una pieza publicitaria, continúa en <Link href={user ? "/dashboard" : "/auth/login"}>tu panel</Link>. No se anuncia aún la generación de publicidad por MCP.</p>
          </section>
        </section>
        <section id="agencia">
          <h2>Agencia: coordina herramientas desde tu asistente</h2>
          <p><strong>En preparación.</strong> El recorrido previsto aprovecha servidores MCP independientes sin convertir cada proveedor en una integración nativa de EcoCupon.</p>
          <ol>
            <li>Identifica el comercio autorizado y consulta su catálogo o define una oferta propia.</li>
            <li>Conecta, por separado, las herramientas de investigación, Search Console o Analytics que tu asistente admita. Autoriza únicamente las propiedades de ese comercio, inicialmente en modo lectura.</li>
            <li>Usa EcoCupon para preparar la promoción, crear la publicidad y compartir su enlace.</li>
            <li>Compara visitas y canjes con datos de visibilidad y tráfico cuando estén disponibles; conserva sus fuentes y períodos.</li>
          </ol>
          <p>No requiere instalar todos los conectores. Cada conexión externa tiene sus propios permisos, condiciones y posibles costes. El espacio multicomercio y los informes integrados se habilitarán solo cuando estén certificados.</p>
          <Link href="/precios#agencia" className="eco-btn eco-btn--primary">Consultar Plan Agencia →</Link>
        </section>
        <section id="probar">
          <h2>¿Buscas un descuento como consumidor?</h2>
          <p>No necesitas registrarte para consultar promociones públicas. Abre el enlace de una oferta para ver sus condiciones y vigencia.</p>
          <PublicCoupons/>
          <details><summary>Conectar solo la cuponera pública (sin autenticación)</summary>
            <Copy value={publicUrl}/>
            <Copy value={publicPrompt}/>
            <p>Este servidor es de lectura pública. No gestiona comercios, no crea cupones ni consulta datos privados. No sustituye el servidor OAuth comercial.</p>
          </details>
        </section>
        <section>
          <h2>De la promoción a las personas</h2>
          <p>Comparte manualmente la imagen y el enlace por los canales que ya utilizas. La publicación automatizada sigue pendiente de certificación. Video publicitario: beta interna, sin acceso ni cobro comercial. Avisaremos si las pruebas permiten lanzar el servicio.</p>
          <div className={s.actions}><Link className="eco-btn eco-btn--primary" href={start}>Comenzar →</Link><Link href="/precios">Consultar planes</Link></div>
        </section>
      </div>
    </main>
    {!user && <EcoFooter/>}
  </EcoPage>
}
