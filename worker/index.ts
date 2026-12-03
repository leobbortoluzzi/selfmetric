import { consumeWebhook } from "./webhook-connections"
import { app } from "./app"
import { ensureDatabaseSchema } from "./database"
import { runScheduledJobs } from "./scheduled"
import { type QueueMessage } from "./messages"
import { consumeMetaSync, consumeFxRate, markMetaSyncFailed } from "./meta"
import { errorText } from "./http"
import {
  recordQueueFailure,
  SYNC_QUEUE_MAX_ATTEMPTS,
} from "./queue-health"

export { SecretVault } from "./vault"

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env) {
    await ensureDatabaseSchema(env.DB)
    await runScheduledJobs(env, controller.scheduledTime)
  },
  async queue(batch: MessageBatch<QueueMessage>, env: Env) {
    for (const message of batch.messages) {
      try {
        await ensureDatabaseSchema(env.DB)
        if (message.body.type === "meta_sync")
          await consumeMetaSync(env, message.body)
        else if (message.body.type === "webhook_ingest")
          await consumeWebhook(env, message.body.deliveryId)
        else await consumeFxRate(env, message.body)
        message.ack()
      } catch (error) {
        console.error("queue_message_failed", {
          type: message.body.type,
          syncId:
            message.body.type === "meta_sync" ? message.body.syncId : undefined,
          message: errorText(error),
        })
        const exhausted = message.attempts >= SYNC_QUEUE_MAX_ATTEMPTS
        try {
          await recordQueueFailure(env.DB, message, exhausted)
        } catch {
          // Telemetry must not prevent a retry, even when D1 is unavailable.
          console.warn("queue_observation_failed", { type: message.body.type })
        }
        if (exhausted && message.body.type === "meta_sync") {
          try {
            await markMetaSyncFailed(env, message.body, error)
          } catch (progressError) {
            console.error("queue_progress_failed", {
              syncId: message.body.syncId,
              message: errorText(progressError),
            })
          }
        }
        message.retry({ delaySeconds: 30 })
      }
    }
  },
} satisfies ExportedHandler<Env, QueueMessage>
