import type { WorkerContext } from "../types"

const retryAfter = "60"
const edgeIp = /^[0-9a-f:.]{2,45}$/i

export async function checkLoginRateLimit(context: WorkerContext) {
  // The Cloudflare edge supplies this header. Never use client-controlled
  // forwarding headers as a fallback. Local/direct requests share one bucket.
  const ip = context.req.header("CF-Connecting-IP")?.trim() ?? ""
  const key = `selfmetric-login:${edgeIp.test(ip) ? ip.toLowerCase() : "unknown"}`
  try {
    const { success } = await context.env.LOGIN_RATE_LIMIT.limit({ key })
    if (success) return null
    context.header("Retry-After", retryAfter)
    return context.json(
      {
        error:
          "Muitas tentativas de login. Aguarde um minuto e tente novamente.",
      },
      429
    )
  } catch {
    // Refuse new login attempts if the protection is unavailable. Existing
    // sessions, setup and integration traffic do not use this binding.
    console.warn("login_rate_limit_unavailable")
    context.header("Retry-After", retryAfter)
    return context.json(
      {
        error:
          "O login está temporariamente indisponível. Tente novamente em um minuto.",
      },
      503
    )
  }
}
