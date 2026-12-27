/**
 * lib/product-prep.ts
 *
 * Estados de preparación comercial de un producto.
 *
 * Separa explícitamente dos conceptos que a menudo se confunden:
 *
 *   1. FOTOGRAFÍA DE CATÁLOGO: imagen original del producto en la tienda.
 *      Viene de connect_products.image_url (Jumpseller con expand=images).
 *      Puede estar ausente si el producto no tiene foto en la tienda.
 *
 *   2. CREATIVIDAD PUBLICITARIA: pieza de comunicación preparada para compartir.
 *      Es la imagen generada por /api/coupon-image o subida por el comercio.
 *      No es la fotografía del catálogo — es un aviso preparado.
 *
 * Ninguno de los dos se inventa. Si la fotografía no existe, el estado
 * lo indica y el comercio puede subir la suya.
 */

export type ProductPhotoSource =
  | "catalog"           // imagen real del producto en la tienda (Jumpseller expand=images)
  | "uploaded"          // subida manualmente por el comercio
  | "none"              // no hay imagen disponible

export type AdCreativeStatus =
  | "ready"             // imagen lista para compartir (generada o subida)
  | "pending"           // aún no se preparó
  | "needs_photo"       // se necesita foto antes de poder preparar

export interface ProductPrepState {
  /** Título verificado del producto (no inventado). */
  title: string
  /** SKU del producto, si está disponible. */
  sku: string | null
  /** URL de la fotografía original del catálogo. null si no existe. */
  catalogPhotoUrl: string | null
  /** Fuente de la fotografía usada (o "none"). */
  photoSource: ProductPhotoSource
  /** URL de la pieza publicitaria lista para compartir. null si no está lista. */
  adCreativeUrl: string | null
  /** Estado de la creatividad publicitaria. */
  adCreativeStatus: AdCreativeStatus
  /** URL del producto en la tienda, para el QR. null si no se sincronizó. */
  productPermalink: string | null
  /** Descripción verificada del producto. null si no hay. */
  description: string | null
  /** Precio real del producto (del catálogo). null si no está disponible. */
  price: number | null
  /** Precio con descuento si existe. */
  discountPrice: number | null
  /** Aviso de limitación: qué no está disponible y por qué. */
  limitations: string[]
}

/**
 * Construye el estado de preparación a partir de los datos del catálogo
 * sincronizado (connect_products) y del cupón generado (si existe).
 *
 * No hace fetch ni consulta base de datos: trabaja con los datos que ya
 * existen, tal como llegaron del sync de Jumpseller.
 */
export function buildProductPrepState(params: {
  product: {
    title: string
    sku: string | null
    image_url: string | null
    description: string | null
    permalink: string | null
    price: number | null
    discount_price: number | null
  } | null
  uploadedPhotoUrl?: string | null
  couponImageUrl?: string | null
}): ProductPrepState {
  const { product, uploadedPhotoUrl, couponImageUrl } = params
  const limitations: string[] = []

  // Fotografía de catálogo
  let catalogPhotoUrl: string | null = product?.image_url ?? null
  let photoSource: ProductPhotoSource = "none"

  if (catalogPhotoUrl) {
    photoSource = "catalog"
  } else if (uploadedPhotoUrl) {
    catalogPhotoUrl = uploadedPhotoUrl
    photoSource = "uploaded"
    limitations.push(
      "Sin fotografía en el catálogo de Jumpseller. Se usa la imagen subida por el comercio."
    )
  } else {
    limitations.push(
      "El producto no tiene fotografía en el catálogo. " +
      "Para preparar la publicidad, sube una imagen desde el panel."
    )
  }

  // Creatividad publicitaria
  let adCreativeUrl: string | null = couponImageUrl ?? null
  let adCreativeStatus: AdCreativeStatus

  if (adCreativeUrl) {
    adCreativeStatus = "ready"
  } else if (photoSource === "none") {
    adCreativeStatus = "needs_photo"
  } else {
    adCreativeStatus = "pending"
  }

  if (!product?.permalink) {
    limitations.push(
      "Sin URL del producto en la tienda. El QR apuntará al cupón de EcoCupon, no a la tienda."
    )
  }

  return {
    title: product?.title ?? "",
    sku: product?.sku ?? null,
    catalogPhotoUrl,
    photoSource,
    adCreativeUrl,
    adCreativeStatus,
    productPermalink: product?.permalink ?? null,
    description: product?.description ?? null,
    price: product?.price ?? null,
    discountPrice: product?.discount_price ?? null,
    limitations,
  }
}

/**
 * Resumen legible del estado de preparación, para usar en el MCP y en la UI.
 */
export function prepStateSummary(state: ProductPrepState): string {
  const lines: string[] = []

  lines.push(`Producto: ${state.title}${state.sku ? ` (SKU ${state.sku})` : ""}`)

  if (state.catalogPhotoUrl && state.photoSource === "catalog") {
    lines.push("Fotografía: imagen real del catálogo de Jumpseller")
  } else if (state.catalogPhotoUrl && state.photoSource === "uploaded") {
    lines.push("Fotografía: imagen subida manualmente (sin foto en catálogo)")
  } else {
    lines.push("Fotografía: no disponible — necesaria para preparar la publicidad")
  }

  if (state.price) {
    const priceStr = "$" + state.price.toLocaleString("es-CL")
    const discStr = state.discountPrice
      ? " → $" + state.discountPrice.toLocaleString("es-CL") + " con descuento"
      : ""
    lines.push(`Precio: ${priceStr}${discStr}`)
  }

  if (state.productPermalink) {
    lines.push(`URL en tienda: ${state.productPermalink}`)
  }

  if (state.adCreativeStatus === "ready") {
    lines.push("Publicidad: lista para compartir")
  } else if (state.adCreativeStatus === "needs_photo") {
    lines.push("Publicidad: pendiente — primero sube una fotografía del producto")
  } else {
    lines.push("Publicidad: pendiente — genera la imagen desde el panel")
  }

  if (state.limitations.length > 0) {
    lines.push("", "Avisos:")
    for (const l of state.limitations) lines.push(`  · ${l}`)
  }

  return lines.join("\n")
}
