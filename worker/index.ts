import { consumeWebhook, recoverWebhooks } from "./webhook-connections"
import { app } from "./app"
import { ensureDatabaseSchema } from "./database"
import { scheduledTracking } from "./tracking"
import { flushCapi } from "./capi"
import { type QueueMessage } from "./messages"
import { consumeMetaSync, consumeFxRate, markMetaSyncFailed } from "./meta"
import { errorText } from "./http"

export { SecretVault } from "./vault"

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env) {
    await ensureDatabaseSchema(env.DB)
    await Promise.all([
      scheduledTracking(env, controller.scheduledTime),
      flushCapi(env),
      recoverWebhooks(env),
    ])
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
        if (message.attempts > 3 && message.body.type === "meta_sync") {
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
