import { pagePixel } from "./pixel-routing"
import { recordVisit, linkPurchase } from "./journeys"
import type { WorkerBindings } from "./types"
import { Hono } from "hono"
import { enqueueCapi, hashCapiIdentifier } from "./capi"
import { queueMetaSync } from "./meta"
import { isDateRangeWithinLimit } from "../src/lib/date-range"
import { calculateNetPerformance } from "../src/lib/metrics"

export type TrackingSettings = {
  enabled: number
  domains_json: string
  checkout_domains_json: string
  window_days: number
  model: "first" | "last"
  rules_json: string
  auto_sync: number
}
export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
export function text(value: unknown, max = 500): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : null
}
export function adReference(value: unknown) {
  const raw = text(value)
  const id = raw?.split("|").at(-1)?.trim()
  return id && /^\d{5,}$/.test(id) ? id : null
}
export async function trackingSettings(db: D1Database) {
  return (await db
    .prepare("SELECT * FROM tracking_settings WHERE id = 1")
    .first<TrackingSettings>())!
}
function domains(value: unknown) {
  if (!Array.isArray(value) || value.length > 30)
    throw new Error("Informe até 30 domínios.")
  return [
    ...new Set(
      value.map((item) => {
        if (typeof item !== "string") throw new Error("Domínio inválido.")
        const url = new URL(item.includes("://") ? item : `https://${item}`)
        if (
          !["https:", "http:"].includes(url.protocol) ||
          url.username ||
          url.password ||
          url.pathname !== "/" ||
          url.search ||
          url.hash
        )
          throw new Error("Informe apenas o domínio, sem caminhos.")
        return url.host.toLowerCase()
      })
    ),
  ]
}
export function allowedOrigin(
  origin: string | undefined,
  settings: TrackingSettings
) {
  if (!origin || !settings.enabled) return false
  try {
    const url = new URL(origin)
    return (
      ["https:", "http:"].includes(url.protocol) &&
      (JSON.parse(settings.domains_json) as string[]).includes(
        url.host.toLowerCase()
      )
    )
  } catch {
    return false
  }
}
const eventNames: Record<string, string> = {
  page_view: "PageView",
  view_content: "ViewContent",
  initiate_checkout: "InitiateCheckout",
  lead: "Lead",
  add_to_cart: "AddToCart",
}
export const trackingRoutes = new Hono<WorkerBindings>()
trackingRoutes.get("/settings", async (c) => {
  const settings = await trackingSettings(c.env.DB)
  return c.json({
    enabled: Boolean(settings.enabled),
    domains: JSON.parse(settings.domains_json),
    checkoutDomains: JSON.parse(settings.checkout_domains_json),
    windowDays: settings.window_days,
    model: settings.model,
    rules: JSON.parse(settings.rules_json),
    autoSync: Boolean(settings.auto_sync),
  })
})
trackingRoutes.put("/settings", async (c) => {
  try {
    const b = record(await c.req.json())
    const allowed = domains(b.domains)
    const checkout = domains(b.checkoutDomains)
    const days = Number(b.windowDays)
    if (
      !Number.isInteger(days) ||
      days < 1 ||
      days > 90 ||
      !["first", "last"].includes(String(b.model))
    )
      throw new Error("Janela ou modelo de atribuição inválidos.")
    if (b.enabled && !allowed.length)
      throw new Error("Cadastre ao menos um domínio de coleta.")
    const rules: Record<string, { type: string; value: string }> = {}
    for (const [event, value] of Object.entries(record(b.rules))) {
      const rule = record(value)
      if (!text(rule.value, 200)) continue
      if (
        !["initiate_checkout", "lead", "add_to_cart"].includes(event) ||
        !["text", "css", "url"].includes(String(rule.type)) ||
        !text(rule.value, 200)
      )
        throw new Error("Regra de evento inválida.")
      rules[event] = { type: String(rule.type), value: text(rule.value, 200)! }
    }
    await c.env.DB.prepare(
      "UPDATE tracking_settings SET enabled = ?, domains_json = ?, checkout_domains_json = ?, window_days = ?, model = ?, rules_json = ?, auto_sync = ? WHERE id = 1"
    )
      .bind(
        b.enabled ? 1 : 0,
        JSON.stringify(allowed),
        JSON.stringify(checkout),
        days,
        String(b.model),
        JSON.stringify(rules),
        b.autoSync ? 1 : 0
      )
      .run()
    return c.json({ saved: true })
  } catch (error) {
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Configuração inválida.",
      },
      400
    )
  }
})

export const collectorRoutes = new Hono<WorkerBindings>()
collectorRoutes.use("*", async (c, next) => {
  const settings = await trackingSettings(c.env.DB)
  let origin = c.req.header("Origin")
  if (!origin && c.req.method === "GET" && c.req.path.endsWith("/config")) {
    try {
      origin = new URL(c.req.header("Referer") ?? "").origin
    } catch {
      /* Missing referrer is not authorized. */
    }
  }
  if (!allowedOrigin(origin, settings))
    return c.json({ error: "Domínio não autorizado." }, 403)
  c.header("Access-Control-Allow-Origin", origin!)
  c.header("Vary", "Origin")
  c.header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
  c.header("Access-Control-Allow-Headers", "Content-Type")
  c.header("Cache-Control", "no-store")
  if (c.req.method === "OPTIONS") return c.body(null, 204)
  await next()
})
collectorRoutes.get("/config", async (c) => {
  const s = await trackingSettings(c.env.DB)
  let pixel: Awaited<ReturnType<typeof pagePixel>> = null
  try {
    const url = new URL(c.req.query("url") ?? c.req.header("Referer") ?? "")
    const origin =
      c.req.header("Origin") ?? new URL(c.req.header("Referer") ?? "").origin
    if (url.origin === origin) pixel = await pagePixel(c.env.DB, url.toString())
  } catch {
    /* A URL is required for pixel routing, not for collection. */
  }
  return c.json({
    windowDays: s.window_days,
    model: s.model,
    checkoutDomains: JSON.parse(s.checkout_domains_json),
    rules: JSON.parse(s.rules_json),
    pixels: pixel ? [pixel.meta_id] : [],
    pixelEvents: pixel ? JSON.parse(pixel.events_json) : [],
  })
})
collectorRoutes.post("/collect", async (c) => {
  if (Number(c.req.header("Content-Length") ?? 0) > 12000)
    return c.json({ error: "Evento muito grande." }, 413)
  const raw = await c.req.text()
  if (raw.length > 12000) return c.json({ error: "Evento muito grande." }, 413)
  let b: Record<string, unknown>
  try {
    b = record(JSON.parse(raw))
  } catch {
    return c.json({ error: "JSON inválido." }, 400)
  }
  const type = text(b.type, 30)
  const id = text(b.eventId, 100)
  const visitor = text(b.visitorId, 100)
  const session = text(b.sessionId, 100)
  if (
    !type ||
    !eventNames[type] ||
    !id ||
    !visitor ||
    !session ||
    !/^[\w-]{8,100}$/.test(id) ||
    !/^[\w-]{8,100}$/.test(visitor) ||
    !/^[\w-]{8,100}$/.test(session)
  )
    return c.json({ error: "Evento inválido." }, 400)
  let url: URL
  try {
    url = new URL(String(b.url))
    if (url.origin !== c.req.header("Origin")) throw new Error()
  } catch {
    return c.json({ error: "URL inválida." }, 400)
  }
  // Store only known attribution fields, never arbitrary query strings or form values.
  const utms: Record<string, string> = {}
  for (const key of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "src",
    "fbclid",
    "gclid",
    "ttclid",
  ]) {
    const v = text(record(b.utms)[key])
    if (v) utms[key] = v
  }
  const safeUrl = url.origin + url.pathname.slice(0, 1000)
  const resolvedPixel = await pagePixel(c.env.DB, safeUrl)
  const incoming = Object.fromEntries(
    Object.keys(utms)
      .map((key) => [key, text(record(b.incoming)[key])])
      .filter(([, value]) => value)
  )
  // Incoming attribution can differ from the retained first/last-click snapshot.
  for (const key of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "src",
    "fbclid",
    "gclid",
    "ttclid",
  ]) {
    const value = text(record(b.incoming)[key])
    if (value) incoming[key] = value
  }
  let referrer: string | null = null
  try {
    const ref = new URL(String(b.referrer))
    if (["https:", "http:"].includes(ref.protocol))
      referrer = (ref.origin + ref.pathname).slice(0, 1000)
  } catch {
    /* No referrer. */
  }
  const receivedAt = Date.now()
  const eventAt =
    b.occurredAt === undefined ? receivedAt : Date.parse(String(b.occurredAt))
  if (
    !Number.isFinite(eventAt) ||
    eventAt > receivedAt + 30000 ||
    eventAt < receivedAt - 86400000
  )
    return c.json({ error: "Horário do evento inválido." }, 400)
  const now = new Date(eventAt).toISOString()
  const serialized = JSON.stringify(utms)
  const result = await c.env.DB.prepare(
    "INSERT OR IGNORE INTO tracking_events (event_id, visitor_id, session_id, type, occurred_at, url, utms_json, pixel_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      id,
      visitor,
      session,
      type,
      now,
      safeUrl,
      serialized,
      resolvedPixel?.pixel_id ?? null
    )
    .run()
  if (!result.meta.changes) {
    const stored = await c.env.DB.prepare(
      "SELECT visitor_id, type, occurred_at, url FROM tracking_events WHERE event_id = ?"
    )
      .bind(id)
      .first<{
        visitor_id: string
        type: string
        occurred_at: string
        url: string
      }>()
    if (
      !stored ||
      stored.visitor_id !== visitor ||
      stored.type !== type ||
      stored.url !== safeUrl
    )
      return c.json({ error: "Identificador de evento já utilizado." }, 409)
  }
  const storedTime = !result.meta.changes
    ? await c.env.DB.prepare(
        "SELECT occurred_at,pixel_id FROM tracking_events WHERE event_id = ?"
      )
        .bind(id)
        .first<{ occurred_at: string; pixel_id: string | null }>()
    : null
  const eventTime = storedTime?.occurred_at ?? now
  const attributionTimestamp = Number(record(b.utms).ts)
  const attributedAt =
    Number.isFinite(attributionTimestamp) &&
    attributionTimestamp > 0 &&
    attributionTimestamp <= Date.now()
      ? new Date(attributionTimestamp).toISOString()
      : eventTime
  const ip = text(c.req.header("CF-Connecting-IP"), 64)
  const ua = text(c.req.header("User-Agent"))
  const fbp = text(b.fbp, 200),
    fbc = text(b.fbc, 300)
  if (type === "page_view") {
    await c.env.DB.prepare(
      "INSERT OR IGNORE INTO tracking_visits (event_id, visitor_id, session_id, occurred_at, url, utms_json, attributed_at, fbp, fbc, ip, user_agent, pixel_id, incoming_json, referrer, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(
        id,
        visitor,
        session,
        eventTime,
        safeUrl,
        serialized,
        attributedAt,
        fbp,
        fbc,
        ip,
        ua,
        resolvedPixel?.pixel_id ?? null,
        JSON.stringify(incoming),
        referrer,
        text(c.req.raw.cf?.country, 2) ?? text(c.req.header("CF-IPCountry"), 2)
      )
      .run()
    await recordVisit(c.env.DB, id)
  }
  await enqueueCapi(
    c.env,
    {
      event_name: eventNames[type],
      event_id: id,
      event_time: Math.floor(Date.parse(eventTime) / 1000),
      action_source: "website",
      event_source_url: safeUrl,
      user_data: {
        external_id: [await hashCapiIdentifier(visitor)],
        fbp,
        fbc,
        client_ip_address: ip,
        client_user_agent: ua,
      },
    },
    storedTime ? storedTime.pixel_id : (resolvedPixel?.pixel_id ?? null)
  )
  return c.json({ received: true, duplicate: !result.meta.changes })
})
export async function recoverAttribution(
  db: D1Database,
  visitor: string | null,
  occurredAt: string,
  pixelId?: string | null
) {
  if (!visitor) return null
  const s = await trackingSettings(db)
  const from = new Date(
    Date.parse(occurredAt) - s.window_days * 86400000
  ).toISOString()
  return db
    .prepare(
      `SELECT * FROM tracking_visits WHERE visitor_id = ? AND COALESCE(attributed_at, occurred_at) BETWEEN ? AND ? ${pixelId ? "AND pixel_id = ?" : ""} AND occurred_at <= ? ORDER BY COALESCE(attributed_at, occurred_at) ${s.model === "first" ? "ASC" : "DESC"} LIMIT 1`
    )
    .bind(visitor, from, occurredAt, ...(pixelId ? [pixelId] : []), occurredAt)
    .first<{
      event_id: string
      occurred_at: string
      pixel_id: string | null
      utms_json: string
      fbp: string | null
      fbc: string | null
      ip: string | null
      user_agent: string | null
      url: string
    }>()
}
export async function scheduledTracking(env: Env, timestamp: number) {
  const settings = await trackingSettings(env.DB)
  if (settings.auto_sync && new Date(timestamp).getUTCMinutes() % 15 === 0) {
    const pending = await env.DB.prepare(
      "SELECT id FROM sync_runs WHERE type = 'meta' AND status IN ('queued', 'running') AND created_at > ? LIMIT 1"
    )
      .bind(new Date(timestamp - 3600000).toISOString())
      .first()
    const accounts = await env.DB.prepare(
      "SELECT a.id FROM ad_accounts a JOIN meta_connections m ON m.id=a.meta_connection_id WHERE m.status='active' LIMIT 100"
    ).all<{ id: string }>()
    const meta = await env.DB.prepare(
      "SELECT id FROM meta_connections WHERE status='active' LIMIT 1"
    ).first()
    if (!pending && meta && accounts.results.length)
      await queueMetaSync(
        env,
        crypto.randomUUID(),
        new Date(timestamp - 2 * 86400000).toISOString().slice(0, 10),
        new Date(timestamp).toISOString().slice(0, 10),
        accounts.results.map((a) => a.id)
      )
  }
  const pendingLinks = await env.DB.prepare(
    "SELECT provider,external_id,source_id FROM sales WHERE status IN ('approved','refunded','chargeback') AND visitor_id IS NOT NULL AND attributed_visit_id IS NULL AND occurred_at > ? ORDER BY visit_link_checked_at ASC,occurred_at DESC LIMIT 5"
  )
    .bind(new Date(timestamp - 90 * 86400000).toISOString())
    .all<{ provider: string; external_id: string; source_id: string }>()
  for (const sale of pendingLinks.results)
    await linkPurchase(env.DB, sale.provider, sale.external_id, sale.source_id)
  const before = new Date(timestamp - 90 * 86400000).toISOString()
  await env.DB.batch([
    env.DB.prepare("DELETE FROM tracking_visits WHERE occurred_at < ?").bind(
      before
    ),
    env.DB.prepare("DELETE FROM tracking_events WHERE occurred_at < ?").bind(
      new Date(timestamp - 90 * 86400000).toISOString()
    ),
    env.DB.prepare(
      "DELETE FROM capi_deliveries WHERE status = 'sent' AND sent_at < ?"
    ).bind(new Date(timestamp - 30 * 86400000).toISOString()),
  ])
}

export const reportRoutes = new Hono<WorkerBindings>()
reportRoutes.get("/report", async (c) => {
  const from = c.req.query("from") ?? "",
    to = c.req.query("to") ?? ""
  if (!isDateRangeWithinLimit(from, to))
    return c.json({ error: "Informe um período válido de até 120 dias." }, 400)
  const columns: Record<string, string> = {
    campaign: "utm_campaign",
    adset: "utm_medium",
    content: "utm_content",
    source: "utm_source",
    term: "utm_term",
    src: "src",
  }
  const group = c.req.query("group") ?? "campaign"
  const col = columns[group]
  if (!col) return c.json({ error: "Agrupamento inválido." }, 400)
  const clauses = ["attribution_date BETWEEN ? AND ?"]
  const values: string[] = [from, to]
  const account = c.req.query("accountId"),
    product = c.req.query("product"),
    provider = c.req.query("provider")
  if (account) {
    clauses.push("account_id = ?")
    values.push(account)
  }
  if (product) {
    clauses.push("product_name = ?")
    values.push(product)
  }
  if (provider) {
    clauses.push("(provider = ? OR lower(platform_name) = ?)")
    values.push(provider, provider.toLowerCase())
  }
  const where = clauses.join(" AND ")
  const idCol =
    group === "campaign"
      ? "campaign_id"
      : group === "adset"
        ? "adset_id"
        : group === "content"
          ? "ad_id"
          : null
  const rows = await c.env.DB.prepare(
    `SELECT COALESCE(${col}, '(vazio)') AS value, ${idCol ?? "NULL"} AS object_id, ${idCol ? `COUNT(*) OVER (PARTITION BY ${idCol})` : "0"} AS object_groups, COUNT(*) AS orders, SUM(status = 'approved') AS approved, SUM(CASE WHEN status = 'approved' THEN COALESCE(amount_brl, 0) ELSE 0 END) AS revenue FROM sales WHERE ${where} GROUP BY ${col}${idCol ? `, ${idCol}` : ""} ORDER BY revenue DESC LIMIT 501`
  )
    .bind(...values)
    .all<{
      value: string
      object_id: string | null
      object_groups: number
      orders: number
      approved: number
      revenue: number
    }>()
  const spend = idCol
    ? await c.env.DB.prepare(
        `SELECT ${idCol} AS id, SUM(spend_brl) AS spend FROM ad_metrics WHERE date BETWEEN ? AND ? ${account ? "AND account_id = ?" : ""} GROUP BY ${idCol}`
      )
        .bind(from, to, ...(account ? [account] : []))
        .all<{ id: string; spend: number }>()
    : { results: [] }
  const spendMap = new Map(spend.results.map((r) => [r.id, r.spend]))
  const payments = await c.env.DB.prepare(
    `SELECT COALESCE(payment_method, 'unknown') AS method, COUNT(*) AS orders, SUM(status = 'approved') AS approved, SUM(status = 'refused') AS refused, SUM(CASE WHEN status = 'approved' THEN COALESCE(gross_brl,0) ELSE 0 END) AS gross, SUM(CASE WHEN status = 'approved' THEN COALESCE(amount_brl,0) ELSE 0 END) AS net, SUM(status = 'approved' AND gross_brl IS NULL) AS gross_missing, SUM(status = 'approved' AND amount_brl IS NULL) AS net_missing FROM sales WHERE ${where} GROUP BY payment_method`
  )
    .bind(...values)
    .all()
  const byHour = await c.env.DB.prepare(
    `SELECT strftime('%H', occurred_at, '-3 hours') AS hour, SUM(CASE WHEN status = 'approved' THEN COALESCE(amount_brl,0) ELSE 0 END) AS revenue FROM sales WHERE ${where} GROUP BY hour ORDER BY hour`
  )
    .bind(...values)
    .all()
  const events = await c.env.DB.prepare(
    "SELECT type, COUNT(*) AS count FROM tracking_events WHERE occurred_at BETWEEN ? AND ? GROUP BY type"
  )
    .bind(`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`)
    .all()
  return c.json({
    rows: rows.results.slice(0, 500).map((r) => {
      const s =
        idCol && r.object_id && r.object_groups === 1 && !product && !provider
          ? (spendMap.get(r.object_id) ?? null)
          : null
      const metrics = s === null ? null : calculateNetPerformance(s, r.revenue)
      return {
        ...r,
        spend: s,
        profit: metrics?.profit ?? null,
        roas: metrics?.roas ?? null,
        cpa: s !== null && r.approved ? s / r.approved : null,
        averageTicket: r.approved ? r.revenue / r.approved : null,
      }
    }),
    payments: payments.results,
    byHour: byHour.results,
    events: events.results,
    timeZone: "America/Sao_Paulo",
    truncated: rows.results.length > 500,
  })
})
