import { NextRequest } from "next/server"
import QRCode from "qrcode"

/**
 * Genera un QR en PNG para incrustar en páginas (tarjeta de premios, cupón).
 * Es la versión "a medida" del QR que ya dibuja /api/coupon-image, para cuando
 * hace falta uno suelto y apuntando a una URL distinta (por ejemplo, una
 * instancia concreta).
 *
 * Solo datos cortos (URLs): rechaza cargas largas para no abrir un generador
 * de imágenes arbitrario.
 */
export async function GET(req: NextRequest) {
  const data = new URL(req.url).searchParams.get("data") ?? ""

  if (!data || data.length > 500) {
    return new Response("Parámetro data inválido", { status: 400 })
  }

  try {
    const png = await QRCode.toBuffer(data, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: "M",
    })

    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        // El QR de una URL no cambia: se puede cachear con confianza.
        "Cache-Control": "public, max-age=86400, immutable",
      },
    })
  } catch (err) {
    console.error("[qr] no se pudo generar:", err instanceof Error ? err.message : String(err))
    return new Response("No se pudo generar el QR", { status: 500 })
  }
}
