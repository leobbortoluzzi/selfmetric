import { env } from "cloudflare:workers"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ensureDatabaseSchema } from "../worker/database"
import {
  consumeMetaSync,
  markMetaSyncFailed,
  queueMetaSync,
} from "../worker/meta"
import { encryptSecret } from "../worker/secure-store"
import { SyncContinuationError } from "../worker/sync-progress"
import type { QueueMessage } from "../worker/messages"

const runtime = env as Env
type SyncMessage = Extract<QueueMessage, { type: "meta_sync" }>
const period = { from: "2026-09-01", to: "2026-09-29" }

beforeEach(async () => {
  await ensureDatabaseSchema(runtime.DB)
  await runtime.DB.batch(
    [
      "sync_run_accounts",
      "sync_runs",
      "sales",
      "webhook_events",
      "ad_metrics",
      "ad_accounts",
      "meta_connections",
      "fx_rates",
      "integrations",
      "workspace_settings",
    ].map((table) => runtime.DB.prepare(`DELETE FROM ${table}`))
  )
})
afterEach(() => vi.unstubAllGlobals())

async function seedSync(message: SyncMessage) {
  const accountId = message.accountId
  await runtime.DB.batch([
    runtime.DB.prepare(
      "INSERT INTO sync_runs (id, type, status, date_from, date_to, requested_count) VALUES (?, ?, 'queued', ?, ?, 1)"
    ).bind(message.syncId, "meta", message.from, message.to),
    runtime.DB.prepare(
      "INSERT INTO sync_run_accounts(sync_id, account_id, status) VALUES (?, ?, 'queued')"
    ).bind(message.syncId, accountId),
  ])
  if (message.type === "meta_sync") {
    await runtime.DB.batch([
      runtime.DB.prepare(
        "INSERT INTO meta_connections(id,name,token_ciphertext,checked_at) VALUES ('sync-test','Teste',?,'2026-09-30')"
      ).bind(await encryptSecret("private-meta-token", runtime)),
      runtime.DB.prepare(
        "INSERT INTO ad_accounts(id, name, currency, timezone_name,meta_connection_id) VALUES (?, 'Conta', 'USD', 'America/Sao_Paulo','sync-test')"
      ).bind(message.accountId),
    ])
  }
}

function harness(beforePrepare?: (sql: string) => void) {
  const messages: QueueMessage[] = []
  const send = vi.fn(async (message: QueueMessage) => {
    messages.push(message)
  })
  let queries = 0
  const database = {
    prepare(sql: string) {
      beforePrepare?.(sql)
      queries += 1
      // Count statements conservatively, leaving one query for schema validation.
      if (queries > 49)
        throw new Error("D1 Free invocation query budget exceeded")
      return runtime.DB.prepare(sql)
    },
    batch: runtime.DB.batch.bind(runtime.DB),
  } as D1Database
  const boundedRuntime = {
    ...runtime,
    DB: database,
    SYNC_QUEUE: { send } as unknown as Queue,
  }
  async function consume(message: SyncMessage) {
    queries = 0
    await consumeMetaSync(boundedRuntime, message)
    expect(queries).toBeLessThanOrEqual(49)
  }
  async function drain() {
    let iterations = 0
    while (messages.length) {
      if (++iterations > 300) throw new Error("Continuation did not converge")
      const message = messages.shift()!
      if (message.type !== "fx_rate") await consume(message)
    }
  }
  return { messages, send, consume, drain }
}

describe("Meta synchronization status", () => {
  it("preserves completion when the consumer finishes before the enqueue request returns", async () => {
    const message: SyncMessage = {
      type: "meta_sync",
      syncId: "seed",
      accountId: "act_1",
      ...period,
    }
    await seedSync(message)
    const send = vi.fn(async ({ syncId, accountId }: SyncMessage) => {
      await runtime.DB.batch([
        runtime.DB.prepare(
          "UPDATE sync_run_accounts SET status = 'completed' WHERE sync_id = ? AND account_id = ?"
        ).bind(syncId, accountId),
        runtime.DB.prepare(
          "UPDATE sync_runs SET status = 'completed', completed_count = 1 WHERE id = ?"
        ).bind(syncId),
      ])
    })
    await queueMetaSync(
      { ...runtime, SYNC_QUEUE: { send } as unknown as Queue },
      "fast-consumer",
      period.from,
      period.to,
      ["act_1"]
    )
    expect(
      await runtime.DB.prepare(
        "SELECT status, completed_count FROM sync_runs WHERE id = 'fast-consumer'"
      ).first()
    ).toEqual({ status: "completed", completed_count: 1 })
  })

  it("ignores stale failures and records exhaustion for the saved continuation", async () => {
    const message: SyncMessage = {
      type: "meta_sync",
      syncId: "continuation",
      accountId: "act_1",
      ...period,
    }
    await seedSync(message)
    await runtime.DB.prepare(
      "UPDATE sync_run_accounts SET status = 'running', cursor_version = 1 WHERE sync_id = ?"
    )
      .bind(message.syncId)
      .run()
    await markMetaSyncFailed(runtime, message, new Error("Entrega antiga"))
    const read = () =>
      runtime.DB.prepare(
        "SELECT status FROM sync_run_accounts WHERE sync_id = ?"
      )
        .bind(message.syncId)
        .first()
    expect(await read()).toEqual({ status: "running" })
    await markMetaSyncFailed(
      runtime,
      message,
      new SyncContinuationError(1, new Error("Fila indisponível"))
    )
    expect(await read()).toEqual({ status: "failed" })
  })
})

describe("bounded Meta synchronization and attribution repair", () => {
  it("imports multiple pages and repairs old ad-only sales before completing", async () => {
    const message: SyncMessage = {
      type: "meta_sync",
      syncId: "meta",
      accountId: "act_1",
      ...period,
    }
    await seedSync(message)
    await runtime.DB.prepare(
      `INSERT INTO sales(provider, external_id, status, amount_brl, occurred_at, attribution_date, ad_id)
       VALUES ('kiwify', 'old-sale', 'approved', 100, '2026-09-10T01:00:00Z', '2026-09-10', '333333')`
    ).run()
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input)
        )
        expect(url.hostname).toBe("graph.facebook.com")
        expect(url.searchParams.get("access_token")).toBeNull()
        expect(new Headers(init?.headers).get("Authorization")).toBe(
          "Bearer private-meta-token"
        )
        if (!url.pathname.endsWith("/insights"))
          return Response.json({ promoted_object: {} })
        expect(url.searchParams.get("limit")).toBe("5")
        const after = Number(url.searchParams.get("after") ?? 0)
        const data = Array.from(
          { length: Math.min(5, 60 - after) },
          (_, index) => ({
            date_start: "2026-09-10",
            campaign_id: "111111",
            adset_id: "222222",
            ad_id:
              index + after === 0 ? "333333" : String(400000 + index + after),
            spend: "10",
          })
        )
        const next =
          after + 5 < 60
            ? `https://graph.facebook.com/v24.0/act_1/insights?limit=5&after=${after + 5}&access_token=private-meta-token`
            : undefined
        return Response.json({ data, paging: { next } })
      })
    )
    const queue = harness()
    await queue.consume(message)
    const cursor = await runtime.DB.prepare(
      "SELECT cursor_json FROM sync_run_accounts"
    ).first<string>("cursor_json")
    expect(cursor).not.toContain("private-meta-token")
    await queue.drain()
    expect(
      await runtime.DB.prepare(
        "SELECT COUNT(*) AS total FROM ad_metrics"
      ).first("total")
    ).toBe(60)
    expect(
      await runtime.DB.prepare(
        "SELECT account_id, campaign_id, adset_id, attribution_date FROM sales"
      ).first()
    ).toMatchObject({
      account_id: "act_1",
      campaign_id: "111111",
      adset_id: "222222",
      attribution_date: "2026-09-09",
    })
    expect(
      await runtime.DB.prepare(
        "SELECT status, rows_written FROM sync_run_accounts"
      ).first()
    ).toMatchObject({ status: "completed", rows_written: 60 })
  })
})
