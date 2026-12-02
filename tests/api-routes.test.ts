import { env } from "cloudflare:workers"
import { beforeEach, describe, expect, it } from "vitest"
import { ensureDatabaseSchema } from "../worker/database"
import { sha256 } from "../worker/secure-store"
import worker from "../worker/index"

const runtime = env as Env
const token = "api-route-test-session"
const headers = { Cookie: `pulso_session=${token}` }

beforeEach(async () => {
  await ensureDatabaseSchema(runtime.DB)
  await runtime.DB.batch([
    runtime.DB.prepare("DELETE FROM owner_account"),
    runtime.DB.prepare("DELETE FROM sessions"),
    runtime.DB.prepare(
      "INSERT INTO owner_account (id, password_hash) VALUES (1, 'unused-test-hash')"
    ),
    runtime.DB.prepare(
      "INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)"
    ).bind(await sha256(token), new Date(Date.now() + 60000).toISOString()),
  ])
})

function request(path: string, options?: RequestInit) {
  return worker.fetch(
    new Request(`https://app.example${path}`, options),
    runtime
  )
}

describe("first workspace setup", () => {
  const setupKey = "a".repeat(64)
  const password = "a-long-test-password"

  it("requires a configured installation key and opens a private session only after verification", async () => {
    await runtime.DB.prepare("DELETE FROM owner_account").run()
    async function call(path: string, key: string | undefined, body?: unknown) {
      return worker.fetch(
        new Request(
          `https://app.example${path}`,
          body === undefined
            ? undefined
            : {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Origin: "https://app.example",
                },
                body: JSON.stringify(body),
              }
        ),
        { ...runtime, WORKSPACE_SETUP_KEY: key }
      )
    }
    const payload = { password, confirmPassword: password }
    const state = await call("/api/auth/session", undefined)
    expect(state.headers.get("Cache-Control")).toBe("no-store")
    expect(await state.json()).toMatchObject({
      setupRequired: true,
      setupAvailable: false,
    })
    expect((await call("/api/auth/setup", undefined, payload)).status).toBe(503)
    expect((await call("/api/auth/setup", "weak", payload)).status).toBe(503)
    expect((await call("/api/auth/setup", setupKey, payload)).status).toBe(403)
    expect(
      (
        await call("/api/auth/setup", setupKey, {
          ...payload,
          setupKey: "b".repeat(64),
        })
      ).status
    ).toBe(403)
    expect(
      await (await call("/api/auth/session", setupKey)).json()
    ).toMatchObject({ setupRequired: true, setupAvailable: true })

    const created = await call("/api/auth/setup", setupKey, {
      ...payload,
      setupKey,
    })
    expect(created.status).toBe(201)
    const cookie = created.headers.get("Set-Cookie")
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("Secure")
    const session = await request("/api/auth/session", {
      headers: { Cookie: cookie!.split(";")[0] },
    })
    expect(await session.json()).toMatchObject({
      configured: true,
      authenticated: true,
    })
    expect(
      (await call("/api/auth/setup", setupKey, { ...payload, setupKey })).status
    ).toBe(409)
    expect(
      (await call("/api/auth/login", undefined, { password })).status
    ).toBe(200)
  })
})

describe("API composition and access boundaries", () => {
  it("keeps health public and all dashboard domains private", async () => {
    expect((await request("/api/health")).status).toBe(200)
    for (const path of [
      "/api/dashboard?from=2026-09-01&to=2026-09-30",
      "/api/sales?from=2026-09-01&to=2026-09-30",
      "/api/integrations",
      "/api/meta-connections",
      "/api/pixels",
      "/api/visits?from=2026-09-01&to=2026-09-30",
      "/api/tracking/settings",
      "/api/sync/recent",
    ])
      expect((await request(path)).status).toBe(401)
  })
  it("mounts authenticated routes without changing their paths or responses", async () => {
    const paths = [
      "/api/auth/session",
      "/api/meta/accounts",
      "/api/products",
      "/api/dashboard?from=2026-09-01&to=2026-09-30",
      "/api/funnel?from=2026-09-01&to=2026-09-30",
      "/api/sales?from=2026-09-01&to=2026-09-30",
      "/api/meta-connections",
      "/api/pixels",
      "/api/visits?from=2026-09-01&to=2026-09-30",
      "/api/integrations",
      "/api/sync/recent",
      "/api/tracking/settings",
      "/api/pixels",
      "/api/webhook-connections",
      "/api/analytics/report?from=2026-09-01&to=2026-09-30",
    ]
    for (const path of paths) {
      const response = await request(path, { headers })
      expect(response.status, path).toBe(200)
      expect(response.headers.get("Content-Type"), path).toContain(
        "application/json"
      )
    }
    expect((await request("/api/not-found", { headers })).status).toBe(404)
  })
  it("retains origin checks for private mutations", async () => {
    for (const path of [
      "/api/auth/password",
      "/api/meta-connections",
      "/api/pixels",
      "/api/tracking/settings",
    ]) {
      const response = await request(path, {
        method: "PUT",
        headers: {
          ...headers,
          Origin: "https://different.example",
          "Content-Type": "application/json",
        },
        body: "{}",
      })
      expect(response.status, path).toBe(403)
    }
  })
  it("removes gateway credentials and reconciliation endpoints", async () => {
    for (const path of [
      "/api/integrations/hotmart/credentials",
      "/api/integrations/kiwify/credentials",
      "/api/gateways/reconcile",
    ]) {
      for (const method of ["POST", "DELETE"]) {
        expect((await request(path, { method, headers })).status, path).toBe(
          404
        )
      }
    }
  })
  it("exposes only Meta synchronization activity", async () => {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO sync_runs (id, type, status, date_from, date_to) VALUES ('activity-meta', 'meta', 'completed', '2026-09-01', '2026-09-30')"
      ),
      runtime.DB.prepare(
        "INSERT INTO sync_runs (id, type, status, date_from, date_to) VALUES ('activity-gateway', 'gateways', 'queued', '2026-09-01', '2026-09-30')"
      ),
    ])
    const response = await request("/api/sync/recent?limit=10", { headers })
    const result = (await response.json()) as {
      runs: Array<{ id: string; type: string }>
    }
    expect(result.runs.some((run) => run.id === "activity-meta")).toBe(true)
    expect(result.runs.every((run) => run.type === "meta")).toBe(true)
    expect((await request("/api/sync/activity-meta", { headers })).status).toBe(
      200
    )
    expect(
      (await request("/api/sync/activity-gateway", { headers })).status
    ).toBe(404)
  })
  it("keeps private and session responses out of caches", async () => {
    for (const path of [
      "/api/auth/session",
      "/api/products",
      "/api/meta/accounts",
    ]) {
      expect(
        (await request(path, { headers })).headers.get("Cache-Control")
      ).toBe("no-store")
    }
    expect((await request("/api/products")).headers.get("Cache-Control")).toBe(
      "no-store"
    )
  })

  it("supports filtering by 100 accounts with a literal long sales query", async () => {
    const dates = "from=2026-11-01&to=2026-11-01"
    const ids = Array.from({ length: 100 }, (_, index) => `act_${index}`).join(
      ","
    )
    const product = "Formação avançada com revisão de campanhas e automação 50%"
    await runtime.DB.prepare(
      `INSERT INTO sales (provider, external_id, status, product_name, amount_brl, occurred_at, attribution_date, account_id)
      VALUES ('hotmart', 'long-search-test', 'approved', ?, 120, '2026-11-01T13:00:00Z', '2026-11-01', 'act_99')`
    )
      .bind(product)
      .run()
    for (const route of ["dashboard", "funnel"]) {
      const response = await request(
        `/api/${route}?${dates}&accountIds=${ids}`,
        { headers }
      )
      expect(response.status, route).toBe(200)
    }
    const response = await request(
      `/api/sales?${dates}&accountIds=${ids}&q=${encodeURIComponent(product)}`,
      { headers }
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      total: 1,
      sales: [{ external_id: "long-search-test" }],
    })
  })

  it("includes all campaigns in totals even when the table reaches its row limit", async () => {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO ad_accounts (id, name, currency, timezone_name) VALUES ('act_limit', 'Conta', 'BRL', 'America/Sao_Paulo')"
      ),
      runtime.DB.prepare(
        `WITH RECURSIVE series(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM series WHERE n < 501)
        INSERT INTO ad_metrics (account_id, date, campaign_id, campaign_name, spend_brl, clicks, impressions)
        SELECT 'act_limit', '2026-11-02', 'cmp_' || n, 'Campanha ' || n, 10, 2, 20 FROM series`
      ),
    ])
    const response = await request(
      "/api/dashboard?from=2026-11-02&to=2026-11-02&accountIds=act_limit",
      { headers }
    )
    const report = (await response.json()) as {
      rows: unknown[]
      rowsLimited: boolean
      summary: unknown
      daily: unknown[]
    }
    expect(response.status).toBe(200)
    expect(report.rows).toHaveLength(500)
    expect(report.rowsLimited).toBe(true)
    expect(report.summary).toMatchObject({
      spend: 5010,
      clicks: 1002,
      impressions: 10020,
    })
    expect(report.daily).toMatchObject([{ date: "2026-11-02", spend: 5010 }])
  })

  it("flags pending currency in a report without treating it as converted revenue", async () => {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO ad_accounts (id, name, currency, timezone_name) VALUES ('act_fx', 'Conta USD', 'USD', 'America/Sao_Paulo')"
      ),
      runtime.DB.prepare(
        "INSERT INTO ad_metrics (account_id, date, campaign_id, campaign_name, spend) VALUES ('act_fx', '2026-11-03', 'cmp_fx', 'Campanha USD', 20)"
      ),
      runtime.DB.prepare(
        `INSERT INTO sales (provider, external_id, status, currency, amount_minor, occurred_at, attribution_date, account_id, campaign_id)
        VALUES ('hotmart', 'order-fx-test', 'approved', 'USD', 1000, '2026-11-03T18:00:00Z', '2026-11-03', 'act_fx', 'cmp_fx')`
      ),
    ])
    const response = await request(
      "/api/dashboard?from=2026-11-03&to=2026-11-03&accountIds=act_fx",
      { headers }
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      rows: [{ sales: 1, spend: 0, revenue: 0, fxMissing: true }],
      summary: {
        sales: 1,
        attributedSales: 1,
        allNetRevenue: 0,
        hasPendingCurrency: true,
      },
    })
  })

  it("invalidates the session on logout", async () => {
    expect(
      (await request("/api/auth/logout", { method: "POST", headers })).status
    ).toBe(200)
    expect((await request("/api/meta-connections", { headers })).status).toBe(
      401
    )
    expect(
      await (await request("/api/auth/session", { headers })).json()
    ).toMatchObject({ configured: true, authenticated: false })
  })
})
