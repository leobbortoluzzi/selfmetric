import type { WorkerContext } from "../types"
import { randomToken, sha256 } from "../secure-store"

export async function dashboardAccount(env: Env) {
  return env.DB.prepare(
    "SELECT password_hash FROM owner_account WHERE id = 1"
  ).first<{ password_hash: string }>()
}

export async function dashboardConfigured(env: Env) {
  return Boolean(await dashboardAccount(env))
}

export async function startDashboardSession(context: WorkerContext) {
  const token = randomToken()
  const tokenHash = await sha256(token)
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
  await context.env.DB.batch([
    context.env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(
      new Date().toISOString()
    ),
    context.env.DB.prepare(
      "INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)"
    ).bind(tokenHash, expiresAt),
  ])
  const secure =
    new URL(context.req.url).protocol === "https:" ? "; Secure" : ""
  context.header(
    "Set-Cookie",
    `pulso_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`
  )
}
