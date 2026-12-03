import {
  scheduledJobs,
  type RetentionSummary,
  type ScheduledJob,
} from "../src/lib/installation-health"
import { flushCapi } from "./capi"
import { runRetention } from "./retention"
import { scheduledTracking } from "./tracking"
import { recoverWebhooks } from "./webhook-connections"

export async function runScheduledJobs(env: Env, timestamp: number) {
  const tasks: Record<ScheduledJob, () => Promise<void | RetentionSummary>> = {
    tracking: () => scheduledTracking(env, timestamp),
    capi: () => flushCapi(env),
    webhooks: () => recoverWebhooks(env),
    retention: () => runRetention(env.DB, timestamp),
  }
  const scheduledAt = new Date(timestamp).toISOString()
  const outcomes = await Promise.allSettled(
    scheduledJobs.map(async (job) => {
      let changes: void | RetentionSummary = undefined
      let success = true
      try {
        changes = await tasks[job]()
      } catch {
        success = false
        console.error("scheduled_job_failed", { job })
      }
      const finishedAt = new Date().toISOString()
      await env.DB.prepare(
        `INSERT INTO scheduled_job_runs
      (job, scheduled_at, finished_at, status, last_success_at, changes_json) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (job) DO UPDATE SET scheduled_at = excluded.scheduled_at,
        finished_at = excluded.finished_at, status = excluded.status,
        last_success_at = COALESCE(excluded.last_success_at, scheduled_job_runs.last_success_at),
        changes_json = COALESCE(excluded.changes_json, scheduled_job_runs.changes_json)
      WHERE excluded.scheduled_at >= scheduled_job_runs.scheduled_at`
      )
        .bind(
          job,
          scheduledAt,
          finishedAt,
          success ? "ok" : "failed",
          success ? finishedAt : null,
          changes ? JSON.stringify(changes) : null
        )
        .run()
      return success
    })
  )
  if (
    outcomes.some((outcome) => outcome.status === "rejected" || !outcome.value)
  )
    throw new Error("Uma ou mais tarefas agendadas falharam.")
}
