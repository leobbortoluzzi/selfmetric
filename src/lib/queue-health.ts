export const queueWorkloads = [
  "webhook_ingest",
  "meta_sync",
  "fx_rate",
] as const
export type QueueWorkload = (typeof queueWorkloads)[number]

export type QueueHealth = {
  checkedAt: string
  workloads: Record<
    QueueWorkload,
    {
      // Work tracked in D1, not the physical Cloudflare queue depth.
      open: { count: number; oldestAt: string | null } | null
      // Webhook deliveries or Meta runs that ended in an application error.
      failures: number | null
      retries: number
      exhausted: number
    }
  >
}
