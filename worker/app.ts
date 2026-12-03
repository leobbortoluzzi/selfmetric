import { metaConnectionRoutes } from "./meta-connections"
import { capiRoutes } from "./capi"
import { visitRoutes } from "./journeys"
import type { WorkerBindings } from "./types"
import { Hono } from "hono"
import { trackingRoutes, collectorRoutes, reportRoutes } from "./tracking"
import { accessMiddleware } from "./middleware/access"
import { authRoutes } from "./routes/auth"
import { integrationRoutes } from "./routes/integrations"
import { analyticsRoutes } from "./routes/analytics"
import { syncRoutes } from "./routes/sync"
import { salesRoutes } from "./routes/sales"
import { webhookRoutes } from "./routes/webhooks"
import { readQueueHealth } from "./queue-health"
import { readInstallationHealth } from "./installation-health"

export const app = new Hono<WorkerBindings>()

app.onError((error, context) => {
  console.error("request_failed", {
    route: context.req.path.startsWith("/api/webhooks/")
      ? "/api/webhooks/[redacted]"
      : context.req.path,
    message: error instanceof Error ? error.message : "unknown_error",
  })
  return context.json(
    { error: "Ocorreu um erro ao processar a solicitação." },
    500
  )
})

app.route("/", accessMiddleware)
app.route("/", authRoutes)
app.route("/", integrationRoutes)
app.route("/", analyticsRoutes)
app.route("/", syncRoutes)
app.route("/", salesRoutes)
app.route("/", webhookRoutes)
app.get("/api/operations/queue", async (context) =>
  context.json(await readQueueHealth(context.env.DB))
)

app.get("/api/operations/installation", async (context) =>
  context.json(await readInstallationHealth(context.env))
)

app.route("/api/meta-connections", metaConnectionRoutes)
app.route("/api/pixels", capiRoutes)
app.route("/api/visits", visitRoutes)
app.route("/api/tracking", trackingRoutes)

app.route("/api/collector", collectorRoutes)

app.route("/api/analytics", reportRoutes)

app.notFound((context) => context.json({ error: "Rota não encontrada." }, 404))
