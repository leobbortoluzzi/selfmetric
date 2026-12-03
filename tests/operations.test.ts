import { env } from "cloudflare:workers"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ensureDatabaseSchema } from "../worker/database"
import { sha256 } from "../worker/secure-store"
import worker from "../worker/index"
import { readQueueHealth, recordQueueFailure } from "../worker/queue-health"
import type { QueueMessage } from "../worker/messages"

const runtime = env as Env
const db = runtime.DB
const origin = "https://app.example"
const cookie = "pulso_session=operations-test-session"
const day = 86400000
const date = (offset: number) => new Date(Date.now() + offset).toISOString()

beforeEach(async () => {
  await ensureDatabaseSchema(db)
  await db.batch([
    ...[
      "queue_failure_observations",
      "scheduled_job_runs",
      "webhook_deliveries",
      "webhook_versions",
      "webhook_sessions",
      "webhook_connections",
      "webhook_origins",
      "sync_runs",
      "sessions",
      "owner_account",
    ].map((table) => db.prepare(`DELETE FROM ${table}`)),
    db.prepare(
      "INSERT INTO owner_account (id, password_hash) VALUES (1, 'not-a-password-hash')"
    ),
    db
      .prepare("INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)")
      .bind(await sha256("operations-test-session"), date(day)),
  ])
})

function request(path: string, bindings: Env = runtime, headers?: HeadersInit) {
  return worker.fetch(new Request(`${origin}${path}`, { headers }), bindings)
}

async function addDeliveries() {
  await db.batch([
    db.prepare(
      "INSERT INTO webhook_origins VALUES ('ops-origin', 'generic', 'Ops', 'Ops')"
    ),
    db
      .prepare(
        `INSERT INTO webhook_connections
      (id, name, provider, platform_name, source_id, token_hash, token_ciphertext, draft_json, created_at)
      VALUES ('ops', 'Ops', 'generic', 'Ops', 'ops-origin', 'fixture-token-hash', 'fixture-token', '{}', ?)`
      )
      .bind(date(-10 * day)),
    db
      .prepare(
        "INSERT INTO webhook_versions (id, connection_id, config_json, created_at) VALUES ('ops-v1', 'ops', '{}', ?)"
      )
      .bind(date(-10 * day)),
    ...[
      { id: "old-open", status: "pending", age: 8 * day, updated: 2 * day },
      { id: "new-open", status: "processing", age: 1000, updated: 1000 },
      {
        id: "old-terminal",
        status: "processed",
        age: 8 * day,
        updated: 7 * day,
      },
      { id: "recent-failure", status: "failed", age: 2000, updated: 1000 },
    ].map(({ id, status, age, updated }) =>
      db
        .prepare(
          `INSERT INTO webhook_deliveries
      (id, connection_id, version_id, source_id, payload_ciphertext, status, received_at, updated_at)
      VALUES (?, 'ops', 'ops-v1', 'ops-origin', 'fixture-ciphertext', ?, ?, ?)`
        )
        .bind(id, status, date(-age), date(-updated))
    ),
  ])
}

describe("native login rate limiting", () => {
  function login(bindings: Env, headerValues: Record<string, string> = {}) {
    return worker.fetch(
      new Request(`${origin}/api/auth/login`, {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...headerValues,
        },
        body: JSON.stringify({ password: "only-a-fixture" }),
      }),
      bindings
    )
  }

  it("rejects the request before D1 and trusts only the Cloudflare peer header", async () => {
    const limit = vi.fn(async () => ({ success: false }))
    const bindings = {
      ...runtime,
      DB: undefined,
      LOGIN_RATE_LIMIT: { limit },
    } as unknown as Env
    const denied = await login(bindings, {
      "CF-Connecting-IP": "203.0.113.52",
      "X-Forwarded-For": "203.0.113.53",
    })
    expect(denied.status).toBe(429)
    expect(denied.headers.get("Retry-After")).toBe("60")
    expect(denied.headers.get("Cache-Control")).toBe("no-store")
    expect(denied.headers.get("Set-Cookie")).toBeNull()
    expect(limit).toHaveBeenCalledWith({ key: "selfmetric-login:203.0.113.52" })
    expect(
      (await login(bindings, { "X-Forwarded-For": "203.0.113.53" })).status
    ).toBe(429)
    expect(limit).toHaveBeenLastCalledWith({ key: "selfmetric-login:unknown" })
    expect(
      (await login(bindings, { Origin: "https://different.example" })).status
    ).toBe(403)
    expect(limit).toHaveBeenCalledTimes(2)
  })

  it("does not bypass protection on binding errors or block existing sessions", async () => {
    const limit = vi.fn().mockRejectedValue(new Error("fixture outage"))
    const bindings = { ...runtime, LOGIN_RATE_LIMIT: { limit } }
    expect((await login(bindings)).status).toBe(503)
    expect(
      (await request("/api/operations/queue", bindings, { Cookie: cookie }))
        .status
    ).toBe(200)
    expect(limit).toHaveBeenCalledTimes(1)
  })

  it("enforces the configured budget using the local Cloudflare binding", async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      expect(
        (await login(runtime, { "CF-Connecting-IP": "203.0.113.85" })).status
      ).toBe(401)
    }
    expect(
      (await login(runtime, { "CF-Connecting-IP": "203.0.113.85" })).status
    ).toBe(429)
    expect(
      (await login(runtime, { "CF-Connecting-IP": "203.0.113.86" })).status
    ).toBe(401)
  })
})

describe("operational status", () => {
  it("keeps both diagnostic endpoints private and returns only operational summaries", async () => {
    for (const path of [
      "/api/operations/queue",
      "/api/operations/installation",
    ]) {
      expect((await request(path)).status).toBe(401)
      const allowed = await request(path, runtime, { Cookie: cookie })
      expect(allowed.status).toBe(200)
      expect(allowed.headers.get("Cache-Control")).toBe("no-store")
    }
    const res = await request("/api/operations/installation", runtime, {
      Cookie: cookie,
    })
    expect(await res.json()).toMatchObject({
      migration: "0009_queue_health.sql",
      bindings: { queue: true, loginRateLimit: true },
      jobs: {},
      retention: null,
    })
  })

  it("tracks retry and exhaustion once per queue message attempt without exposing identifiers", async () => {
    await addDeliveries()
    const message: QueueMessage = {
      type: "fx_rate",
      currency: "bad input",
      date: "2026-12-03",
    }
    const retry = vi.fn()
    const ack = vi.fn()
    const batch = (attempts: number) => ({
      queue: "pulso-sync",
      messages: [
        {
          id: "private-message-id",
          timestamp: new Date(),
          attempts,
          body: message,
          retry,
          ack,
        },
      ],
      ackAll: vi.fn(),
      retryAll: vi.fn(),
    })
    await worker.queue(batch(1), runtime)
    await worker.queue(batch(1), runtime)
    await worker.queue(batch(4), runtime)
    expect(ack).not.toHaveBeenCalled()
    expect(retry).toHaveBeenCalledTimes(3)
    await recordQueueFailure(
      db,
      { id: "old-event", attempts: 1, body: message },
      false,
      Date.now() - 2 * day
    )
    const res = await request("/api/operations/queue", runtime, {
      Cookie: cookie,
    })
    const text = await res.text()
    expect(text).not.toMatch(
      /private-message-id|fixture-ciphertext|bad input|old-event/
    )
    expect(JSON.parse(text)).toMatchObject({
      workloads: {
        fx_rate: { retries: 1, exhausted: 1, open: null, failures: null },
        webhook_ingest: { open: { count: 2 }, failures: 1, exhausted: 0 },
      },
    })
    const last = await readQueueHealth(db)
    expect(last.workloads.webhook_ingest.open?.oldestAt).toBe(
      (
        await db
          .prepare(
            "SELECT received_at FROM webhook_deliveries WHERE id='old-open'"
          )
          .first()
      )?.received_at
    )
  })

  it("runs retention in Cron, records the results, and preserves active data and history", async () => {
    await addDeliveries()
    await db
      .prepare(
        "INSERT INTO sessions (token_hash, expires_at) VALUES ('expired-fixture', ?)"
      )
      .bind(date(-1000))
      .run()
    await recordQueueFailure(
      db,
      {
        id: "prune-event",
        attempts: 1,
        body: { type: "fx_rate", currency: "EUR", date: "2026-12-03" },
      },
      false,
      Date.now() - 3 * day
    )
    const queue = {
      send: vi.fn(async () => undefined),
    } as unknown as Env["SYNC_QUEUE"]
    const bindings = { ...runtime, SYNC_QUEUE: queue }
    const scheduled = {
      cron: "*/5 * * * *",
      scheduledTime: Date.now(),
      noRetry: vi.fn(),
    }
    await worker.scheduled(scheduled, bindings)
    expect(
      await db
        .prepare(
          "SELECT token_hash FROM sessions WHERE token_hash='expired-fixture'"
        )
        .first()
    ).toBeNull()
    const rows = await db
      .prepare(
        "SELECT id, payload_ciphertext FROM webhook_deliveries ORDER BY id"
      )
      .all()
    expect(rows.results).toEqual([
      { id: "new-open", payload_ciphertext: "fixture-ciphertext" },
      { id: "old-open", payload_ciphertext: "fixture-ciphertext" },
      { id: "old-terminal", payload_ciphertext: null },
      { id: "recent-failure", payload_ciphertext: "fixture-ciphertext" },
    ])
    expect(
      await db
        .prepare("SELECT message_id FROM queue_failure_observations")
        .first()
    ).toBeNull()
    const res = await request("/api/operations/installation", bindings, {
      Cookie: cookie,
    })
    expect(await res.json()).toMatchObject({
      jobs: {
        tracking: { status: "ok" },
        capi: { status: "ok" },
        webhooks: { status: "ok" },
        retention: { status: "ok" },
      },
      retention: { sessions: 1, webhookPayloads: 1, queueObservations: 1 },
    })
  })
})
