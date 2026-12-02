import type { WorkerBindings } from "../types"
import { Hono } from "hono"
import { isDate, errorText } from "../http"
import { queueMetaSync } from "../meta"

const app = new Hono<WorkerBindings>()
app.post("/api/meta/sync", async (context) => {
  const body = await context.req
    .json<{ from?: string; to?: string; accountIds?: unknown }>()
    .catch(() => null)
  const from = typeof body?.from === "string" ? body.from : ""
  const to = typeof body?.to === "string" ? body.to : ""
  const accountIds: string[] = Array.isArray(body?.accountIds)
    ? [
        ...new Set(
          body.accountIds.filter(
            (value: unknown): value is string =>
              typeof value === "string" && value.length <= 80
          )
        ),
      ]
    : []
  if (!isDate(from) || !isDate(to) || from > to)
    return context.json({ error: "Informe um período válido." }, 400)
  const id = crypto.randomUUID()
  try {
    const queued = await queueMetaSync(context.env, id, from, to, accountIds)
    return context.json({ syncId: id, ...queued }, 202)
  } catch (error) {
    return context.json({ error: errorText(error) }, 400)
  }
})

app.get("/api/sync/recent", async (context) => {
  const requestedLimit = Number(context.req.query("limit") ?? 5)
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(10, Math.max(1, Math.floor(requestedLimit)))
    : 5
  const result = await context.env.DB.prepare(
    "SELECT id, type, status, date_from, date_to, requested_count, completed_count, error_message, created_at, completed_at FROM sync_runs WHERE type = 'meta' ORDER BY created_at DESC LIMIT ?"
  )
    .bind(limit)
    .all()
  return context.json({ runs: result.results })
})

app.get("/api/sync/:id", async (context) => {
  const sync = await context.env.DB.prepare(
    "SELECT id, type, status, date_from, date_to, requested_count, completed_count, error_message, created_at, started_at, completed_at FROM sync_runs WHERE id = ? AND type = 'meta'"
  )
    .bind(context.req.param("id"))
    .first()
  if (!sync)
    return context.json({ error: "Sincronização não encontrada." }, 404)
  const accounts = await context.env.DB.prepare(
    "SELECT account_id, status, rows_written, error_message, started_at, completed_at FROM sync_run_accounts WHERE sync_id = ? ORDER BY account_id"
  )
    .bind(context.req.param("id"))
    .all()
  return context.json({ ...sync, accounts: accounts.results })
})

export { app as syncRoutes }
