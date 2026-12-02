import { env } from "cloudflare:workers"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ensureDatabaseSchema } from "../worker/database"
import {
  collectorRoutes,
  reportRoutes,
  recoverAttribution,
  scheduledTracking,
} from "../worker/tracking"
import { adaptGateway } from "../worker/sale-enrichment"
import { ingestSale } from "../worker/webhooks"
import {
  capiRoutes,
  enqueueCapi,
  flushCapi,
  hashCapiIdentifier,
} from "../worker/capi"
import worker from "../worker/index"

const runtime = env as Env
beforeEach(async () => {
  await ensureDatabaseSchema(runtime.DB)
  await runtime.DB.batch(
    [
      "capi_deliveries",
      "capi_pixels",
      "tracking_events",
      "tracking_visits",
      "sales",
      "webhook_events",
      "ad_metrics",
      "ad_accounts",
    ].map((t) => runtime.DB.prepare(`DELETE FROM ${t}`))
  )
  await runtime.DB.prepare(
    "UPDATE tracking_settings SET enabled = 1, domains_json = '[\"landing.example\"]', window_days = 30, model = 'last', auto_sync = 0 WHERE id = 1"
  ).run()
  vi.restoreAllMocks()
})
function visit(id: string, date: string, campaign: string) {
  return runtime.DB.prepare(
    "INSERT INTO tracking_visits (event_id, visitor_id, session_id, occurred_at, url, utms_json) VALUES (?, 'visitor-123', 'session-123', ?, 'https://landing.example/', ?)"
  ).bind(
    id,
    date,
    JSON.stringify({ utm_campaign: campaign, utm_content: "Anúncio|333333" })
  )
}
describe("tracking and attribution", () => {
  it("rejects unconfigured origins and supports CORS preflight", async () => {
    const forbidden = await collectorRoutes.fetch(
      new Request("https://app.example/config", {
        headers: { Origin: "https://evil.example" },
      }),
      runtime
    )
    expect(forbidden.status).toBe(403)
    const allowed = await collectorRoutes.fetch(
      new Request("https://app.example/collect", {
        method: "OPTIONS",
        headers: { Origin: "https://landing.example" },
      }),
      runtime
    )
    expect(allowed.status).toBe(204)
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://landing.example"
    )
  })
  it("deduplicates events, strips arbitrary URL query data and rejects mismatching URLs", async () => {
    const body = {
      type: "page_view",
      eventId: "event-123",
      visitorId: "visitor-123",
      sessionId: "session-123",
      url: "https://landing.example/path?email=private@example.com",
      utms: { utm_campaign: "Campanha|111111", email: "private@example.com" },
    }
    const send = (b: unknown) =>
      collectorRoutes.fetch(
        new Request("https://app.example/collect", {
          method: "POST",
          headers: {
            Origin: "https://landing.example",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(b),
        }),
        runtime
      )
    expect((await send(body)).status).toBe(200)
    expect(
      ((await (await send(body)).json()) as { duplicate: boolean }).duplicate
    ).toBe(true)
    const event = await runtime.DB.prepare(
      "SELECT * FROM tracking_events"
    ).first<{ url: string; utms_json: string }>()
    expect(event?.url).toBe("https://landing.example/path")
    expect(event?.utms_json).not.toContain("private")
    expect(
      (
        await send({
          ...body,
          eventId: "event-456",
          url: "https://evil.example",
        })
      ).status
    ).toBe(400)
  })
  it("recovers first/last click only before the purchase and inside the attribution window", async () => {
    await runtime.DB.batch([
      visit("early", "2026-09-01T12:00:00.000Z", "Primeira|111111"),
      visit("last", "2026-09-10T12:00:00.000Z", "Última|222222"),
      visit("future", "2026-09-25T12:00:00.000Z", "Futura|444444"),
    ])
    expect(
      (
        await recoverAttribution(
          runtime.DB,
          "visitor-123",
          "2026-09-20T12:00:00.000Z"
        )
      )?.utms_json
    ).toContain("Última")
    await runtime.DB.prepare(
      "UPDATE tracking_settings SET model = 'first' WHERE id = 1"
    ).run()
    expect(
      (
        await recoverAttribution(
          runtime.DB,
          "visitor-123",
          "2026-09-20T12:00:00.000Z"
        )
      )?.utms_json
    ).toContain("Primeira")
    expect(
      await recoverAttribution(
        runtime.DB,
        "visitor-123",
        "2026-11-20T12:00:00.000Z"
      )
    ).toBeNull()
  })
  it("enriches gateway sales while preserving refunds against delayed approvals", async () => {
    await runtime.DB.batch([
      visit("visit-1", "2026-09-10T12:00:00.000Z", "Campanha|111111"),
      runtime.DB.prepare(
        "INSERT INTO ad_accounts (id,name,currency,timezone_name) VALUES ('act_1','Conta','BRL','America/Sao_Paulo')"
      ),
      runtime.DB.prepare(
        "INSERT INTO ad_metrics (account_id,date,campaign_id,campaign_name,adset_id,ad_id,spend_brl) VALUES ('act_1','2026-09-20','111111','Campanha','222222','333333',20)"
      ),
    ])
    const body = adaptGateway("cakto", {
      event: "purchase_approved",
      data: {
        id: "order-1",
        amount: 120,
        commission: 100,
        createdAt: "2026-09-20T12:00:00Z",
        paymentMethod: "credit_card",
        tracking: { rt_vid: "visitor-123" },
      },
    })!
    await ingestSale(runtime, "cakto", body)
    const sale = await runtime.DB.prepare(
      "SELECT * FROM sales WHERE external_id = 'order-1'"
    ).first()
    expect(sale).toMatchObject({
      provider: "cakto",
      status: "approved",
      amount_minor: 10000,
      gross_minor: 12000,
      gross_brl: 120,
      payment_method: "credit_card",
      campaign_id: "111111",
      account_id: "act_1",
    })
    await ingestSale(runtime, "cakto", {
      ...body,
      status: "refunded",
      event_id: "refund",
    })
    await ingestSale(runtime, "cakto", { ...body, event_id: "delayed" })
    expect(
      (await runtime.DB.prepare("SELECT status FROM sales").first())?.status
    ).toBe("refunded")
  })
  it("keeps Hotmart gross and commission currencies separate and preserves explicit net on reconciliation", async () => {
    const body = {
      event: "PURCHASE_APPROVED",
      data: {
        commissions: [{ source: "PRODUCER", value: 80, currency_value: "BRL" }],
        purchase: {
          transaction: "hotmart-currency",
          approved_date: "2026-09-20T12:00:00Z",
          full_price: { value: 20, currency_value: "USD" },
        },
      },
    }
    await runtime.DB.prepare(
      "INSERT OR REPLACE INTO fx_rates (currency,date,selling_rate) VALUES ('USD','2026-09-20',5)"
    ).run()
    await ingestSale(runtime, "hotmart", body)
    expect(
      await runtime.DB.prepare(
        "SELECT * FROM sales WHERE external_id = 'hotmart-currency'"
      ).first()
    ).toMatchObject({
      amount_minor: 8000,
      currency: "BRL",
      amount_brl: 80,
      gross_minor: 2000,
      gross_currency: "USD",
      gross_brl: 100,
    })
    await ingestSale(runtime, "hotmart", {
      event_id: "reconcile",
      status: "approved",
      transaction: "hotmart-currency",
      price: { value: 20, currency_value: "USD" },
      created_at: "2026-09-20T12:00:00Z",
      updated_at: "2026-09-21T12:00:00Z",
    })
    expect(
      await runtime.DB.prepare(
        "SELECT amount_minor, currency FROM sales WHERE external_id = 'hotmart-currency'"
      ).first()
    ).toMatchObject({ amount_minor: 8000, currency: "BRL" })
  })
  it("normalizes documented Cakto commissions and Kirvano currency/timestamps", () => {
    expect(
      adaptGateway("cakto", {
        event: "purchase_approved",
        data: {
          id: "c1",
          amount: 5.55,
          commissions: [{ type: "producer", totalAmount: 3.06 }],
          fees: 2.49,
        },
      })
    ).toMatchObject({ amount_in_cents: 306, gross_minor: 555 })
    expect(
      adaptGateway("cakto", {
        event: "pix_gerado",
        data: { id: "c1", amount: 10 },
      })
    ).toMatchObject({ status: "pending" })
    expect(
      adaptGateway("kirvano", {
        event: "SUBSCRIPTION_RENEWED",
        status: "APPROVED",
        sale_id: "k2",
        total_price: "R$ 1.169,80",
        created_at: "2026-09-20 16:40:19",
        utm: { utm_campaign: "Campanha|111111" },
      })
    ).toMatchObject({
      amount_in_cents: 116980,
      created_at: "2026-09-20T16:40:19-03:00",
      tracking: { utm_campaign: "Campanha|111111" },
    })
  })
  it("does not renew the attribution window when an old click returns", async () => {
    await runtime.DB.prepare(
      "INSERT INTO tracking_visits (event_id,visitor_id,session_id,occurred_at,attributed_at,url,utms_json) VALUES ('return','visitor-123','session-123','2026-09-20T12:00:00Z','2026-08-01T12:00:00Z','https://landing.example/','{}')"
    ).run()
    expect(
      await recoverAttribution(
        runtime.DB,
        "visitor-123",
        "2026-09-21T12:00:00Z"
      )
    ).toBeNull()
  })
  it("accepts same-origin config requests with a validated referrer", async () => {
    const response = await collectorRoutes.fetch(
      new Request("https://landing.example/config", {
        headers: { Referer: "https://landing.example/page" },
      }),
      runtime
    )
    expect(response.status).toBe(200)
  })
  it("preserves zero commissions and normalizes Kirvano/refused/generic orders", () => {
    expect(
      adaptGateway("kirvano", {
        event: "SALE_APPROVED",
        sale_id: "k1",
        total_price: 150,
        producer_commission: 0,
      })
    ).toMatchObject({
      amount_in_cents: 0,
      gross_minor: 15000,
      status: "approved",
    })
    expect(
      adaptGateway("generic", {
        order_id: "g1",
        status: "declined",
        amount: 50,
      })
    ).toMatchObject({ status: "refused", amount_in_cents: 5000 })
    expect(
      adaptGateway("cakto", { event: "unknown", data: { id: "1" } })
    ).toBeNull()
  })
  it("preserves monetary and product details on partial refunds and gross-only retries", async () => {
    await ingestSale(
      runtime,
      "generic",
      adaptGateway("generic", {
        order_id: "partial-order",
        status: "paid",
        amount: 100,
        net: 80,
        product_name: "Curso",
        created_at: "2026-09-20",
      })
    )
    await ingestSale(
      runtime,
      "generic",
      adaptGateway("generic", {
        order_id: "partial-order",
        status: "paid",
        amount: 100,
      })
    )
    expect(
      (
        await runtime.DB.prepare(
          "SELECT amount_minor FROM sales WHERE external_id = 'partial-order'"
        ).first()
      )?.amount_minor
    ).toBe(8000)
    await ingestSale(
      runtime,
      "generic",
      adaptGateway("generic", { order_id: "partial-order", status: "refunded" })
    )
    expect(
      await runtime.DB.prepare(
        "SELECT status, amount_minor, gross_minor, gross_brl, product_name FROM sales WHERE external_id = 'partial-order'"
      ).first()
    ).toMatchObject({
      status: "refunded",
      amount_minor: 8000,
      gross_minor: 10000,
      gross_brl: 100,
      product_name: "Curso",
    })
  })
  it("selects the requested commission and distinguishes initial subscriptions from renewals", () => {
    const input = {
      event: "purchase_approved",
      data: {
        id: "commission-test",
        amount: 100,
        producerCommission: 80,
        commissions: [{ type: "AFFILIATE", totalAmount: 20 }],
        is_recurring: "false",
        subscriptionId: "subscription-1",
      },
    }
    expect(adaptGateway("cakto", input, "affiliate")).toMatchObject({
      amount_in_cents: 2000,
      is_recurring: false,
    })
    expect(
      adaptGateway(
        "cakto",
        { ...input, event: "subscription_renewed" },
        "affiliate"
      )
    ).toMatchObject({ status: "approved", is_recurring: true })
  })
  it("keeps reports private and refuses unsigned gateway deliveries", async () => {
    expect(
      (
        await worker.fetch(
          new Request(
            "https://app.example/api/analytics/report?from=2026-09-01&to=2026-09-30"
          ),
          runtime
        )
      ).status
    ).toBeGreaterThanOrEqual(401)
    expect(
      (
        await worker.fetch(
          new Request(
            "https://app.example/api/webhooks/receive/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            {
              method: "POST",
              body: "{}",
            }
          ),
          runtime
        )
      ).status
    ).toBe(404)
  })
  it("does not duplicate campaign spend across different UTM labels", async () => {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO ad_accounts (id,name,currency,timezone_name) VALUES ('act_1','Conta','BRL','UTC')"
      ),
      runtime.DB.prepare(
        "INSERT INTO ad_metrics (account_id,date,campaign_id,campaign_name,spend_brl) VALUES ('act_1','2026-09-20','111111','Campanha',20)"
      ),
    ])
    await ingestSale(runtime, "generic", {
      order_id: "1",
      status: "paid",
      amount_in_cents: 10000,
      created_at: "2026-09-20",
      tracking: { utm_campaign: "A|111111" },
    })
    await ingestSale(runtime, "generic", {
      order_id: "2",
      status: "paid",
      amount_in_cents: 10000,
      created_at: "2026-09-20",
      tracking: { utm_campaign: "B|111111" },
    })
    const response = await reportRoutes.fetch(
      new Request("https://app.example/report?from=2026-09-01&to=2026-09-30"),
      runtime
    )
    const data = (await response.json()) as { rows: { spend: number | null }[] }
    expect(data.rows).toHaveLength(2)
    expect(data.rows.every((r) => r.spend === null)).toBe(true)
  })
})
describe("CAPI delivery", () => {
  async function pixel() {
    const response = await capiRoutes.fetch(
      new Request("https://app.example/", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Teste",
          pixelId: "123456789",
          token: "secret-test",
          events: ["Purchase"],
          valueType: "gross",
          ipRule: "ipv6",
        }),
      }),
      runtime
    )
    expect(response.status).toBe(200)
  }
  const event = {
    event_name: "Purchase",
    event_id: "generic-1",
    event_time: Math.floor(Date.now() / 1000),
    action_source: "website" as const,
    user_data: { client_ip_address: "1.2.3.4", external_id: ["hash"] },
    custom_data: { value: 100, gross: 120, currency: "BRL" },
  }
  it("uses the normalized hexadecimal SHA-256 format expected by Meta", async () => {
    expect(await hashCapiIdentifier(" TEST ")).toBe(
      "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
    )
  })
  it("encrypts tokens, deduplicates deliveries and shares the event ID with Meta", async () => {
    await pixel()
    await enqueueCapi(
      runtime,
      event,
      (await runtime.DB.prepare("SELECT id FROM capi_pixels").first<{
        id: string
      }>())!.id
    )
    await enqueueCapi(
      runtime,
      event,
      (await runtime.DB.prepare("SELECT id FROM capi_pixels").first<{
        id: string
      }>())!.id
    )
    const count = await runtime.DB.prepare(
      "SELECT COUNT(*) AS count FROM capi_deliveries"
    ).first()
    expect(count?.count).toBe(1)
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ events_received: 1 }), { status: 200 })
      )
    await flushCapi(runtime)
    const payload = JSON.parse(String(spy.mock.calls[0][1]?.body)) as {
      data: {
        event_id: string
        custom_data: { value: number }
        user_data: Record<string, unknown>
      }[]
    }
    expect(payload.data[0].event_id).toBe("generic-1")
    expect(payload.data[0].custom_data.value).toBe(120)
    expect(payload.data[0].user_data).not.toHaveProperty("client_ip_address")
    const delivery = await runtime.DB.prepare(
      "SELECT status, payload_ciphertext FROM capi_deliveries"
    ).first()
    expect(delivery).toMatchObject({ status: "sent", payload_ciphertext: "" })
    const response = await capiRoutes.fetch(
      new Request("https://app.example/"),
      runtime
    )
    expect(await response.text()).not.toContain("secret-test")
  })
  it("preserves tokens on edits and rejects malformed or retargeted pixels", async () => {
    await pixel()
    const saved = await runtime.DB.prepare(
      "SELECT id, token_ciphertext FROM capi_pixels"
    ).first<{ id: string; token_ciphertext: string }>()
    const update = (body: unknown) =>
      capiRoutes.fetch(
        new Request("https://app.example/", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        runtime
      )
    const body = {
      id: saved!.id,
      name: "Renomeado",
      pixelId: "123456789",
      token: "",
      enabled: false,
      events: ["Purchase"],
      valueType: "net",
      ipRule: "none",
    }
    expect((await update(body)).status).toBe(200)
    expect(
      await runtime.DB.prepare(
        "SELECT token_ciphertext, enabled FROM capi_pixels"
      ).first()
    ).toMatchObject({ token_ciphertext: saved!.token_ciphertext, enabled: 0 })
    expect((await update({ ...body, pixelId: "987654321" })).status).toBe(400)
    expect((await update({ ...body, id: "missing" })).status).toBe(404)
    expect((await update({ ...body, name: 10 })).status).toBe(400)
    expect((await update([])).status).toBe(400)
  })
  it("claims deliveries once across concurrent flushes and pauses disabled pixels", async () => {
    await pixel()
    await enqueueCapi(
      runtime,
      event,
      (await runtime.DB.prepare("SELECT id FROM capi_pixels").first<{
        id: string
      }>())!.id
    )
    await runtime.DB.prepare("UPDATE capi_pixels SET enabled = 0").run()
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () => new Response(JSON.stringify({ events_received: 1 }))
      )
    await flushCapi(runtime)
    expect(spy).not.toHaveBeenCalled()
    await runtime.DB.prepare("UPDATE capi_pixels SET enabled = 1").run()
    await Promise.all([flushCapi(runtime), flushCapi(runtime)])
    expect(spy).toHaveBeenCalledOnce()
  })
  it("recovers interrupted final attempts and supports manual retries", async () => {
    await pixel()
    await enqueueCapi(
      runtime,
      event,
      (await runtime.DB.prepare("SELECT id FROM capi_pixels").first<{
        id: string
      }>())!.id
    )
    await runtime.DB.prepare(
      "UPDATE capi_deliveries SET attempts = 5, lease_until = '2000-01-01'"
    ).run()
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ events_received: 1 })))
    await flushCapi(runtime)
    expect(spy).not.toHaveBeenCalled()
    expect(
      (await runtime.DB.prepare("SELECT status FROM capi_deliveries").first())
        ?.status
    ).toBe("failed")
    await capiRoutes.fetch(
      new Request("https://app.example/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          await runtime.DB.prepare(
            "SELECT id,pixel_id AS pixelId FROM capi_deliveries"
          ).first()
        ),
      }),
      runtime
    )
    await flushCapi(runtime)
    expect(spy).toHaveBeenCalledOnce()
    expect(
      await runtime.DB.prepare(
        "SELECT status, attempts FROM capi_deliveries"
      ).first()
    ).toMatchObject({ status: "sent", attempts: 1 })
  })
  it("backs off failed requests and records a bounded failure", async () => {
    await pixel()
    await enqueueCapi(
      runtime,
      event,
      (await runtime.DB.prepare("SELECT id FROM capi_pixels").first<{
        id: string
      }>())!.id
    )
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 100 } }), { status: 400 })
    )
    await flushCapi(runtime)
    const pending = await runtime.DB.prepare(
      "SELECT status, attempts, next_attempt_at FROM capi_deliveries"
    ).first<{ status: string; attempts: number; next_attempt_at: string }>()
    expect(pending?.status).toBe("pending")
    expect(pending?.attempts).toBe(1)
    expect(Date.parse(pending!.next_attempt_at)).toBeGreaterThan(Date.now())
    await runtime.DB.prepare(
      "UPDATE capi_deliveries SET attempts = 4, next_attempt_at = '2000-01-01' "
    ).run()
    await flushCapi(runtime)
    expect(
      (await runtime.DB.prepare("SELECT status FROM capi_deliveries").first())
        ?.status
    ).toBe("failed")
  })
})

describe("scheduled Meta synchronization", () => {
  it("requires opt-in and avoids overlapping recent synchronization runs", async () => {
    const timestamp = Date.parse("2026-09-30T21:00:00Z")
    const send = vi
      .spyOn(runtime.SYNC_QUEUE, "send")
      .mockResolvedValue(undefined)
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO ad_accounts (id,name,currency,timezone_name) VALUES ('act_1','Conta','BRL','UTC')"
      ),
      runtime.DB.prepare(
        "INSERT OR REPLACE INTO meta_connections(id,name,token_ciphertext,checked_at) VALUES ('scheduled-test','Teste','unused-test-token','2026-09-30')"
      ),
    ])
    await runtime.DB.prepare(
      "UPDATE ad_accounts SET meta_connection_id='scheduled-test'"
    ).run()
    await scheduledTracking(runtime, timestamp)
    expect(send).not.toHaveBeenCalled()
    await runtime.DB.prepare(
      "UPDATE tracking_settings SET auto_sync = 1 WHERE id = 1"
    ).run()
    await scheduledTracking(runtime, timestamp)
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "meta_sync",
        accountId: "act_1",
        from: "2026-09-28",
        to: "2026-09-30",
      })
    )
    await scheduledTracking(runtime, timestamp)
    expect(send).toHaveBeenCalledOnce()
  })
})
