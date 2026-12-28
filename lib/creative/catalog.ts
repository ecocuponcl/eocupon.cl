export type CatalogProduct = { id: string; title: string; sku?: string | null; image_url: string | null }
export type CatalogOffer = { coupon_id: string; product_id: string }
export const CATALOG_PAGE_SIZE = 50

export function linkedProductId(offers: CatalogOffer[], couponId: string): string {
  return offers.find(offer => offer.coupon_id === couponId)?.product_id ?? ""
}

export function productsWithPhotos(products: CatalogProduct[], selected?: CatalogProduct | null): CatalogProduct[] {
  const result = new Map<string, CatalogProduct>()
  if (selected?.image_url) result.set(selected.id, selected)
  for (const product of products) if (product.image_url && !result.has(product.id)) result.set(product.id, product)
  return [...result.values()]
}

export function catalogQuery(page: number, search: string, selected = ""): string {
  const query = new URLSearchParams({ page: String(page), q: search.trim() })
  if (selected) query.set("product", selected)
  return query.toString()
}
