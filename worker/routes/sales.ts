import type { WorkerBindings } from "../types"
import { Hono } from "hono"
import { readReportScope } from "../http"
import {
  querySales,
  type SalesStatusFilter,
  type SalesAttributionFilter,
} from "../sales-query"

const app = new Hono<WorkerBindings>()
app.get("/api/sales", async (context) => {
  const scope = readReportScope(context, "A lista de vendas")
  if ("error" in scope) return context.json({ error: scope.error }, 400)
  const { from, to, accountIds, gateway, product } = scope
  const requestedStatus = context.req.query("status") ?? "all"
  const validStatuses = new Set([
    "all",
    "approved",
    "refunded",
    "chargeback",
    "pending",
    "refused",
    "canceled",
  ])
  if (!validStatuses.has(requestedStatus))
    return context.json({ error: "Status de venda inválido." }, 400)
  const attribution = context.req.query("attribution") ?? "all"
  if (!new Set(["all", "matched", "unmatched"]).has(attribution))
    return context.json({ error: "Filtro de atribuição inválido." }, 400)
  const query = context.req.query("q")?.trim().slice(0, 100) ?? ""
  const rawLimit = Number(context.req.query("limit") ?? 50)
  const rawOffset = Number(context.req.query("offset") ?? 0)
  const limit = Number.isFinite(rawLimit)
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : 50
  const offset = Number.isFinite(rawOffset)
    ? Math.max(0, Math.floor(rawOffset))
    : 0
  return context.json(
    await querySales(context.env.DB, {
      from,
      to,
      accountIds,
      provider: gateway,
      product,
      status: requestedStatus as SalesStatusFilter,
      attribution: attribution as SalesAttributionFilter,
      query,
      limit,
      offset,
    })
  )
})
app.get("/api/sales/:id", async (c) => {
  const id = Number(c.req.param("id"))
  if (!Number.isSafeInteger(id) || id < 1)
    return c.json({ error: "Pedido não encontrado." }, 404)
  const sale = await c.env.DB.prepare(
    "SELECT s.*,a.name AS account_name FROM sales s LEFT JOIN ad_accounts a ON a.id=s.account_id WHERE s.id=?"
  )
    .bind(id)
    .first()
  if (!sale) return c.json({ error: "Pedido não encontrado." }, 404)
  c.header("Cache-Control", "no-store")
  return c.json({ sale })
})
export { app as salesRoutes }
