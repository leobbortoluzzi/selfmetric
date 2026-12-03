import {
  queueWorkloads,
  type QueueHealth,
  type QueueWorkload,
} from "../src/lib/queue-health"
import type { QueueMessage } from "./messages"

const dayMs = 24 * 60 * 60 * 1000
// One initial attempt and three retries, configured in wrangler.jsonc.
export const SYNC_QUEUE_MAX_ATTEMPTS = 4

export async function recordQueueFailure(
  db: D1Database,
  message: Pick<Message<QueueMessage>, "id" | "attempts" | "body">,
  exhausted: boolean,
  now = Date.now()
) {
  await db
    .prepare(
      `INSERT INTO queue_failure_observations (message_id, attempt, workload, exhausted, observed_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT (message_id, attempt) DO NOTHING`
    )
    .bind(
      message.id,
      message.attempts,
      message.body.type,
      Number(exhausted),
      new Date(now).toISOString()
    )
    .run()
}

export async function readQueueHealth(
  db: D1Database,
  now = Date.now()
): Promise<QueueHealth> {
  const since = new Date(now - dayMs).toISOString()
  const [webhooks, meta, failures] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS open_count, MIN(received_at) AS oldest_at,
       (SELECT COUNT(*) FROM webhook_deliveries WHERE status = 'failed' AND updated_at >= ?) AS failed_count
       FROM webhook_deliveries WHERE status IN ('pending', 'processing')`
      )
      .bind(since),
    db
      .prepare(
        `SELECT COUNT(*) AS open_count, MIN(created_at) AS oldest_at,
       (SELECT COUNT(*) FROM sync_runs WHERE type = 'meta' AND status IN ('failed', 'partial') AND completed_at >= ?) AS failed_count
       FROM sync_runs WHERE type = 'meta' AND status IN ('queued', 'running')`
      )
      .bind(since),
    db
      .prepare(
        `SELECT workload, SUM(exhausted = 0) AS retries, SUM(exhausted = 1) AS exhausted
       FROM queue_failure_observations WHERE observed_at >= ? GROUP BY workload`
      )
      .bind(since),
  ])
  type OpenRow = {
    open_count: number
    oldest_at: string | null
    failed_count: number
  }
  const openRows = {
    webhook_ingest: webhooks.results[0] as OpenRow,
    meta_sync: meta.results[0] as OpenRow,
    fx_rate: null,
  }
  const workers = failures.results as {
    workload: QueueWorkload
    retries: number
    exhausted: number
  }[]
  const workloads = Object.fromEntries(
    queueWorkloads.map((workload) => {
      const row = openRows[workload]
      const counters = workers.find((entry) => entry.workload === workload)
      return [
        workload,
        {
          open: row ? { count: row.open_count, oldestAt: row.oldest_at } : null,
          failures: row?.failed_count ?? null,
          retries: counters?.retries ?? 0,
          exhausted: counters?.exhausted ?? 0,
        },
      ]
    })
  ) as QueueHealth["workloads"]
  return { checkedAt: new Date(now).toISOString(), workloads }
}
