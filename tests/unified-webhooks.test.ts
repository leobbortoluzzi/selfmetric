import { env } from "cloudflare:workers"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ensureDatabaseSchema } from "../worker/database"
import { webhookRoutes } from "../worker/routes/webhooks"
import {
  consumeWebhook,
  createConnection,
  connectionView,
  recoverWebhooks,
} from "../worker/webhook-connections"
import {
  defaultWebhookConfig,
  mapWebhook,
  pathValue,
  validateWebhookConfig,
  type WebhookConfig,
  type WebhookProvider,
} from "../src/lib/webhook-config"
import { decryptSecret, encryptSecret } from "../worker/secure-store"
import worker from "../worker/index"
const runtime = env as Env
const call = (
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {}
) =>
  webhookRoutes.fetch(
    new Request(`https://app.example${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    runtime
  )
async function make(provider: WebhookProvider = "kiwify") {
  const connection = await createConnection(runtime, {
    name: "Loja teste",
    provider,
    platform_name: "Checkout próprio",
  })
  return connectionView(runtime, connection, "https://app.example")
}
const paid = {
  order_id: "order-1",
  webhook_event_type: "order_approved",
  order_status: "paid",
  approved_date: "2026-09-30 12:00",
  updated_at: "2026-09-30 12:00",
  Product: { product_id: "prod-1", product_name: "Curso" },
  Commissions: {
    currency: "BRL",
    charge_amount: "19700",
    my_commission: "17000",
  },
  Customer: { email: "buyer@example.test" },
}
const customConfig: WebhookConfig = {
  fields: {
    orderId: { path: "order.id" },
    event: { path: "type" },
    gross: { path: "order.total", unit: "decimal" },
    currency: { path: "", constant: "BRL" },
    purchaseDate: { path: "order.date" },
  },
  collectionPath: "",
  timezone: "America/Sao_Paulo",
  rules: [
    { value: "paid", action: "approved" },
    { value: "refund", action: "refunded" },
  ],
}
async function activate(id: string, extra: Record<string, unknown> = {}) {
  return call(`/api/webhook-connections/${id}`, "PUT", {
    activate: true,
    ...extra,
  })
}
async function deliver(url: string, body: unknown) {
  const response = await call(new URL(url).pathname, "POST", body)
  expect(response.status).toBe(200)
  const result = (await response.json()) as { delivery_id: string }
  await consumeWebhook(runtime, result.delivery_id)
  return result.delivery_id
}
beforeEach(async () => {
  vi.restoreAllMocks()
  await ensureDatabaseSchema(runtime.DB)
  await runtime.DB.batch(
    [
      "webhook_samples",
      "webhook_sessions",
      "webhook_deliveries",
      "webhook_versions",
      "webhook_connections",
      "webhook_origins",
      "capi_deliveries",
      "capi_pixels",
      "sales",
      "webhook_events",
      "tracking_visits",
    ].map((table) => runtime.DB.prepare(`DELETE FROM ${table}`))
  )
  vi.spyOn(runtime.SYNC_QUEUE, "send").mockResolvedValue(undefined)
})
describe("legacy workspace upgrade", () => {
  it("applies a later refund to the original order when the connection uses the historical origin", async () => {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "DELETE FROM d1_migrations WHERE name = '0008_legacy_integrations.sql'"
      ),
      runtime.DB.prepare(
        "INSERT INTO sales (provider, external_id, status, amount_minor, amount_brl, occurred_at, attribution_date, last_event_at) VALUES ('kiwify', 'order-1', 'approved', 17000, 170, '2026-09-30T15:00:00Z', '2026-09-30', '2026-09-30T15:00:00Z')"
      ),
    ])
    await ensureDatabaseSchema(runtime.DB)
    const connection = await make()
    expect(
      (await activate(connection.id, { source_id: "legacy-kiwify" })).status
    ).toBe(200)
    await deliver(connection.url, {
      ...paid,
      order_status: "refunded",
      webhook_event_type: "order_refunded",
      updated_at: "2026-10-02 12:00",
    })
    const { results } = await runtime.DB.prepare(
      "SELECT source_id, status FROM sales WHERE provider = 'kiwify' AND external_id = 'order-1'"
    ).all()
    expect(results).toEqual([
      { source_id: "legacy-kiwify", status: "refunded" },
    ])
  })

  it("reuses the original vault ciphertext and leaves already assigned accounts untouched", async () => {
    const cipher = await encryptSecret("test-meta-token", runtime)
    await runtime.DB.batch([
      runtime.DB.prepare(
        "DELETE FROM d1_migrations WHERE name = '0008_legacy_integrations.sql'"
      ),
      runtime.DB.prepare(
        "INSERT INTO integrations (provider, access_token_ciphertext) VALUES ('meta', ?)"
      ).bind(cipher),
      runtime.DB.prepare(
        "INSERT INTO meta_connections (id,name,token_ciphertext,checked_at) VALUES ('new','Nova',?,'2026-09-30')"
      ).bind(cipher),
      runtime.DB.prepare(
        "INSERT INTO ad_accounts (id,name,currency,timezone_name,meta_connection_id) VALUES ('act_1','Antiga','BRL','America/Sao_Paulo',NULL), ('act_2','Atual','BRL','America/Sao_Paulo','new')"
      ),
    ])
    await ensureDatabaseSchema(runtime.DB)
    const migrated = await runtime.DB.prepare(
      "SELECT token_ciphertext, accounts_json FROM meta_connections WHERE id = 'legacy-meta'"
    ).first<{ token_ciphertext: string; accounts_json: string }>()
    expect(JSON.parse(migrated!.accounts_json)).toEqual([
      { id: "act_1", name: "Antiga" },
    ])
    expect(await decryptSecret(migrated!.token_ciphertext, runtime)).toBe(
      "test-meta-token"
    )
    const { results } = await runtime.DB.prepare(
      "SELECT id, meta_connection_id FROM ad_accounts ORDER BY id"
    ).all()
    expect(results).toEqual([
      { id: "act_1", meta_connection_id: "legacy-meta" },
      { id: "act_2", meta_connection_id: "new" },
    ])
  })
})

describe("documented webhook mappings", () => {
  it("maps Kiwify cents and São Paulo local dates", () => {
    expect(mapWebhook(defaultWebhookConfig("kiwify"), paid)[0]).toMatchObject({
      action: "approved",
      errors: [],
      body: {
        transaction: "order-1",
        amount_in_cents: 17000,
        gross_minor: 19700,
        created_at: "2026-09-30T15:00:00.000Z",
      },
    })
  })
  it("keeps Hotmart gross and producer commission currencies independent", () => {
    const payload = {
      event: "PURCHASE_APPROVED",
      id: "ev-1",
      creation_date: 1790780400000,
      data: {
        purchase: {
          transaction: "hot-1",
          approved_date: 1790780400000,
          full_price: { value: 100, currency_value: "USD" },
        },
        commissions: [
          { source: "PRODUCER", value: 420, currency_value: "BRL" },
        ],
      },
    }
    expect(
      mapWebhook(defaultWebhookConfig("hotmart"), payload)[0].body
    ).toMatchObject({
      amount_in_cents: 42000,
      currency: "BRL",
      gross_minor: 10000,
      gross_currency: "USD",
    })
  })
  it("maps Kirvano localized money and sale_id", () => {
    expect(
      mapWebhook(defaultWebhookConfig("kirvano"), {
        event: "SALE_APPROVED",
        sale_id: "sale-1",
        checkout_id: "other",
        total_price: "R$ 169,80",
        created_at: "2026-09-30 12:00:00",
        products: [{ id: "prod", name: "Produto" }],
      })[0].body
    ).toMatchObject({
      transaction: "sale-1",
      gross_minor: 16980,
      net_explicit: false,
    })
  })
  it("maps every Cakto v2 order and role-filtered commissions", () => {
    const events = mapWebhook(defaultWebhookConfig("cakto"), {
      event: "purchase_approved",
      data: [
        {
          id: "main",
          amount: 197,
          commissions: [{ type: "producer", totalAmount: 170 }],
          offer: { currency: "BRL" },
          paidAt: "2026-09-30T15:00:00Z",
        },
        {
          id: "bump",
          amount: 27,
          offer: { currency: "BRL" },
          paidAt: "2026-09-30T15:00:00Z",
        },
      ],
    })
    expect(events).toHaveLength(2)
    expect(events[0].body).toMatchObject({
      transaction: "main",
      amount_in_cents: 17000,
      gross_minor: 19700,
    })
    expect(events[1].body).toMatchObject({
      transaction: "bump",
      amount_in_cents: 2700,
    })
  })
  it("maps Mundpay cents and never invents Cartpanda order fields", () => {
    expect(
      mapWebhook(defaultWebhookConfig("mundpay"), {
        event: "paid",
        data: {
          transaction_id: "mund-1",
          amount: 19700,
          currency: "BRL",
          created_at: "2026-09-30T15:00:00Z",
        },
      })[0].body?.gross_minor
    ).toBe(19700)
    expect(
      mapWebhook(defaultWebhookConfig("cartpanda"), { event: "order.paid" })[0]
        .errors
    ).toContain("Identificador do pedido ausente.")
  })
  it("rejects partial refunds and ignores refund requests and subscription cancellation", () => {
    expect(
      mapWebhook(defaultWebhookConfig("hotmart"), {
        event: "PURCHASE_REFUNDED",
        data: { purchase: { status: "PARTIALLY_REFUNDED" } },
      })[0].action
    ).toBe("unsupported")
    for (const event of ["refund_requested", "subscription_canceled"])
      expect(
        mapWebhook(defaultWebhookConfig("cakto"), {
          event,
          data: { id: "order" },
        })[0]
      ).toMatchObject({ action: "ignored", errors: [] })
  })
  it("uses explicit custom routing, constants and per-event field overrides", () => {
    const config = structuredClone(customConfig)
    config.rules[1].fields = { orderId: { path: "refund.order" } }
    expect(
      mapWebhook(config, { type: "refund", refund: { order: "old" } })[0].body
        ?.transaction
    ).toBe("old")
    expect(
      mapWebhook(config, {
        type: "new-unknown",
        order: { id: "1", total: 100 },
      })[0].action
    ).toBe("unsupported")
  })
  it("rejects invalid money, dates, duplicate routing and unsafe paths", () => {
    expect(pathValue({}, "constructor.prototype")).toBeUndefined()
    expect(
      mapWebhook(customConfig, {
        type: "paid",
        order: { id: "1", total: "no" },
      })[0].errors
    ).not.toHaveLength(0)
    expect(
      mapWebhook(customConfig, {
        type: "paid",
        order: { id: "1", total: 10, date: "2026-09-30" },
      })[0].errors
    ).not.toHaveLength(0)
    expect(() =>
      validateWebhookConfig({
        ...customConfig,
        rules: [...customConfig.rules, customConfig.rules[0]],
      })
    ).toThrow()
  })
})
describe("webhook lifecycle and durable ingestion", () => {
  it("creates unique draft URLs and rejects production before activation", async () => {
    const a = await make(),
      b = await make()
    expect(a.url).not.toBe(b.url)
    expect(a.status).toBe("draft")
    expect((await call(new URL(a.url).pathname, "POST", paid)).status).toBe(409)
    const list = await call("/api/webhook-connections")
    expect(await list.text()).not.toContain("ciphertext")
  })
  it("isolates test captures, bounds them to ten, and expires/stops sessions", async () => {
    const connection = await make()
    const response = await call(
      `/api/webhook-connections/${connection.id}/listen`,
      "POST"
    )
    const session = (await response.json()) as { url: string; id: string }
    for (let i = 0; i < 12; i++)
      expect(
        (await call(new URL(session.url).pathname, "POST", paid)).status
      ).toBe(200)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT count(*) AS n FROM webhook_samples"
        ).first()
      )?.n
    ).toBe(10)
    expect(
      (await runtime.DB.prepare("SELECT count(*) AS n FROM sales").first())?.n
    ).toBe(0)
    expect(runtime.SYNC_QUEUE.send).not.toHaveBeenCalled()
    const sample = await runtime.DB.prepare(
      "SELECT payload_ciphertext FROM webhook_samples LIMIT 1"
    ).first<{ payload_ciphertext: string }>()
    expect(sample?.payload_ciphertext).not.toContain("buyer@example.test")
    await call(`/api/webhook-connections/${connection.id}/listen`, "DELETE")
    expect(
      (await call(new URL(session.url).pathname, "POST", paid)).status
    ).toBe(410)
  })
  it("requires a captured valid custom sample for activation", async () => {
    const connection = await make("generic")
    expect(
      (await activate(connection.id, { config: customConfig })).status
    ).toBe(400)
    const response = await call(
      `/api/webhook-connections/${connection.id}/listen`,
      "POST"
    )
    const session = (await response.json()) as { url: string }
    await call(new URL(session.url).pathname, "POST", {
      type: "paid",
      order: { id: "custom-1", total: 100, date: "2026-09-30T15:00:00Z" },
    })
    const captureResponse = await call(
      `/api/webhook-connections/${connection.id}/samples`
    )
    const capture = (await captureResponse.json()) as {
      samples: { id: string }[]
    }
    await call(new URL(session.url).pathname, "POST", { type: "unknown" })
    expect(
      (
        await activate(connection.id, {
          config: customConfig,
          sample_id: capture.samples[0].id,
        })
      ).status
    ).toBe(200)
  })
  it("deduplicates deliveries and shares orders only within the same origin", async () => {
    await runtime.DB.prepare(
      "INSERT INTO capi_pixels(id,name,pixel_id,token_ciphertext,events_json,ip_rule) VALUES ('pixel-test','Pixel','123456789',?,'[\"Purchase\"]','none')"
    )
      .bind(await encryptSecret("pixel-token-test", runtime))
      .run()
    const a = await make(),
      b = await make(),
      c = await make()
    expect((await activate(a.id)).status).toBe(200)
    expect((await activate(b.id, { source_id: a.source_id })).status).toBe(200)
    await activate(c.id)
    await runtime.DB.batch(
      [a.source_id, c.source_id].map((source) =>
        runtime.DB.prepare(
          "INSERT INTO pixel_products(provider,source_id,product_id,pixel_id) VALUES('kiwify',?,'prod-1','pixel-test')"
        ).bind(source)
      )
    )
    await deliver(a.url, paid)
    await deliver(a.url, paid)
    await deliver(b.url, paid)
    await deliver(c.url, paid)
    expect(
      (await runtime.DB.prepare("SELECT count(*) AS n FROM sales").first())?.n
    ).toBe(2)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT SUM(amount_minor) AS total FROM sales"
        ).first()
      )?.total
    ).toBe(34000)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT count(*) AS n FROM capi_deliveries"
        ).first()
      )?.n
    ).toBe(2)
  })
  it("expires captures and rejects cross-platform origins without mutating production", async () => {
    const first = await make("generic")
    const other = await createConnection(runtime, {
      name: "Outra loja",
      provider: "generic",
      platform_name: "Outra plataforma",
    })
    expect(
      (
        await call(`/api/webhook-connections/${other.id}`, "PUT", {
          source_id: first.source_id,
        })
      ).status
    ).toBe(400)
    const response = await call(
      `/api/webhook-connections/${first.id}/listen`,
      "POST"
    )
    const session = (await response.json()) as { url: string; id: string }
    await runtime.DB.prepare(
      "UPDATE webhook_sessions SET expires_at='2000-01-01' WHERE id=?"
    )
      .bind(session.id)
      .run()
    expect(
      (await call(new URL(session.url).pathname, "POST", paid)).status
    ).toBe(410)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT count(*) AS n FROM webhook_samples"
        ).first()
      )?.n
    ).toBe(0)
  })
  it("preserves price/product on sparse refunds and rejects older approval", async () => {
    const c = await make()
    await activate(c.id)
    await deliver(c.url, paid)
    await deliver(c.url, {
      order_id: paid.order_id,
      webhook_event_type: "order_refunded",
      Product: { product_name: null },
      updated_at: "2026-10-01 12:00",
    })
    await deliver(c.url, paid)
    expect(
      await runtime.DB.prepare(
        "SELECT status,amount_minor,product_name FROM sales"
      ).first()
    ).toMatchObject({
      status: "refunded",
      amount_minor: 17000,
      product_name: "Curso",
    })
  })
  it("keeps the captured version immutable while a draft changes", async () => {
    const c = await make()
    await activate(c.id)
    const response = await call(new URL(c.url).pathname, "POST", paid)
    const received = (await response.json()) as { delivery_id: string }
    const config = defaultWebhookConfig("kiwify")
    config.fields.amount = { path: "", constant: "1", unit: "minor" }
    await activate(c.id, { config })
    await consumeWebhook(runtime, received.delivery_id)
    expect(
      (await runtime.DB.prepare("SELECT amount_minor FROM sales").first())
        ?.amount_minor
    ).toBe(17000)
  })
  it("persists before acknowledging even when queue dispatch fails; cron recovers", async () => {
    const c = await make()
    await activate(c.id)
    vi.mocked(runtime.SYNC_QUEUE.send).mockRejectedValueOnce(
      new Error("queue unavailable")
    )
    const response = await call(new URL(c.url).pathname, "POST", paid)
    expect(response.status).toBe(200)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT status FROM webhook_deliveries"
        ).first()
      )?.status
    ).toBe("pending")
    await runtime.DB.prepare(
      "UPDATE webhook_deliveries SET updated_at='2000-01-01'"
    ).run()
    await recoverWebhooks(runtime)
    expect(runtime.SYNC_QUEUE.send).toHaveBeenCalledTimes(2)
  })
  it("processes Cakto batches in bounded chunks without losing orders sharing event id", async () => {
    const c = await make("cakto")
    await activate(c.id)
    const body = {
      event: "purchase_approved",
      data: Array.from({ length: 12 }, (_, i) => ({
        id: `order-${i}`,
        amount: 10,
        paidAt: "2026-09-30T15:00:00Z",
      })),
    }
    const id = await deliver(c.url, body)
    expect(
      (await runtime.DB.prepare("SELECT count(*) AS n FROM sales").first())?.n
    ).toBe(10)
    await consumeWebhook(runtime, id)
    expect(
      (await runtime.DB.prepare("SELECT count(*) AS n FROM sales").first())?.n
    ).toBe(12)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT status FROM webhook_deliveries"
        ).first()
      )?.status
    ).toBe("processed")
  })
  it("records unsupported events and retries failed mapping after correction", async () => {
    const c = await make()
    await activate(c.id)
    await deliver(c.url, { ...paid, webhook_event_type: "unknown" })
    expect(
      (
        await runtime.DB.prepare(
          "SELECT status FROM webhook_deliveries"
        ).first()
      )?.status
    ).toBe("unsupported")
    const config = defaultWebhookConfig("kiwify")
    config.fields.orderId = { path: "absent" }
    await activate(c.id, { config })
    const id = await deliver(c.url, paid)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT status FROM webhook_deliveries WHERE id=?"
        )
          .bind(id)
          .first()
      )?.status
    ).toBe("failed")
    await activate(c.id, { config: defaultWebhookConfig("kiwify") })
    expect(
      (
        await call(
          `/api/webhook-connections/${c.id}/events/${id}/retry`,
          "POST"
        )
      ).status
    ).toBe(200)
    await consumeWebhook(runtime, id)
    expect(
      (await runtime.DB.prepare("SELECT count(*) AS n FROM sales").first())?.n
    ).toBe(1)
  })
  it("pauses and deletes receivers without deleting existing sales", async () => {
    const c = await make()
    await activate(c.id)
    await deliver(c.url, paid)
    await call(`/api/webhook-connections/${c.id}`, "PUT", { status: "paused" })
    expect((await call(new URL(c.url).pathname, "POST", paid)).status).toBe(409)
    await call(`/api/webhook-connections/${c.id}`, "DELETE")
    expect((await call(new URL(c.url).pathname, "POST", paid)).status).toBe(404)
    expect(
      (await runtime.DB.prepare("SELECT count(*) AS n FROM sales").first())?.n
    ).toBe(1)
  })
  it("rejects cross-origin management, unknown secrets, and oversized or invalid JSON", async () => {
    expect(
      (
        await call(
          "/api/webhook-connections",
          "POST",
          { name: "x", provider: "kiwify" },
          { Origin: "https://evil.example" }
        )
      ).status
    ).toBe(403)
    expect(
      (await call(`/api/webhooks/receive/${"a".repeat(43)}`, "POST", {})).status
    ).toBe(404)
    const c = await make()
    expect(
      (
        await call(new URL(c.url).pathname, "POST", {
          huge: "x".repeat(262144),
        })
      ).status
    ).toBe(413)
    expect(
      (
        await worker.fetch(
          new Request("https://app.example/api/webhook-connections"),
          runtime
        )
      ).status
    ).toBeGreaterThanOrEqual(401)
  })
  it("verifies Hotmart HOTTOK and Cakto signature before durable receipt", async () => {
    const hot = await make("hotmart")
    await activate(hot.id, { auth_mode: "hotmart", secret: "secret-test" })
    expect((await call(new URL(hot.url).pathname, "POST", {})).status).toBe(401)
    expect(
      (
        await call(
          new URL(hot.url).pathname,
          "POST",
          {},
          { "X-HOTMART-HOTTOK": "secret-test" }
        )
      ).status
    ).toBe(200)
    const cakto = await make("cakto")
    await activate(cakto.id, { auth_mode: "cakto", secret: "cakto-secret" })
    const body = {
      secret: "cakto-secret",
      event: "purchase_approved",
      data: { id: "1", amount: 10 },
    }
    expect((await call(new URL(cakto.url).pathname, "POST", body)).status).toBe(
      200
    )
    expect(
      (
        await call(new URL(cakto.url).pathname, "POST", body, {
          "X-Cakto-Signature": "v1=bad",
          "X-Cakto-Timestamp": String(Math.floor(Date.now() / 1000)),
        })
      ).status
    ).toBe(401)
    const timestamp = String(Math.floor(Date.now() / 1000))
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode("cakto-secret"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    )
    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${timestamp}.${JSON.stringify(body)}`)
    )
    const hex = Array.from(new Uint8Array(signature), (b) =>
      b.toString(16).padStart(2, "0")
    ).join("")
    expect(
      (
        await call(new URL(cakto.url).pathname, "POST", body, {
          "X-Cakto-Signature": `v1=${hex}`,
          "X-Cakto-Timestamp": timestamp,
        })
      ).status
    ).toBe(200)
    const encrypted = await encryptSecret("test", runtime)
    expect(await decryptSecret(encrypted, runtime)).toBe("test")
  })
})
