import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"

export const metadata = pageMetadata({
  // Sin la marca en el título: la plantilla del layout ya añade "· Ecocupon".
  title: "Política de Privacidad",
  description:
    "Cómo Ecocupon recopila, usa y protege tus datos personales según la Ley N° 19.628 de Protección de la Vida Privada de Chile.",
  path: "/privacidad",
})

export default function PrivacidadPage() {
  return (
    <EcoPage>
      <EcoHeader />

      <main className="eco-section">
        <div className="eco-container">
          <div className="eco-headblock">
            <h1 className="eco-h2">Política de Privacidad</h1>
          </div>

          <div className="eco-doc">
            <p className="eco-doc__meta">Última actualización: 28 de diciembre de 2026</p>

            <section>
              <h2>1. Marco legal</h2>
              <p>
                Ecocupon trata los datos personales de sus usuarios conforme a la{" "}
                <strong>Ley N° 19.628 sobre Protección de la Vida Privada</strong> (en adelante,
                &quot;la Ley&quot;), su reglamento y las normas complementarias chilenas. El
                tratamiento de datos se realiza con la finalidad de prestar el servicio y respetando
                el principio de proporcionalidad. Puedes conocer más sobre el cumplimiento de esta
                norma en guías como la{" "}
                <a
                  href="https://preyproject.com/es/resources/guia-de-cumplimiento-ley-de-proteccion-de-datos-chile"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Guía de cumplimiento de la Ley de Protección de Datos de Chile
                </a>
                .
              </p>
            </section>

            <section>
              <h2>2. Responsable del tratamiento</h2>
              <p>
                El responsable del tratamiento de los datos es <strong>Ecocupon</strong>. Para
                ejercer tus derechos o consultas sobre privacidad puedes contactarnos en{" "}
                <a href="mailto:ecocupon.cl@gmail.com">ecocupon.cl@gmail.com</a>.
              </p>
            </section>

            <section>
              <h2>3. Datos que recopilamos</h2>
              <ul>
                <li>
                  <strong>Datos de identificación y cuenta:</strong> correo electrónico, credenciales de autenticación
                  gestionadas por el servicio de autenticación y, si los proporcionas, el nombre de tu negocio.
                </li>
                <li>
                  <strong>Datos de los cupones:</strong> título, descripción, porcentaje de
                  descuento, código de cupón e imagen (logo) que subes para personalizarlos.
                </li>
                <li>
                  <strong>Datos de uso:</strong> número de vistas y veces compartido de tus cupones,
                  necesarios para mostrar estadísticas dentro de la plataforma web.
                </li>
                <li>
                  <strong>Datos de autenticación con terceros:</strong> si inicias sesión con Google,
                  recibimos tu correo y nombre público según lo autorizado a dicho proveedor.
                </li>
                <li>
                  <strong>Datos accedidos mediante asistentes externos (MCP):</strong> si conectas un
                  asistente compatible (por ejemplo ChatGPT, Claude o Codex) mediante OAuth, ese
                  asistente puede leer, solo con tu autorización expresa y solo de tu propio comercio,
                  tu plan, tus cupones y sus métricas, y crear cupones en tu nombre cuando tu plan lo
                  permita. Los accesos autorizados se gestionan mediante OAuth. El asistente autorizado recibe
                  las credenciales de acceso necesarias para las operaciones consentidas. Puedes revocar el acceso en cualquier momento desde las conexiones de
                  tu cuenta o solicitándolo a ecocupon.cl@gmail.com; tras la revocación, el asistente
                  deja de poder consultar o crear nada. El asistente receptor gestiona los datos transferidos conforme a sus propias condiciones.
                </li>
              </ul>
            </section>

            <section>
              <h2>Datos de integraciones opcionales</h2>
              <p>
                Cuando autorizas Jumpseller, EcoCupon.cl consulta datos de tu tienda y de
                su catálogo (identificadores, nombres, SKU, precios, stock, imágenes y
                enlaces) para sincronizar productos y asociarlos a promociones. La conexión
                de catálogo no cambia por sí sola los precios ni el checkout de la tienda.
              </p>
              <p>
                Si la integración de Instagram está habilitada y la autorizas, se utilizan
                identificadores de cuenta profesional, nombre de usuario y datos de
                publicaciones y estadísticas disponibles para sincronización y difusión.
                La publicación requiere una promoción pública y una acción de publicación.
                Las conexiones utilizan credenciales de autorización gestionadas por el servidor.
              </p>
              <p>
                Las fotografías y piezas publicitarias que preparas pueden almacenarse
                como parte de tus promociones. Revisa su visibilidad antes de compartir
                o publicar. Puedes desconectar las integraciones y solicitar la eliminación
                de datos siguiendo nuestras <Link href="/eliminacion-de-datos">instrucciones</Link>.
              </p>
            </section>

            <section>
              <h2>4. Finalidad del tratamiento</h2>
              <p>Tratamos tus datos personales para:</p>
              <ul>
                <li>Crear y administrar tu cuenta en Ecocupon.</li>
                <li>Generar, almacenar y publicar tus cupones de descuento.</li>
                <li>Permitir el inicio de sesión mediante Google u otro proveedor conectado.</li>
                <li>Mostrarte estadísticas de uso y mejorar el servicio.</li>
              </ul>
            </section>

            <section>
              <h2>5. Almacenamiento y seguridad</h2>
              <p>
                Los datos se almacenan en infraestructura de Supabase (base de datos y almacenamiento
                en la nube). Las imágenes que subes (logos) se guardan en un bucket con acceso público
                limitado a la visualización de los cupones. Aplicamos medidas técnicas razonables para
                proteger la información, sin embargo, ningún sistema es infalible.
              </p>
            </section>

            <section>
              <h2>Plazos y criterios de conservación de datos</h2>
              <p>
                El plazo de conservación depende de la finalidad de cada dato:
              </p>
              <ul>
                <li>
                  <strong>Cuenta y promociones:</strong> conservamos los datos de cuenta,
                  cupones, métricas y archivos asociados mientras se mantenga la cuenta
                  y sean necesarios para prestar el servicio. Los cupones y piezas no se
                  eliminan automáticamente al vencer una oferta. Puedes solicitar su
                  eliminación o la de tu cuenta.
                </li>
                <li>
                  <strong>Integraciones:</strong> la conexión, las credenciales y los
                  registros de catálogo y publicaciones vinculados a esa conexión se
                  conservan mientras la conexión esté activa. Al desconectarla, se elimina
                  la conexión local y sus registros dependientes; esto no elimina el
                  contenido publicado ni los datos mantenidos por el proveedor externo.
                </li>
                <li>
                  <strong>Asistentes y enlaces:</strong> las autorizaciones y enlaces
                  temporales dejan de habilitar acceso al vencer o al revocarse.
                  La revocación no equivale a la eliminación de datos transferidos con
                  anterioridad ni al borrado inmediato de registros técnicos.
                </li>
                <li>
                  <strong>Registros técnicos y copias de seguridad:</strong> sus plazos
                  dependen de la configuración del servicio de infraestructura, la
                  recuperación ante incidentes y las obligaciones legales aplicables.
                  No ofrecemos un plazo fijo de borrado de copias que no podamos verificar.
                </li>
              </ul>
              <p>
                No aplicamos un borrado general automático por inactividad. Si solicitas
                eliminar datos, verificaremos la titularidad y revisaremos los registros
                y archivos correspondientes, los accesos que deban revocarse y cualquier
                obligación de conservación aplicable. Puedes solicitar información sobre
                el plazo aplicable a tus datos y su eliminación en nuestro{" "}
                <Link href="/eliminacion-de-datos">procedimiento de eliminación</Link>.
              </p>
            </section>

            <section>
              <h2>6. Transferencia internacional de datos</h2>
              <p>
                Los datos pueden ser procesados por proveedores de infraestructura en el extranjero
                (por ejemplo, Supabase y sus subcontratistas). En tal caso, el tratamiento se sujeta a
                las mismas obligaciones de confidencialidad y seguridad exigibles en Chile.
              </p>
            </section>

            <section>
              <h2>7. Derechos de los titulares (Ley N° 19.628)</h2>
              <p>
                Conforme a la Ley N° 19.628, tienes derecho a conocer, rectificar, cancelar y oponerte
                al tratamiento de tus datos personales (derechos reconocidos en el artículo 12 de la
                Ley). Para ejercerlos, escríbenos a{" "}
                <a href="mailto:ecocupon.cl@gmail.com">ecocupon.cl@gmail.com</a> e indica el derecho
                que deseas ejercer. Para solicitar la eliminación de datos, consulta las{" "}
                <Link href="/eliminacion-de-datos">instrucciones de eliminación y desconexión</Link>. La Agencia de Protección de Datos Personales es la entidad encargada de velar
                por el cumplimiento de esta Ley en Chile.
              </p>
            </section>

            <section>
              <h2>8. Cambios</h2>
              <p>
                Podemos actualizar esta política. Publicaremos la versión vigente en esta misma
                página con su fecha de actualización.
              </p>
            </section>
          </div>

          <div style={{ marginTop: "var(--space-2xl)" }}>
            <Link href="/" className="eco-btn eco-btn--quiet">
              ← Volver al inicio
            </Link>
          </div>
        </div>
      </main>

      <EcoFooter />
    </EcoPage>
  )
}