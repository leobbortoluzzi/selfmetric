import type {
  InstallationHealth,
  RetentionSummary,
  ScheduledJob,
} from "../src/lib/installation-health"

type JobRow = {
  job: ScheduledJob
  status: "ok" | "failed"
  scheduled_at: string
  finished_at: string
  last_success_at: string | null
  changes_json: string | null
}

async function checkVault(env: Env): Promise<InstallationHealth["vault"]> {
  try {
    const binding = env.SECRET_VAULT
    return await binding.get(binding.idFromName("workspace")).health()
  } catch {
    return "unavailable"
  }
}

export async function readInstallationHealth(
  env: Env
): Promise<InstallationHealth> {
  const [migration, rows, vault] = await Promise.all([
    env.DB.prepare("SELECT MAX(name) AS name FROM d1_migrations").first<
      string | null
    >("name"),
    env.DB.prepare(
      "SELECT job, status, scheduled_at, finished_at, last_success_at, changes_json FROM scheduled_job_runs"
    ).all<JobRow>(),
    checkVault(env),
  ])
  const jobs: InstallationHealth["jobs"] = {}
  let retention: RetentionSummary | null = null
  for (const row of rows.results) {
    jobs[row.job] = {
      status: row.status,
      scheduledAt: row.scheduled_at,
      finishedAt: row.finished_at,
      lastSuccessAt: row.last_success_at,
    }
    if (row.job === "retention" && row.changes_json)
      retention = JSON.parse(row.changes_json) as RetentionSummary
  }
  return {
    checkedAt: new Date().toISOString(),
    migration,
    bindings: {
      queue: typeof env.SYNC_QUEUE?.send === "function",
      loginRateLimit: typeof env.LOGIN_RATE_LIMIT?.limit === "function",
    },
    vault,
    jobs,
    retention,
  }
}
