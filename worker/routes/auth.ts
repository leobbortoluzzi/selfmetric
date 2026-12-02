import type { WorkerBindings } from "../types"
import { Hono } from "hono"
import {
  dashboardConfigured,
  dashboardAccount,
  startDashboardSession,
} from "../auth/session"
import {
  readCookie,
  sha256,
  secretsMatch,
  createPasswordHash,
  verifyPassword,
} from "../secure-store"
import { hasSameOrigin } from "../http"

const app = new Hono<WorkerBindings>()
const setupKeyPattern = /^[a-f0-9]{64}$/

function workspaceSetupKey(env: Env) {
  const key = env.WORKSPACE_SETUP_KEY
  return typeof key === "string" && setupKeyPattern.test(key) ? key : null
}
app.get("/api/health", async (context) =>
  context.json({
    status: "ok",
    privateAccessConfigured: await dashboardConfigured(context.env),
  })
)

app.get("/api/auth/session", async (context) => {
  const account = await dashboardAccount(context.env)
  const configured = Boolean(account)
  const token = readCookie(context.req.raw, "pulso_session")
  if (!configured || !token)
    return context.json({
      configured,
      setupRequired: !configured,
      setupAvailable: !configured && Boolean(workspaceSetupKey(context.env)),
      authenticated: false,
    })
  const session = await context.env.DB.prepare(
    "SELECT token_hash FROM sessions WHERE token_hash = ? AND expires_at > ?"
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<{ token_hash: string }>()
  return context.json({
    configured,
    setupRequired: !configured,
    authenticated: Boolean(session),
  })
})

app.post("/api/auth/setup", async (context) => {
  if (!hasSameOrigin(context))
    return context.json({ error: "Origem da solicitação inválida." }, 403)
  if (await dashboardConfigured(context.env))
    return context.json({ error: "A conta administrativa já foi criada." }, 409)
  const key = workspaceSetupKey(context.env)
  if (!key)
    return context.json(
      {
        error:
          "Configure a chave de instalação no Worker antes de criar o acesso.",
      },
      503
    )
  const body = await context.req
    .json<{ setupKey?: string; password?: string; confirmPassword?: string }>()
    .catch(() => null)
  const suppliedKey =
    typeof body?.setupKey === "string" ? body.setupKey.trim() : ""
  if (
    !setupKeyPattern.test(suppliedKey) ||
    !(await secretsMatch(key, suppliedKey))
  )
    return context.json({ error: "Chave de instalação incorreta." }, 403)

  const password = typeof body?.password === "string" ? body.password : ""
  const confirmPassword =
    typeof body?.confirmPassword === "string" ? body.confirmPassword : ""
  if (password.length < 12 || password.length > 128)
    return context.json(
      { error: "Use uma senha com pelo menos 12 caracteres." },
      400
    )
  if (password !== confirmPassword)
    return context.json({ error: "As senhas não coincidem." }, 400)

  const passwordHash = await createPasswordHash(password)
  const result = await context.env.DB.prepare(
    "INSERT INTO owner_account (id, password_hash) VALUES (1, ?) ON CONFLICT(id) DO NOTHING"
  )
    .bind(passwordHash)
    .run()
  if (result.meta.changes !== 1)
    return context.json({ error: "A conta administrativa já foi criada." }, 409)

  await startDashboardSession(context)
  return context.json({ configured: true, authenticated: true }, 201)
})

app.post("/api/auth/login", async (context) => {
  if (!hasSameOrigin(context))
    return context.json({ error: "Origem da solicitação inválida." }, 403)
  const account = await dashboardAccount(context.env)
  if (!account) {
    return context.json(
      { error: "Crie a conta administrativa para acessar o workspace." },
      409
    )
  }
  const body = await context.req.json<{ password?: string }>().catch(() => null)
  const password = typeof body?.password === "string" ? body.password : ""
  if (
    password.length > 200 ||
    !(await verifyPassword(password, account.password_hash))
  ) {
    return context.json({ error: "Senha incorreta." }, 401)
  }
  await startDashboardSession(context)
  return context.json({ authenticated: true })
})

app.put("/api/auth/password", async (context) => {
  if (!hasSameOrigin(context))
    return context.json({ error: "Origem da solicitação inválida." }, 403)
  const account = await dashboardAccount(context.env)
  if (!account)
    return context.json(
      { error: "A conta administrativa não foi encontrada." },
      409
    )
  const body = await context.req
    .json<{
      currentPassword?: string
      newPassword?: string
      confirmPassword?: string
    }>()
    .catch(() => null)
  const currentPassword =
    typeof body?.currentPassword === "string" ? body.currentPassword : ""
  const newPassword =
    typeof body?.newPassword === "string" ? body.newPassword : ""
  const confirmPassword =
    typeof body?.confirmPassword === "string" ? body.confirmPassword : ""
  if (!(await verifyPassword(currentPassword, account.password_hash)))
    return context.json({ error: "A senha atual está incorreta." }, 401)
  if (newPassword.length < 12 || newPassword.length > 128)
    return context.json(
      { error: "Use uma senha com pelo menos 12 caracteres." },
      400
    )
  if (newPassword !== confirmPassword)
    return context.json({ error: "As novas senhas não coincidem." }, 400)

  const passwordHash = await createPasswordHash(newPassword)
  const result = await context.env.DB.prepare(
    "UPDATE owner_account SET password_hash = ? WHERE id = 1 AND password_hash = ?"
  )
    .bind(passwordHash, account.password_hash)
    .run()
  if (result.meta.changes !== 1)
    return context.json(
      { error: "A senha foi alterada em outra solicitação. Entre novamente." },
      409
    )
  await context.env.DB.prepare("DELETE FROM sessions").run()
  await startDashboardSession(context)
  return context.json({ changed: true })
})

app.post("/api/auth/logout", async (context) => {
  const token = readCookie(context.req.raw, "pulso_session")
  if (token)
    await context.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256(token))
      .run()
  context.header(
    "Set-Cookie",
    "pulso_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"
  )
  return context.json({ authenticated: false })
})
export { app as authRoutes }
