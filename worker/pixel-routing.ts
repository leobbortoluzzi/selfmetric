export type PageBinding = {
  url: string
  match_type: "exact" | "prefix"
  pixel_id?: string
}
export function normalizePage(value: string) {
  const url = new URL(value)
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Informe uma URL http/https sem parâmetros ou fragmentos.")
  return url.origin + url.pathname
}
export function pageMatches(binding: PageBinding, value: string) {
  const page = new URL(value),
    target = new URL(binding.url)
  if (page.origin !== target.origin) return false
  if (binding.match_type === "exact") return page.pathname === target.pathname
  const prefix = target.pathname.replace(/\/$/, "")
  return (
    !prefix ||
    page.pathname === prefix ||
    page.pathname.startsWith(prefix + "/")
  )
}
export function pagesOverlap(a: PageBinding, b: PageBinding) {
  return pageMatches(a, b.url) || pageMatches(b, a.url)
}
export async function pagePixel(db: D1Database, url: string) {
  const rows = await db
    .prepare(
      "SELECT b.*, p.pixel_id AS meta_id, p.events_json FROM pixel_pages b JOIN capi_pixels p ON p.id = b.pixel_id WHERE p.enabled = 1 AND p.archived_at IS NULL"
    )
    .all<
      PageBinding & { pixel_id: string; meta_id: string; events_json: string }
    >()
  const matched = rows.results.filter((b) => pageMatches(b, url))
  return matched.length === 1 ? matched[0] : null
}
export async function productPixel(
  db: D1Database,
  provider: string,
  source: string,
  product: string | null
) {
  if (!product) return null
  return db
    .prepare(
      "SELECT b.pixel_id FROM pixel_products b JOIN capi_pixels p ON p.id = b.pixel_id WHERE b.provider = ? AND b.source_id = ? AND b.product_id = ? AND p.archived_at IS NULL AND p.enabled = 1"
    )
    .bind(provider, source, product)
    .first<{ pixel_id: string }>()
}
