import type { RetentionSummary } from "../src/lib/installation-health"

const dayMs = 24 * 60 * 60 * 1000
// Bound the write work each tick. The next tick resumes from the oldest rows.
const batchSize = 1000

export async function runRetention(
  db: D1Database,
  timestamp: number
): Promise<RetentionSummary> {
  const cutoff = (days: number) =>
    new Date(timestamp - days * dayMs).toISOString()
  const statements: Record<keyof RetentionSummary, D1PreparedStatement> = {
    sessions: db
      .prepare(
        `DELETE FROM sessions WHERE token_hash IN
      (SELECT token_hash FROM sessions WHERE expires_at <= ? ORDER BY expires_at LIMIT ?)`
      )
      .bind(cutoff(0), batchSize),
    webhookSamples: db
      .prepare(
        `DELETE FROM webhook_samples WHERE id IN
      (SELECT id FROM webhook_samples WHERE expires_at <= ? ORDER BY expires_at LIMIT ?)`
      )
      .bind(cutoff(0), batchSize),
    webhookListeners: db
      .prepare(
        `DELETE FROM webhook_sessions WHERE id IN
      (SELECT id FROM webhook_sessions WHERE expires_at < ? ORDER BY expires_at LIMIT ?)`
      )
      .bind(cutoff(1), batchSize),
    webhookPayloads: db
      .prepare(
        `UPDATE webhook_deliveries SET payload_ciphertext = NULL WHERE id IN
      (SELECT id FROM webhook_deliveries WHERE received_at < ? AND payload_ciphertext IS NOT NULL
       AND status NOT IN ('pending', 'processing') ORDER BY received_at LIMIT ?)`
      )
      .bind(cutoff(7), batchSize),
    detailedVisits: db
      .prepare(
        `DELETE FROM tracking_visits WHERE event_id IN
      (SELECT event_id FROM tracking_visits WHERE occurred_at < ? ORDER BY occurred_at LIMIT ?)`
      )
      .bind(cutoff(90), batchSize),
    detailedEvents: db
      .prepare(
        `DELETE FROM tracking_events WHERE event_id IN
      (SELECT event_id FROM tracking_events WHERE occurred_at < ? ORDER BY occurred_at LIMIT ?)`
      )
      .bind(cutoff(90), batchSize),
    sentConversions: db
      .prepare(
        `DELETE FROM capi_deliveries WHERE id IN
      (SELECT id FROM capi_deliveries WHERE status = 'sent' AND sent_at < ? ORDER BY sent_at LIMIT ?)`
      )
      .bind(cutoff(30), batchSize),
    // D1 tables here are ordinary SQLite rowid tables, including the composite PK below.
    queueObservations: db
      .prepare(
        `DELETE FROM queue_failure_observations WHERE rowid IN
      (SELECT rowid FROM queue_failure_observations WHERE observed_at < ? ORDER BY observed_at LIMIT ?)`
      )
      .bind(cutoff(2), batchSize),
  }
  const entries = Object.entries(statements)
  const results = await db.batch(entries.map(([, statement]) => statement))
  return Object.fromEntries(
    entries.map(([key], index) => [key, results[index].meta.changes])
  ) as RetentionSummary
}
