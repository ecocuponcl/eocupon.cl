import Link from "next/link"
import { EcoPage } from "@/components/eco-page"
import { EcoHeader } from "@/components/eco-header"
import { EcoFooter } from "@/components/eco-footer"
import { pageMetadata } from "@/lib/seo"
import { createAdminClient } from "@/lib/supabase/admin"

export const metadata = pageMetadata({
  title: "Desconexión y eliminación de datos",
  description: "Cómo revocar los accesos de integraciones y solicitar la eliminación de tus datos en EcoCupon.cl.",
  path: "/eliminacion-de-datos",
})

// Estado real de una solicitud de eliminación registrada en la BD.
type DeletionStatus = "completed" | "pending" | "unknown"

async function getDeletionStatus(code: string): Promise<DeletionStatus> {
  if (!/^[a-f0-9]{16}$/.test(code)) return "unknown"
  const admin = createAdminClient()
  if (!admin) return "unknown"
  const { data } = await admin
    .from("deletion_requests")
    .select("completed_at")
    .eq("confirmation_code", code)
    .maybeSingle()
  if (!data) return "unknown"
  return data.completed_at ? "completed" : "pending"
}

export default async function EliminacionDeDatosPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>
}) {
  const { code } = await searchParams
  const status: DeletionStatus = code ? await getDeletionStatus(code) : "unknown"

  return (
    <EcoPage>
      <EcoHeader />
      <main className="eco-section">
        <div className="eco-container">
          <div className="eco-headblock">
            <h1 className="eco-h2">Desconexión y eliminación de datos</h1>
          </div>

          {/* Estado de solicitud enviada por Meta — solo si el código existe en BD */}
          {code && status !== "unknown" && (
            <div className={`mb-6 rounded-xl border px-5 py-4 text-sm text-[#142d24] ${
              status === "completed"
                ? "border-lime-300 bg-lime-50"
                : "border-yellow-300 bg-yellow-50"
            }`}>
              <p className="font-semibold">
                {status === "completed"
                  ? "Solicitud de eliminación completada"
                  : "Solicitud de eliminación recibida — en proceso"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Código de confirmación: <code className="font-mono">{code}</code>.{" "}
                {status === "completed"
                  ? "Los datos de integración de Instagram han sido eliminados de EcoCupon.cl."
                  : "La eliminación de los datos de integración está en curso. Si necesitas confirmación adicional, escríbenos a "}
                {status === "pending" && (
                  <a href="mailto:ecocupon.cl@gmail.com" className="underline">ecocupon.cl@gmail.com</a>
                )}
                {status === "pending" && "."}
              </p>
            </div>
          )}

          {/* Código presente en URL pero no registrado — podría ser un acceso directo */}
          {code && status === "unknown" && (
            <div className="mb-6 rounded-xl border border-gray-200 bg-gray-50 px-5 py-4 text-sm text-[#142d24]">
              <p className="font-semibold">Código no reconocido</p>
              <p className="mt-1 text-xs text-muted-foreground">
                El código <code className="font-mono">{code}</code> no corresponde a ninguna solicitud registrada.
                Si llegaste aquí desde una notificación de Meta, puede que la solicitud aún no se haya procesado.
                Escríbenos a{" "}
                <a href="mailto:ecocupon.cl@gmail.com" className="underline">ecocupon.cl@gmail.com</a>.
              </p>
            </div>
          )}

          <div className="eco-doc">
            <section>
              <h2>Desconectar una integración</h2>
              <p>
                Inicia sesión y abre <Link href="/integraciones">Integraciones</Link>.
                Si tienes una cuenta vinculada, selecciona la opción de desconexión correspondiente.
                Para Instagram también puedes retirar el permiso concedido desde las
                integraciones comerciales de Meta. Para Jumpseller puedes desinstalar
                la aplicación desde la administración de tu tienda.
              </p>
              <p>
                Desconectar impide nuevas operaciones mediante esa conexión; no elimina
                publicaciones realizadas previamente en otras plataformas ni sustituye una
                solicitud de eliminación de datos.
              </p>
            </section>
            <section>
              <h2>Revocar el acceso de un asistente</h2>
              <p>
                Desde <Link href="/dashboard/cuenta">Mi cuenta</Link>, revisa los accesos
                OAuth autorizados y revoca el correspondiente al asistente. Esto impide
                nuevas operaciones con esa autorización. Para gestionar datos ya
                transferidos al asistente, consulta también sus propios controles.
              </p>
            </section>
            <section>
              <h2>Solicitar eliminación de datos</h2>
              <p>
                Envía una solicitud a <a href="mailto:ecocupon.cl@gmail.com?subject=Solicitud%20de%20eliminaci%C3%B3n%20de%20datos">ecocupon.cl@gmail.com</a>.
                Indica el correo asociado a tu cuenta, qué datos deseas eliminar y, si
                corresponde, la integración que deseas desvincular. No envíes contraseñas,
                tokens ni códigos de autenticación.
              </p>
              <p>
                La solicitud puede requerir verificar la titularidad de la cuenta.
                La eliminación de datos de EcoCupon.cl no elimina automáticamente información
                que conservan los proveedores externos; las obligaciones legales de conservación
                que correspondan se evaluarán al tramitar la solicitud.
              </p>
            </section>
            <p>Consulta también nuestra <Link href="/privacidad">Política de Privacidad</Link>.</p>
          </div>
        </div>
      </main>
      <EcoFooter />
    </EcoPage>
  )
}
