import type { WorkerBindings } from "../types"
import { Hono } from "hono"
import { ensureDatabaseSchema } from "../database"
import { hasSameOrigin } from "../http"
import { dashboardConfigured } from "../auth/session"
import { readCookie, sha256 } from "../secure-store"
import { checkLoginRateLimit } from "../auth/login-rate-limit"

const app = new Hono<WorkerBindings>()
app.use("/api/*", async (context, next) => {
  const path = context.req.path
  const isPublic =
    path === "/api/health" ||
    path === "/api/auth/setup" ||
    path === "/api/auth/login" ||
    path === "/api/auth/session" ||
    (context.req.method === "POST" &&
      /^\/api\/webhooks\/(receive|test)\/[A-Za-z0-9_-]{43}$/.test(path)) ||
    ["/api/collector/config", "/api/collector/collect"].includes(path)
  if (!isPublic || path.startsWith("/api/auth/"))
    context.header("Cache-Control", "no-store")
  if (
    !isPublic &&
    !["GET", "HEAD", "OPTIONS"].includes(context.req.method) &&
    !hasSameOrigin(context)
  )
    return context.json({ error: "Origem da solicitação inválida." }, 403)

  if (path === "/api/auth/login" && context.req.method === "POST") {
    if (!hasSameOrigin(context))
      return context.json({ error: "Origem da solicitação inválida." }, 403)
    const rejection = await checkLoginRateLimit(context)
    if (rejection) return rejection
  }

  await ensureDatabaseSchema(context.env.DB)
  if (isPublic) return next()

  if (!(await dashboardConfigured(context.env))) {
    return context.json(
      { error: "O acesso privado ainda não foi configurado no Worker." },
      503
    )
  }
  const token = readCookie(context.req.raw, "pulso_session")
  if (!token)
    return context.json(
      { error: "Faça login para continuar.", code: "SESSION_REQUIRED" },
      401
    )
  const tokenHash = await sha256(token)
  const session = await context.env.DB.prepare(
    "SELECT token_hash FROM sessions WHERE token_hash = ? AND expires_at > ?"
  )
    .bind(tokenHash, new Date().toISOString())
    .first<{ token_hash: string }>()
  if (!session)
    return context.json(
      {
        error: "Sua sessão expirou. Entre novamente.",
        code: "SESSION_REQUIRED",
      },
      401
    )
  await next()
})

export { app as accessMiddleware }
