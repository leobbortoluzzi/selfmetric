import type { WorkerBindings } from "./types"
import { Hono } from "hono"
import { encryptSecret, decryptSecret } from "./secure-store"
import { META_API_VERSION } from "./settings"
import { normalizePage, pagesOverlap, type PageBinding } from "./pixel-routing"

export async function hashCapiIdentifier(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value.trim().toLowerCase())
  )
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0")
  ).join("")
}

export type CapiPayload = {
  event_name: string
  event_id: string
  event_time: number
  action_source: "website"
  event_source_url?: string
  user_data: Record<string, unknown>
  custom_data?: {
    value?: number
    currency: string
    gross?: number
    grossCurrency?: string
  }
}
type Pixel = {
  id: string
  name: string
  pixel_id: string
  token_ciphertext: string
  enabled: number
  value_type: string
  ip_rule: string
  events_json: string
  test_code: string | null
}
const events = [
  "Purchase",
  "PageView",
  "ViewContent",
  "InitiateCheckout",
  "Lead",
  "AddToCart",
]
export async function enqueueCapi(
  env: Env,
  event: CapiPayload,
  pixelId: string | null
) {
  if (!pixelId) return
  const pixels = await env.DB.prepare(
    "SELECT * FROM capi_pixels WHERE enabled = 1 AND archived_at IS NULL AND id = ?"
  )
    .bind(pixelId)
    .all<Pixel>()
  for (const p of pixels.results) {
    if (!(JSON.parse(p.events_json) as string[]).includes(event.event_name))
      continue
    const user = Object.fromEntries(
      Object.entries(event.user_data).filter(
        ([, value]) => value != null && value !== ""
      )
    )
    if (
      p.ip_rule === "none" ||
      (p.ip_rule === "ipv6" &&
        !String(user.client_ip_address ?? "").includes(":"))
    )
      delete user.client_ip_address
    const custom = event.custom_data ? { ...event.custom_data } : undefined
    if (custom) {
      if (p.value_type === "none") delete custom.value
      else if (p.value_type === "gross") {
        if (custom.gross === undefined) delete custom.value
        else {
          custom.value = custom.gross
          custom.currency = custom.grossCurrency ?? custom.currency
        }
      }
      delete custom.grossCurrency
      delete custom.gross
    }
    const payload = { ...event, user_data: user, custom_data: custom }
    await env.DB.prepare(
      "INSERT OR IGNORE INTO capi_deliveries (id, pixel_id, event_id, event_name, payload_ciphertext, next_attempt_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(
        crypto.randomUUID(),
        p.id,
        event.event_id,
        event.event_name,
        await encryptSecret(JSON.stringify(payload), env),
        new Date().toISOString()
      )
      .run()
  }
}
export async function flushCapi(env: Env) {
  const now = new Date().toISOString()
  // Recover a final attempt interrupted before its result was recorded.
  await env.DB.prepare(
    "UPDATE capi_deliveries SET status = 'failed', lease_until = NULL, last_error = 'Envio interrompido. Reenvie o evento.' WHERE status = 'pending' AND attempts >= 5 AND (lease_until IS NULL OR lease_until < ?)"
  )
    .bind(now)
    .run()
  const rows = await env.DB.prepare(
    "SELECT d.id FROM capi_deliveries d JOIN capi_pixels p ON p.id = d.pixel_id WHERE p.enabled = 1 AND d.status = 'pending' AND d.attempts < 5 AND d.next_attempt_at <= ? AND (d.lease_until IS NULL OR d.lease_until < ?) ORDER BY d.next_attempt_at LIMIT 20"
  )
    .bind(now, now)
    .all<{ id: string }>()
  const version = META_API_VERSION
  for (const r of rows.results) {
    const leaseUntil = new Date(Date.now() + 120000).toISOString()
    const lease = await env.DB.prepare(
      "UPDATE capi_deliveries SET lease_until = ?, attempts = attempts + 1 WHERE id = ? AND status = 'pending' AND attempts < 5 AND next_attempt_at <= ? AND pixel_id IN (SELECT id FROM capi_pixels WHERE enabled = 1) AND (lease_until IS NULL OR lease_until < ?)"
    )
      .bind(leaseUntil, r.id, now, now)
      .run()
    if (!lease.meta.changes) continue
    const row = await env.DB.prepare(
      "SELECT d.*, p.pixel_id AS target, p.token_ciphertext, p.test_code FROM capi_deliveries d JOIN capi_pixels p ON p.id = d.pixel_id WHERE d.id = ?"
    )
      .bind(r.id)
      .first<{
        payload_ciphertext: string
        target: string
        token_ciphertext: string
        test_code: string | null
        attempts: number
      }>()
    if (!row) continue
    try {
      const token = await decryptSecret(row.token_ciphertext, env)
      const payload = JSON.parse(
        await decryptSecret(row.payload_ciphertext, env)
      ) as CapiPayload
      const response = await fetch(
        `https://graph.facebook.com/${version}/${row.target}/events`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            data: [payload],
            ...(row.test_code ? { test_event_code: row.test_code } : {}),
          }),
          signal: AbortSignal.timeout(20000),
        }
      )
      const result = (await response.json()) as {
        events_received?: number
        error?: { code?: number }
      }
      if (!response.ok || result.error || !result.events_received)
        throw new Error(
          `Meta HTTP ${response.status}, código ${result.error?.code ?? "sem confirmação"}`
        )
      // Drop the encrypted matching data after a successful delivery.
      await env.DB.prepare(
        "UPDATE capi_deliveries SET status = 'sent', sent_at = ?, lease_until = NULL, last_error = NULL, payload_ciphertext = '' WHERE id = ? AND lease_until = ?"
      )
        .bind(new Date().toISOString(), r.id, leaseUntil)
        .run()
    } catch (error) {
      await env.DB.prepare(
        "UPDATE capi_deliveries SET status = ?, next_attempt_at = ?, lease_until = NULL, last_error = ? WHERE id = ? AND lease_until = ?"
      )
        .bind(
          row.attempts >= 5 ? "failed" : "pending",
          new Date(Date.now() + 60000 * 2 ** row.attempts).toISOString(),
          error instanceof Error && error.message.startsWith("Meta HTTP")
            ? error.message
            : "Falha de comunicação com a Meta.",
          r.id,
          leaseUntil
        )
        .run()
    }
  }
}
export const capiRoutes = new Hono<WorkerBindings>()
capiRoutes.get("/", async (c) => {
  c.header("Cache-Control", "no-store")
  const pixels = await c.env.DB.prepare(
    "SELECT p.id, p.name, p.pixel_id, p.enabled, p.value_type, p.ip_rule, p.events_json, p.test_code,(SELECT MAX(e.occurred_at) FROM tracking_events e WHERE e.pixel_id=p.id) AS last_received_at FROM capi_pixels p WHERE p.archived_at IS NULL ORDER BY p.name"
  ).all()
  const deliveries = await c.env.DB.prepare(
    "SELECT d.id, d.pixel_id, p.name, d.event_name, d.status, d.attempts, d.last_error, d.sent_at FROM capi_deliveries d JOIN capi_pixels p ON p.id = d.pixel_id ORDER BY d.next_attempt_at DESC LIMIT 50"
  ).all()
  const [pages, products, adsets, catalog, accounts] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM pixel_pages").all(),
    c.env.DB.prepare("SELECT * FROM pixel_products").all(),
    c.env.DB.prepare("SELECT * FROM pixel_adsets").all(),
    c.env.DB.prepare(
      "SELECT DISTINCT provider,source_id,product_id,product_name FROM sales WHERE product_id IS NOT NULL ORDER BY product_name LIMIT 500"
    ).all(),
    c.env.DB.prepare(
      "SELECT DISTINCT account_id,adset_id,adset_name FROM ad_metrics WHERE adset_id != '' ORDER BY adset_name LIMIT 500"
    ).all(),
  ])
  return c.json({
    pixels: pixels.results,
    deliveries: deliveries.results,
    pages: pages.results,
    products: products.results,
    adsets: adsets.results,
    catalog: catalog.results,
    adsetOptions: accounts.results,
  })
})
capiRoutes.put("/", async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body) return c.json({ error: "JSON inválido." }, 400)
  if (
    typeof body !== "object" ||
    Array.isArray(body) ||
    (body.id !== undefined &&
      (typeof body.id !== "string" || !/^[\w-]{1,100}$/.test(body.id)))
  )
    return c.json({ error: "Dados do pixel inválidos." }, 400)
  const id = typeof body.id === "string" ? body.id : crypto.randomUUID()
  const previous = await c.env.DB.prepare(
    "SELECT pixel_id, token_ciphertext FROM capi_pixels WHERE id = ? AND archived_at IS NULL"
  )
    .bind(id)
    .first<{ pixel_id: string; token_ciphertext: string }>()
  if (body.id && !previous)
    return c.json({ error: "Pixel não encontrado. Atualize a lista." }, 404)
  if (previous && previous.pixel_id !== body.pixelId)
    return c.json(
      {
        error:
          "O ID de um pixel existente não pode ser alterado. Adicione outro pixel.",
      },
      400
    )
  const token = typeof body.token === "string" ? body.token.trim() : ""
  if (
    typeof body.name !== "string" ||
    !body.name.trim() ||
    String(body.name).length > 100 ||
    typeof body.pixelId !== "string" ||
    !/^\d{5,30}$/.test(body.pixelId) ||
    token.length > 2000 ||
    /\s/.test(token) ||
    (!token && !previous) ||
    !["net", "gross", "none"].includes(String(body.valueType)) ||
    !["fallback", "ipv6", "none"].includes(String(body.ipRule)) ||
    !Array.isArray(body.events) ||
    !body.events.length ||
    body.events.some((e) => typeof e !== "string" || !events.includes(e)) ||
    String(body.testCode ?? "").length > 100
  )
    return c.json({ error: "Preencha os dados do pixel corretamente." }, 400)
  const duplicate = await c.env.DB.prepare(
    "SELECT id FROM capi_pixels WHERE pixel_id = ? AND id != ? AND archived_at IS NULL"
  )
    .bind(body.pixelId, id)
    .first()
  if (duplicate)
    return c.json({ error: "Este ID Meta já possui uma configuração." }, 409)
  const pages: PageBinding[] = []
  const products: {
    provider: string
    source_id: string
    product_id: string
  }[] = []
  const adsets: { account_id: string; adset_id: string }[] = []
  try {
    if (body.pages !== undefined) {
      if (!Array.isArray(body.pages) || body.pages.length > 100)
        throw new Error("Informe até 100 páginas.")
      const other = await c.env.DB.prepare(
        "SELECT b.* FROM pixel_pages b JOIN capi_pixels p ON p.id=b.pixel_id WHERE b.pixel_id != ? AND p.archived_at IS NULL"
      )
        .bind(id)
        .all<PageBinding>()
      for (const value of body.pages) {
        if (
          !value ||
          typeof value.url !== "string" ||
          !["exact", "prefix"].includes(value.match_type)
        )
          throw new Error("Vínculo de página inválido.")
        const page = {
          url: normalizePage(value.url),
          match_type: value.match_type,
        } as PageBinding
        if (
          other.results.some((b) => pagesOverlap(b, page)) ||
          pages.some((b) => pagesOverlap(b, page))
        )
          throw new Error(
            "Esta página sobrepõe um vínculo existente. Remova o vínculo anterior antes de transferir."
          )
        pages.push(page)
      }
    }
    if (body.products !== undefined) {
      if (!Array.isArray(body.products) || body.products.length > 100)
        throw new Error("Informe até 100 produtos.")
      for (const value of body.products) {
        if (
          !value ||
          ![
            "hotmart",
            "kiwify",
            "cakto",
            "kirvano",
            "cartpanda",
            "mundpay",
            "generic",
          ].includes(value.provider) ||
          typeof value.source_id !== "string" ||
          typeof value.product_id !== "string" ||
          !value.product_id.trim() ||
          value.product_id.length > 200
        )
          throw new Error("Vínculo de produto inválido.")
        const conflict = await c.env.DB.prepare(
          "SELECT pixel_id FROM pixel_products WHERE provider=? AND source_id=? AND product_id=? AND pixel_id != ?"
        )
          .bind(
            value.provider,
            value.source_id.trim(),
            value.product_id.trim(),
            id
          )
          .first()
        if (conflict)
          throw new Error(
            "Este produto já pertence a outro pixel. Remova o vínculo anterior para transferir."
          )
        products.push({
          provider: value.provider,
          source_id: value.source_id.trim(),
          product_id: value.product_id.trim(),
        })
      }
    }
    if (body.adsets !== undefined) {
      if (!Array.isArray(body.adsets) || body.adsets.length > 100)
        throw new Error("Informe até 100 conjuntos.")
      for (const value of body.adsets) {
        if (
          !value ||
          typeof value.account_id !== "string" ||
          typeof value.adset_id !== "string" ||
          !/^act_\d+$/.test(value.account_id) ||
          !/^\d+$/.test(value.adset_id)
        )
          throw new Error("Conjunto de anúncios inválido.")
        const conflict = await c.env.DB.prepare(
          "SELECT pixel_id FROM pixel_adsets WHERE account_id=? AND adset_id=? AND pixel_id != ?"
        )
          .bind(value.account_id, value.adset_id, id)
          .first()
        if (conflict)
          throw new Error("Este conjunto já está vinculado a outro pixel.")
        adsets.push(value)
      }
    }
  } catch (error) {
    return c.json(
      { error: error instanceof Error ? error.message : "Vínculos inválidos." },
      409
    )
  }
  const statements = [
    c.env.DB.prepare(
      "INSERT INTO capi_pixels (id, name, pixel_id, token_ciphertext, enabled, value_type, ip_rule, events_json, test_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, pixel_id = excluded.pixel_id, token_ciphertext = excluded.token_ciphertext, enabled = excluded.enabled, value_type = excluded.value_type, ip_rule = excluded.ip_rule, events_json = excluded.events_json, test_code = excluded.test_code"
    ).bind(
      id,
      String(body.name).trim(),
      String(body.pixelId),
      token ? await encryptSecret(token, c.env) : previous!.token_ciphertext,
      body.enabled === false ? 0 : 1,
      String(body.valueType),
      String(body.ipRule),
      JSON.stringify([...new Set(body.events as string[])]),
      body.testCode ? String(body.testCode) : null
    ),
  ]
  if (pages.length) {
    const hosts = [
      ...new Set(pages.map((page) => new URL(page.url).host.toLowerCase())),
    ]
    const current = await c.env.DB.prepare(
      "SELECT domains_json FROM tracking_settings WHERE id=1"
    ).first<{ domains_json: string }>()
    if (new Set([...JSON.parse(current!.domains_json), ...hosts]).size > 30)
      return c.json(
        {
          error:
            "A coleta aceita até 30 domínios. Revise as configurações avançadas.",
        },
        400
      )
    statements.push(
      c.env.DB.prepare(
        "UPDATE tracking_settings SET enabled=CASE WHEN domains_json='[]' THEN 1 ELSE enabled END,domains_json=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(tracking_settings.domains_json) UNION SELECT value FROM json_each(?))) WHERE id=1"
      ).bind(JSON.stringify(hosts))
    )
  }
  if (body.pages !== undefined)
    statements.push(
      c.env.DB.prepare("DELETE FROM pixel_pages WHERE pixel_id=?").bind(id),
      ...pages.map((b) =>
        c.env.DB.prepare(
          "INSERT INTO pixel_pages(id,pixel_id,url,match_type) VALUES(?,?,?,?)"
        ).bind(crypto.randomUUID(), id, b.url, b.match_type)
      )
    )
  if (body.products !== undefined)
    statements.push(
      c.env.DB.prepare("DELETE FROM pixel_products WHERE pixel_id=?").bind(id),
      ...products.map((b) =>
        c.env.DB.prepare(
          "INSERT INTO pixel_products(provider,source_id,product_id,pixel_id) VALUES(?,?,?,?)"
        ).bind(b.provider, b.source_id, b.product_id, id)
      )
    )
  if (body.adsets !== undefined)
    statements.push(
      c.env.DB.prepare("DELETE FROM pixel_adsets WHERE pixel_id=?").bind(id),
      ...adsets.map((b) =>
        c.env.DB.prepare(
          "INSERT INTO pixel_adsets(account_id,adset_id,pixel_id) VALUES(?,?,?)"
        ).bind(b.account_id, b.adset_id, id)
      )
    )
  if (body.adsets !== undefined)
    statements.push(
      ...adsets.map((b) =>
        c.env.DB.prepare(
          "UPDATE ad_metrics SET pixel_id=? WHERE account_id=? AND adset_id=? AND pixel_id IS NULL"
        ).bind(id, b.account_id, b.adset_id)
      )
    )
  await c.env.DB.batch(statements)
  return c.json({ saved: true, id })
})
capiRoutes.get("/:id/collection", async (c) => {
  c.header("Cache-Control", "no-store")
  const id = c.req.param("id")
  const pixel = await c.env.DB.prepare(
    "SELECT enabled FROM capi_pixels WHERE id=? AND archived_at IS NULL"
  )
    .bind(id)
    .first<{ enabled: number }>()
  if (!pixel) return c.json({ error: "Pixel não encontrado." }, 404)
  const settings = await c.env.DB.prepare(
    "SELECT enabled,domains_json FROM tracking_settings WHERE id=1"
  ).first<{ enabled: number; domains_json: string }>()
  const pages = await c.env.DB.prepare(
    "SELECT url,match_type FROM pixel_pages WHERE pixel_id=?"
  )
    .bind(id)
    .all<PageBinding>()
  const since = new Date(Date.now() - 7 * 86400000).toISOString()
  const queries = pages.results.map((page) => {
    const prefix = page.url.replace(/\/$/, "")
    return c.env.DB.prepare(
      "SELECT MAX(occurred_at) AS last_received_at FROM tracking_events WHERE pixel_id=? AND type='page_view' AND occurred_at>=? AND (url=? OR (?='prefix' AND (url=? OR substr(url,1,length(?)+1)=?||'/')))"
    ).bind(id, since, page.url, page.match_type, prefix, prefix, prefix)
  })
  const results = queries.length
    ? await c.env.DB.batch<{ last_received_at: string | null }>(queries)
    : []
  const domains = JSON.parse(settings!.domains_json) as string[]
  return c.json({
    enabled: Boolean(settings!.enabled && pixel.enabled),
    pages: pages.results.map((page, i) => ({
      ...page,
      authorized: domains.includes(new URL(page.url).host.toLowerCase()),
      last_received_at: results[i].results[0]?.last_received_at ?? null,
    })),
  })
})
capiRoutes.delete("/:id", async (c) => {
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE capi_pixels SET enabled=0, archived_at=? WHERE id=?"
    ).bind(new Date().toISOString(), c.req.param("id")),
    ...["pixel_pages", "pixel_products", "pixel_adsets"].map((t) =>
      c.env.DB.prepare(`DELETE FROM ${t} WHERE pixel_id=?`).bind(
        c.req.param("id")
      )
    ),
  ])
  return c.json({ removed: true })
})
capiRoutes.post("/retry", async (c) => {
  const body = await c.req
    .json<{ id?: string; pixelId?: string }>()
    .catch(() => null)
  if (!body?.id || !body.pixelId)
    return c.json({ error: "Selecione um evento e seu pixel." }, 400)
  const result = await c.env.DB.prepare(
    "UPDATE capi_deliveries SET status='pending',attempts=0,next_attempt_at=?,lease_until=NULL WHERE id=? AND pixel_id=? AND status='failed' AND pixel_id IN (SELECT id FROM capi_pixels WHERE enabled=1 AND archived_at IS NULL)"
  )
    .bind(new Date().toISOString(), body.id, body.pixelId)
    .run()
  if (!result.meta.changes)
    return c.json({ error: "Evento indisponível ou pixel pausado." }, 409)
  return c.json({ queued: true })
})

capiRoutes.get("/:id/events", async (c) => {
  const id = c.req.param("id")
  const pixel = await c.env.DB.prepare(
    "SELECT id FROM capi_pixels WHERE id=? AND archived_at IS NULL"
  )
    .bind(id)
    .first()
  if (!pixel) return c.json({ error: "Pixel não encontrado." }, 404)
  const [received, deliveries] = await Promise.all([
    c.env.DB.prepare(
      "SELECT event_id,type,occurred_at,url FROM tracking_events WHERE pixel_id=? ORDER BY occurred_at DESC LIMIT 50"
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      "SELECT id,pixel_id,event_name,status,attempts,last_error,sent_at FROM capi_deliveries WHERE pixel_id=? ORDER BY COALESCE(sent_at,next_attempt_at) DESC LIMIT 50"
    )
      .bind(id)
      .all(),
  ])
  c.header("Cache-Control", "no-store")
  return c.json({ received: received.results, deliveries: deliveries.results })
})
