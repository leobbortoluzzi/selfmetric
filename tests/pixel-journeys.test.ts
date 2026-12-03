import { env } from "cloudflare:workers"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ensureDatabaseSchema } from "../worker/database"
import { capiRoutes, enqueueCapi } from "../worker/capi"
import { collectorRoutes } from "../worker/tracking"
import { runRetention } from "../worker/retention"
import { pageMatches, pagesOverlap } from "../worker/pixel-routing"
import { recordVisit, linkPurchase, visitRoutes } from "../worker/journeys"
import { ingestSale } from "../worker/webhooks"
import { metaConnectionRoutes } from "../worker/meta-connections"
import { analyticsRoutes } from "../worker/routes/analytics"
import { decryptSecret } from "../worker/secure-store"
import { defaultWebhookConfig, mapWebhook } from "../src/lib/webhook-config"
const runtime = env as Env
beforeEach(async () => {
  vi.restoreAllMocks()
  await ensureDatabaseSchema(runtime.DB)
  await runtime.DB.batch(
    [
      "pixel_pages",
      "pixel_products",
      "pixel_adsets",
      "capi_deliveries",
      "capi_pixels",
      "tracking_events",
      "tracking_visits",
      "visit_sessions",
      "visit_pixel_profiles",
      "visit_profiles",
      "sales",
      "webhook_events",
      "ad_metrics",
      "ad_accounts",
      "meta_connections",
      "sync_run_accounts",
      "sync_runs",
    ].map((t) => runtime.DB.prepare(`DELETE FROM ${t}`))
  )
  await runtime.DB.prepare(
    "UPDATE tracking_settings SET enabled=1,domains_json='[\"landing.example\"]',window_days=30,model='last',auto_sync=0 WHERE id=1"
  ).run()
})
function request(path: string, method = "GET", body?: unknown) {
  return new Request(`https://app.example${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: "https://landing.example",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
async function pixel(metaId = "123456789", url = "https://landing.example/a") {
  const body = {
    name: "Pixel " + metaId,
    pixelId: metaId,
    token: "private-capi",
    events: ["PageView", "InitiateCheckout", "Purchase"],
    valueType: "net",
    ipRule: "none",
    pages: [{ url, match_type: "prefix" }],
  }
  const response = await capiRoutes.fetch(request("/", "PUT", body), runtime)
  expect(response.status).toBe(200)
  const saved = (await response.json()) as { id: string }
  return { ...body, id: saved.id }
}
function event(
  id: string,
  url = "https://landing.example/a",
  type = "page_view",
  extra: Record<string, unknown> = {}
) {
  return {
    eventId: id,
    visitorId: "visitor-123",
    sessionId: "session-123",
    type,
    url,
    utms: { utm_campaign: "Campanha|111111" },
    incoming: { utm_source: "instagram" },
    referrer: "https://source.example/page?email=secret",
    ...extra,
  }
}
function collect(body: unknown) {
  return collectorRoutes.fetch(request("/collect", "POST", body), runtime)
}
function approved(id: string, visitor = "visitor-123", product = "prod-a") {
  return {
    order_id: id,
    status: "approved",
    amount_in_cents: 10000,
    product_id: product,
    product_name: "Produto",
    visitor_id: visitor,
    created_at: new Date().toISOString(),
  }
}
async function bindProduct(
  id: string,
  product = "prod-a",
  source = "origin-a"
) {
  await runtime.DB.prepare(
    "INSERT INTO pixel_products(provider,source_id,product_id,pixel_id) VALUES('generic',?,?,?)"
  )
    .bind(source, product, id)
    .run()
}
const origin = { sourceId: "origin-a", webhookId: "", platformName: "Loja" }
describe("exclusive pixels and visitor journeys", () => {
  it("authorizes page domains on save, activates initial collection and preserves a later pause", async () => {
    await runtime.DB.prepare(
      "UPDATE tracking_settings SET enabled=0,domains_json='[]' WHERE id=1"
    ).run()
    const a = await pixel()
    expect(
      await runtime.DB.prepare(
        "SELECT enabled,domains_json FROM tracking_settings WHERE id=1"
      ).first()
    ).toMatchObject({ enabled: 1, domains_json: '["landing.example"]' })
    await runtime.DB.prepare(
      "UPDATE tracking_settings SET enabled=0 WHERE id=1"
    ).run()
    const updated = await capiRoutes.fetch(
      request("/", "PUT", {
        ...a,
        pages: [{ url: "https://second.example/course", match_type: "exact" }],
      }),
      runtime
    )
    expect(updated.status).toBe(200)
    const settings = await runtime.DB.prepare(
      "SELECT enabled,domains_json FROM tracking_settings WHERE id=1"
    ).first<{ enabled: number; domains_json: string }>()
    expect(settings?.enabled).toBe(0)
    expect(JSON.parse(settings!.domains_json)).toEqual(
      expect.arrayContaining(["landing.example", "second.example"])
    )
  })
  it("verifies recent page views for each binding, excluding other pixels, purchases and path lookalikes", async () => {
    const a = await pixel()
    const b = await pixel("987654321", "https://landing.example/b")
    await capiRoutes.fetch(
      request("/", "PUT", {
        ...a,
        pages: [
          ...a.pages,
          { url: "https://landing.example/other", match_type: "exact" },
        ],
      }),
      runtime
    )
    await collect(event("event-own", "https://landing.example/a/child"))
    await collect(event("event-other", "https://landing.example/b"))
    await collect(event("event-lookalike", "https://landing.example/abc"))
    await collect(event("event-lead", "https://landing.example/other", "lead"))
    const response = await capiRoutes.fetch(
      request(`/${a.id}/collection`),
      runtime
    )
    const data = (await response.json()) as {
      enabled: boolean
      pages: {
        url: string
        last_received_at: string | null
        authorized: boolean
      }[]
    }
    expect(data.enabled).toBe(true)
    expect(data.pages.find((p) => p.url.endsWith("/a"))).toMatchObject({
      authorized: true,
      last_received_at: expect.any(String),
    })
    expect(
      data.pages.find((p) => p.url.endsWith("/other"))?.last_received_at
    ).toBeNull()
    await runtime.DB.prepare("DELETE FROM tracking_events WHERE pixel_id=?")
      .bind(a.id)
      .run()
    const empty = (await (
      await capiRoutes.fetch(request(`/${a.id}/collection`), runtime)
    ).json()) as typeof data
    expect(empty.pages.every((p) => p.last_received_at === null)).toBe(true)
    expect(
      (await capiRoutes.fetch(request(`/${b.id}/collection`), runtime)).status
    ).toBe(200)
    expect(
      (await capiRoutes.fetch(request("/missing/collection"), runtime)).status
    ).toBe(404)
  })
  it("matches path boundaries and detects exact/prefix overlap", () => {
    expect(
      pageMatches(
        { url: "https://landing.example/a", match_type: "prefix" },
        "https://landing.example/abc"
      )
    ).toBe(false)
    expect(
      pageMatches(
        { url: "https://landing.example/a", match_type: "prefix" },
        "https://landing.example/a/checkout"
      )
    ).toBe(true)
    expect(
      pagesOverlap(
        { url: "https://landing.example/a", match_type: "prefix" },
        { url: "https://landing.example/a/checkout", match_type: "exact" }
      )
    ).toBe(true)
    expect(
      pagesOverlap(
        { url: "https://landing.example/a", match_type: "exact" },
        { url: "https://landing.example/b", match_type: "exact" }
      )
    ).toBe(false)
  })
  it("rejects overlapping pages and duplicate Meta assets without partially saving", async () => {
    const a = await pixel()
    const conflict = await capiRoutes.fetch(
      request("/", "PUT", {
        ...a,
        id: undefined,
        pixelId: "987654321",
        pages: [
          { url: "https://landing.example/a/checkout", match_type: "exact" },
        ],
      }),
      runtime
    )
    expect(conflict.status).toBe(409)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_pixels"
        ).first()
      )?.n
    ).toBe(1)
    expect(
      (
        await capiRoutes.fetch(
          request("/", "PUT", { ...a, id: undefined, pages: [] }),
          runtime
        )
      ).status
    ).toBe(409)
  })
  it("returns only the page's browser pixel and routes CAPI to the same pixel", async () => {
    const a = await pixel(),
      b = await pixel("987654321", "https://landing.example/b")
    const config = await collectorRoutes.fetch(
      request("/config?url=" + encodeURIComponent("https://landing.example/a")),
      runtime
    )
    expect(await config.json()).toMatchObject({ pixels: [a.pixelId] })
    await collect(event("event-123"))
    await collect(event("event-456", "https://landing.example/b"))
    const rows = await runtime.DB.prepare(
      "SELECT pixel_id,event_id FROM capi_deliveries ORDER BY event_id"
    ).all()
    expect(rows.results).toEqual([
      { pixel_id: a.id, event_id: "event-123" },
      { pixel_id: b.id, event_id: "event-456" },
    ])
  })
  it("keeps first visit immutable across last-click updates and deduplicates concurrent receipts", async () => {
    await pixel()
    const body = event("event-123")
    await Promise.all([collect(body), collect(body)])
    await recordVisit(runtime.DB, "event-123")
    await collect(
      event("event-456", "https://landing.example/a/other", "page_view", {
        sessionId: "session-456",
        incoming: { utm_source: "google", gclid: "click" },
      })
    )
    const profile = await runtime.DB.prepare(
      "SELECT * FROM visit_profiles"
    ).first()
    expect(profile).toMatchObject({
      first_url: "https://landing.example/a",
      first_params_json: '{"utm_source":"instagram"}',
      page_views: 2,
      sessions: 2,
      first_referrer: "https://source.example/page",
    })
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_deliveries"
        ).first()
      )?.n
    ).toBe(2)
  })
  it("does not send unbound page events to any pixel", async () => {
    await pixel()
    expect(
      (await collect(event("event-123", "https://landing.example/unbound")))
        .status
    ).toBe(200)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_deliveries"
        ).first()
      )?.n
    ).toBe(0)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM visit_profiles"
        ).first()
      )?.n
    ).toBe(1)
  })
  it("routes a purchase by product, links its exact visit, and preserves reversals", async () => {
    const a = await pixel()
    await bindProduct(a.id)
    await collect(event("event-123"))
    const body = approved("order-a")
    await ingestSale(runtime, "generic", body, false, origin)
    await ingestSale(runtime, "generic", body, false, origin)
    const sale = await runtime.DB.prepare("SELECT * FROM sales").first()
    expect(sale).toMatchObject({
      pixel_id: a.id,
      attributed_visit_id: "event-123",
      visitor_id: "visitor-123",
    })
    await ingestSale(
      runtime,
      "generic",
      {
        ...body,
        status: "refunded",
        event_id: "refund-a",
        updated_at: new Date(Date.now() + 1000).toISOString(),
      },
      false,
      origin
    )
    expect(
      (await runtime.DB.prepare("SELECT status FROM sales").first())?.status
    ).toBe("refunded")
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM sale_journey_events WHERE status IN ('approved','refunded')"
        ).first()
      )?.n
    ).toBe(2)

    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_deliveries WHERE event_name='Purchase'"
        ).first()
      )?.n
    ).toBe(1)
  })
  it("waits for approval before fixing a pending order's pixel", async () => {
    const a = await pixel()
    const body = approved("order-pending")
    await ingestSale(
      runtime,
      "generic",
      { ...body, status: "pending", product_id: undefined },
      false,
      origin
    )
    expect(
      (await runtime.DB.prepare("SELECT pixel_resolved FROM sales").first())
        ?.pixel_resolved
    ).toBe(0)
    await bindProduct(a.id)
    await ingestSale(
      runtime,
      "generic",
      { ...body, updated_at: new Date(Date.now() + 1000).toISOString() },
      false,
      origin
    )
    expect(
      await runtime.DB.prepare("SELECT status,pixel_id FROM sales").first()
    ).toMatchObject({ status: "approved", pixel_id: a.id })
  })
  it("keeps a product purchase isolated from a visitor's other niche", async () => {
    const a = await pixel(),
      b = await pixel("987654321", "https://landing.example/b")
    await bindProduct(b.id)
    await collect(event("event-123"))
    await ingestSale(runtime, "generic", approved("order-a"), false, origin)
    expect(
      await runtime.DB.prepare(
        "SELECT pixel_id,attributed_visit_id FROM sales"
      ).first()
    ).toMatchObject({ pixel_id: b.id, attributed_visit_id: null })
    expect(
      (
        await runtime.DB.prepare(
          "SELECT pixel_id FROM capi_deliveries WHERE event_name='Purchase'"
        ).first()
      )?.pixel_id
    ).not.toBe(a.id)
  })
  it("repairs an out-of-order visit without generating another Purchase", async () => {
    const a = await pixel()
    await bindProduct(a.id)
    const at = Date.now() - 10000
    const sale = {
      ...approved("order-a"),
      created_at: new Date(at + 1000).toISOString(),
    }
    await ingestSale(runtime, "generic", sale, false, origin)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT attributed_visit_id FROM sales"
        ).first()
      )?.attributed_visit_id
    ).toBeNull()
    await collect(
      event("event-123", undefined, undefined, {
        occurredAt: new Date(at).toISOString(),
      })
    )
    await linkPurchase(runtime.DB, "generic", "order-a", origin.sourceId)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT attributed_visit_id FROM sales"
        ).first()
      )?.attributed_visit_id
    ).toBe("event-123")
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_deliveries WHERE event_name='Purchase'"
        ).first()
      )?.n
    ).toBe(1)
  })
  it("preserves historical routing when a product is transferred", async () => {
    const a = await pixel(),
      b = await pixel("987654321", "https://landing.example/b")
    await bindProduct(a.id)
    const body = approved("order-a")
    await ingestSale(runtime, "generic", body, false, origin)
    await runtime.DB.prepare("UPDATE pixel_products SET pixel_id=?")
      .bind(b.id)
      .run()
    await ingestSale(runtime, "generic", body, false, origin)
    expect(
      (await runtime.DB.prepare("SELECT pixel_id FROM sales").first())?.pixel_id
    ).toBe(a.id)
  })
  it("archives without deleting matching history and refuses unscoped retries", async () => {
    const a = await pixel()
    await collect(event("event-123"))
    expect(
      (await capiRoutes.fetch(request("/retry", "POST", {}), runtime)).status
    ).toBe(400)
    await capiRoutes.fetch(request("/" + a.id, "DELETE"), runtime)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_deliveries"
        ).first()
      )?.n
    ).toBe(1)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM visit_pixel_profiles"
        ).first()
      )?.n
    ).toBe(1)
    await enqueueCapi(
      runtime,
      {
        event_name: "PageView",
        event_id: "archived-123",
        event_time: 1,
        action_source: "website",
        user_data: {},
      },
      a.id
    )
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM capi_deliveries"
        ).first()
      )?.n
    ).toBe(1)
  })
  it("expires detail after 90 days while retaining first visit and sale anchors", async () => {
    const a = await pixel()
    await bindProduct(a.id)
    await collect(event("event-123"))
    await ingestSale(runtime, "generic", approved("order-a"), false, origin)
    await runRetention(runtime.DB, Date.now() + 91 * 86400000)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM tracking_visits"
        ).first()
      )?.n
    ).toBe(0)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT page_views FROM visit_profiles"
        ).first()
      )?.page_views
    ).toBe(1)
    expect(
      (
        await runtime.DB.prepare(
          "SELECT visit_snapshot_json FROM sales"
        ).first()
      )?.visit_snapshot_json
    ).toContain("event-123")
    const detail = await visitRoutes.fetch(request("/visitor-123"), runtime)
    expect(await detail.json()).toMatchObject({
      retentionDays: 90,
      events: [],
      profile: { first_url: "https://landing.example/a" },
    })
  })
  it("preserves visitor IDs supplied in native Kiwify webhook tracking", () => {
    const config = defaultWebhookConfig("kiwify")
    const result = mapWebhook(config, {
      webhook_event_type: "order_approved",
      order_id: "order",
      approved_date: "2026-09-30 12:00",
      Product: { product_id: "p", product_name: "Produto" },
      Commissions: { my_commission: 100, charge_amount: 100, currency: "BRL" },
      TrackingParameters: { rt_vid: "visitor-123" },
    })
    expect(result[0].body?.visitor_id).toBe("visitor-123")
  })
})
describe("tokens and own-data funnel", () => {
  it("uses Brasília midnight for visitor and checkout periods", async () => {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO tracking_events(event_id,visitor_id,session_id,type,occurred_at,url,utms_json) VALUES('before-day','visitor-before','session-before','page_view','2026-10-03T02:59:59.000Z','https://landing.example/a','{}')"
      ),
      runtime.DB.prepare(
        "INSERT INTO tracking_events(event_id,visitor_id,session_id,type,occurred_at,url,utms_json) VALUES('after-day','visitor-after','session-after','page_view','2026-10-03T03:00:00.000Z','https://landing.example/a','{}')"
      ),
      runtime.DB.prepare(
        "INSERT INTO tracking_events(event_id,visitor_id,session_id,type,occurred_at,url,utms_json) VALUES('end-day','visitor-end','session-end','page_view','2026-10-04T02:59:59.000Z','https://landing.example/a','{}')"
      ),
      runtime.DB.prepare(
        "INSERT INTO tracking_events(event_id,visitor_id,session_id,type,occurred_at,url,utms_json) VALUES('next-day','visitor-next','session-next','page_view','2026-10-04T03:00:00.000Z','https://landing.example/a','{}')"
      ),
    ])
    const result = await analyticsRoutes.fetch(
      request("/api/funnel?from=2026-10-03&to=2026-10-03&mode=all"),
      runtime
    )
    expect(await result.json()).toMatchObject({
      funnel: { landingPageViews: 2 },
    })
  })
  function mockAccounts(ids = ["act_1"]) {
    return vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = new URL(String(input))
        expect(url.searchParams.has("access_token")).toBe(false)
        expect(new Headers(init?.headers).get("Authorization")).toMatch(
          /^Bearer /
        )
        return Response.json({
          data: ids.map((id) => ({
            id,
            name: id,
            currency: "BRL",
            timezone_name: "UTC",
          })),
        })
      })
  }
  it("encrypts named tokens, selects accounts and refuses implicit transfers", async () => {
    mockAccounts()
    const save = (name: string, token: string, id?: string, transfer = false) =>
      metaConnectionRoutes.fetch(
        request("/", "PUT", {
          name,
          token,
          accountIds: ["act_1"],
          id,
          transfer,
        }),
        runtime
      )
    const first = await save("Negócio A", "token-a")
    expect(first.status).toBe(200)
    const { id } = (await first.json()) as { id: string }
    const row = await runtime.DB.prepare(
      "SELECT token_ciphertext FROM meta_connections WHERE id=?"
    )
      .bind(id)
      .first<{ token_ciphertext: string }>()
    expect(await decryptSecret(row!.token_ciphertext, runtime)).toBe("token-a")
    expect(
      await (await metaConnectionRoutes.fetch(request("/"), runtime)).text()
    ).not.toContain("token-a")
    expect((await save("Negócio B", "token-b")).status).toBe(409)
    expect((await save("Negócio B", "token-b", undefined, true)).status).toBe(
      200
    )
    expect((await save("Negócio A", "", id)).status).toBe(409)
    expect((await save("Negócio A", "rotated", id, true)).status).toBe(200)
  })
  it("does not replace credentials or create a connection when validation fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { error: { code: 190, message: "private-token" } },
        { status: 400 }
      )
    )
    const response = await metaConnectionRoutes.fetch(
      request("/", "PUT", {
        name: "Erro",
        token: "private-token",
        accountIds: [],
      }),
      runtime
    )
    expect(response.status).toBe(400)
    expect(await response.text()).not.toContain("private-token")
    expect(
      (
        await runtime.DB.prepare(
          "SELECT COUNT(*) AS n FROM meta_connections"
        ).first()
      )?.n
    ).toBe(0)
  })
  it("discovers accounts assigned to a system user when the standard edge is empty", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) =>
        Response.json({
          data: String(input).includes("assigned_ad_accounts")
            ? [
                {
                  id: "act_1",
                  name: "Sistema",
                  currency: "BRL",
                  timezone_name: "UTC",
                },
              ]
            : [],
        })
      )
    const response = await metaConnectionRoutes.fetch(
      request("/validate", "POST", { token: "system-token" }),
      runtime
    )
    expect(response.status).toBe(200)
    expect(spy).toHaveBeenCalledTimes(2)
  })
  it("uses own visits and checkouts, flags unlinked sales and never substitutes account totals for a pixel", async () => {
    const a = await pixel()
    await bindProduct(a.id)
    await collect(event("event-123"))
    await collect(event("event-456", undefined, "initiate_checkout"))
    await ingestSale(runtime, "generic", approved("linked-a"), false, origin)
    await ingestSale(
      runtime,
      "generic",
      approved("unlinked-a", "missing-visitor"),
      false,
      origin
    )
    const today = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)
    const response = await analyticsRoutes.fetch(
      request(`/api/funnel?from=${today}&to=${today}&pixelId=${a.id}&mode=all`),
      runtime
    )
    expect(await response.json()).toMatchObject({
      funnel: {
        impressions: null,
        clicks: null,
        landingPageViews: 1,
        checkouts: 1,
        purchases: 2,
        identifiedBuyers: 1,
        checkoutBuyers: 1,
        unlinkedPurchases: 1,
      },
    })
    const ads = await analyticsRoutes.fetch(
      request(
        `/api/funnel?from=${today}&to=${today}&pixelId=${a.id}&mode=meta`
      ),
      runtime
    )
    expect(await ads.json()).toMatchObject({
      funnel: {
        impressions: null,
        clicks: null,
        landingPageViews: 0,
        purchases: 0,
      },
    })
  })
})
