// QR personales: aceptar exclusivamente UUID de instancia o enlace de recuperación.
// El QR público de inscripción contiene solo el UUID del programa y no es válido.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function extractInstanceQr(raw: string): string | null {
  const text = raw.trim()
  if (UUID.test(text)) return text
  try {
    const url = new URL(text)
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null
    const parts = url.pathname.split("/").filter(Boolean)
    if (parts.length !== 4 || parts[0] !== "cupon" || parts[2] !== "activar" || !UUID.test(parts[1]) || !UUID.test(parts[3])) return null
    return parts[3]
  } catch { return null }
}
