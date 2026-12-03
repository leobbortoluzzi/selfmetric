export const scheduledJobs = [
  "tracking",
  "capi",
  "webhooks",
  "retention",
] as const
export type ScheduledJob = (typeof scheduledJobs)[number]

export const retentionPolicies = {
  sessions: "Sessões expiradas",
  webhookSamples: "Amostras de teste após vencerem",
  webhookListeners: "Escutas de teste expiradas há 24 h",
  webhookPayloads: "Payloads de webhooks finalizados após 7 dias",
  detailedVisits: "Visitas detalhadas após 90 dias",
  detailedEvents: "Eventos detalhados após 90 dias",
  sentConversions: "Entregas CAPI enviadas após 30 dias",
  queueObservations: "Observações da fila após 48 h",
} as const
export type RetentionSummary = Record<keyof typeof retentionPolicies, number>

export type InstallationHealth = {
  checkedAt: string
  migration: string | null
  bindings: { queue: boolean; loginRateLimit: boolean }
  vault: "ready" | "empty" | "invalid" | "unavailable"
  jobs: Partial<
    Record<
      ScheduledJob,
      {
        status: "ok" | "failed"
        scheduledAt: string
        finishedAt: string
        lastSuccessAt: string | null
      }
    >
  >
  retention: RetentionSummary | null
}
