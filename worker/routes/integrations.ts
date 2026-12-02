import { Hono } from "hono"
import type { WorkerBindings } from "../types"
const app = new Hono<WorkerBindings>()
app.get("/api/integrations", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT COUNT(*) AS count FROM meta_connections WHERE status='active'"
  ).first<{ count: number }>()
  return c.json({
    integrations: row?.count ? [{ provider: "meta", has_token: 1 }] : [],
  })
})
export { app as integrationRoutes }
