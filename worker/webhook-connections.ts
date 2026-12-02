import {
  defaultWebhookConfig,
  mapWebhook,
  validateWebhookConfig,
  webhookPlatforms,
  type WebhookProvider,
} from "../src/lib/webhook-config"
import {
  decryptSecret,
  encryptSecret,
  randomToken,
  secretsMatch,
  sha256,
} from "./secure-store"
import { ingestSale } from "./webhooks"

export type Connection = {
  id: string
  name: string
  provider: WebhookProvider
  platform_name: string
  source_id: string
  status: "draft" | "active" | "paused"
  token_ciphertext: string
  token_hash: string
  secret_ciphertext: string | null
  auth_mode: string
  draft_json: string
  active_version: string | null
  created_at: string
  last_received_at: string | null
}
export async function connectionView(
  env: Env,
  connection: Connection,
  origin: string
) {
  return {
    id: connection.id,
    name: connection.name,
    provider: connection.provider,
    platform_name: connection.platform_name,
    source_id: connection.source_id,
    status: connection.status,
    auth_mode: connection.auth_mode,
    has_secret: !!connection.secret_ciphertext,
    config: JSON.parse(connection.draft_json),
    active_version: connection.active_version,
    last_received_at: connection.last_received_at,
    created_at: connection.created_at,
    url: `${origin}/api/webhooks/receive/${await decryptSecret(connection.token_ciphertext, env)}`,
  }
}
export async function getConnection(env: Env, id: string) {
  return env.DB.prepare(
    "SELECT * FROM webhook_connections WHERE id = ? AND deleted_at IS NULL"
  )
    .bind(id)
    .first<Connection>()
}
export async function createConnection(
  env: Env,
  input: Record<string, unknown>
) {
  const name = String(input.name ?? "").trim()
  const provider = String(input.provider ?? "") as WebhookProvider
  if (!name || name.length > 100 || !Object.hasOwn(webhookPlatforms, provider))
    throw new Error("Informe nome e plataforma válidos.")
  const platformName =
    provider === "generic"
      ? String(input.platform_name ?? "").trim()
      : webhookPlatforms[provider]
  if (!platformName || platformName.length > 80)
    throw new Error("Informe o nome da plataforma.")
  const id = crypto.randomUUID(),
    token = randomToken(),
    sourceId = crypto.randomUUID()
  const now = new Date().toISOString()
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO webhook_origins(id, provider, name, platform_name) VALUES (?, ?, ?, ?)"
    ).bind(sourceId, provider, name, platformName),
    env.DB.prepare(
      "INSERT INTO webhook_connections(id,name,provider,platform_name,source_id,token_hash,token_ciphertext,draft_json,created_at) VALUES (?,?,?,?,?,?,?,?,?)"
    ).bind(
      id,
      name,
      provider,
      platformName,
      sourceId,
      await sha256(token),
      await encryptSecret(token, env),
      JSON.stringify(defaultWebhookConfig(provider)),
      now
    ),
  ])
  return (await getConnection(env, id))!
}
export async function verifyWebhook(
  env: Env,
  connection: Connection,
  request: Request,
  raw: string
) {
  if (connection.auth_mode === "url") return true
  if (!connection.secret_ciphertext) return false
  const secret = await decryptSecret(connection.secret_ciphertext, env)
  if (connection.auth_mode === "hotmart")
    return secretsMatch(secret, request.headers.get("X-HOTMART-HOTTOK") ?? "")
  if (connection.auth_mode !== "cakto") return false
  const signature = request.headers.get("X-Cakto-Signature")
  if (!signature)
    return secretsMatch(
      secret,
      String((JSON.parse(raw) as Record<string, unknown>).secret ?? "")
    )
  const timestamp = request.headers.get("X-Cakto-Timestamp") ?? ""
  if (
    !/^\d+$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    return false
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  )
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${raw}`)
  )
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
  return secretsMatch(`v1=${hex}`, signature)
}
export async function dispatchWebhook(env: Env, id: string) {
  try {
    await env.SYNC_QUEUE.send({ type: "webhook_ingest", deliveryId: id })
  } catch {
    /* The durable delivery is the outbox. Cron retries dispatch. */
  }
}
export async function consumeWebhook(env: Env, id: string) {
  const now = new Date().toISOString()
  const claim = await env.DB.prepare(
    "UPDATE webhook_deliveries SET status='processing', attempts=attempts+1, lease_until=?, updated_at=? WHERE id=? AND (status='pending' OR (status='processing' AND lease_until < ?)) RETURNING *"
  )
    .bind(new Date(Date.now() + 60000).toISOString(), now, id, now)
    .first<{
      connection_id: string
      version_id: string
      source_id: string
      payload_ciphertext: string
      cursor: number
      attempts: number
      result_json: string
    }>()
  if (!claim) return
  try {
    const connection = await env.DB.prepare(
      "SELECT * FROM webhook_connections WHERE id=?"
    )
      .bind(claim.connection_id)
      .first<Connection>()
    const version = await env.DB.prepare(
      "SELECT config_json FROM webhook_versions WHERE id=?"
    )
      .bind(claim.version_id)
      .first<{ config_json: string }>()
    if (!connection || !version)
      throw new Error("Configuração da entrega indisponível.")
    const payload = JSON.parse(
      await decryptSecret(claim.payload_ciphertext, env)
    )
    const events = mapWebhook(
      validateWebhookConfig(JSON.parse(version.config_json)),
      payload
    )
    const results = JSON.parse(claim.result_json) as unknown[]
    // Bound work per message. Each cursor checkpoint survives retries.
    const end = Math.min(events.length, claim.cursor + 10)
    for (let index = claim.cursor; index < end; index++) {
      const event = events[index]
      if (event.errors.length && event.action !== "unsupported")
        throw new Error(`Pedido ${index + 1}: ${event.errors.join(" ")}`)
      const result = event.body
        ? await ingestSale(env, connection.provider, event.body, true, {
            sourceId: claim.source_id,
            webhookId: connection.id,
            platformName: connection.platform_name,
          })
        : { ignored: event.action }
      results.push({ event: event.event, action: event.action, ...result })
      await env.DB.prepare(
        "UPDATE webhook_deliveries SET cursor=?, result_json=?, updated_at=? WHERE id=?"
      )
        .bind(index + 1, JSON.stringify(results), new Date().toISOString(), id)
        .run()
    }
    const done = end === events.length
    const status = !done
      ? "pending"
      : results.some(
            (item) => (item as { ignored?: string }).ignored === "unsupported"
          )
        ? "unsupported"
        : "processed"
    await env.DB.prepare(
      "UPDATE webhook_deliveries SET status=?, lease_until=NULL, error=NULL, updated_at=? WHERE id=?"
    )
      .bind(status, new Date().toISOString(), id)
      .run()
    if (!done) await dispatchWebhook(env, id)
  } catch (error) {
    const invalidMapping =
      error instanceof Error &&
      /^(Pedido |Configuração |Máximo)/.test(error.message)
    const retry = !invalidMapping && claim.attempts < 5
    await env.DB.prepare(
      "UPDATE webhook_deliveries SET status=?, error=?, lease_until=NULL, updated_at=? WHERE id=?"
    )
      .bind(
        retry ? "pending" : "failed",
        invalidMapping
          ? error.message
          : "Falha temporária no processamento. A entrega permanece disponível para reprocessamento.",
        new Date().toISOString(),
        id
      )
      .run()
    // Redact payloads and provider secrets from Queue error logs.
    if (retry) throw new Error("webhook_processing_retry", { cause: error })
  }
}
export async function recoverWebhooks(env: Env) {
  const now = new Date().toISOString()
  const pending = await env.DB.prepare(
    "SELECT id FROM webhook_deliveries WHERE (status='pending' AND updated_at < ?) OR (status='processing' AND lease_until < ?) LIMIT 100"
  )
    .bind(new Date(Date.now() - 60000).toISOString(), now)
    .all<{ id: string }>()
  for (const row of pending.results) await dispatchWebhook(env, row.id)
  await env.DB.batch([
    env.DB.prepare("DELETE FROM webhook_samples WHERE expires_at < ?").bind(
      now
    ),
    env.DB.prepare("DELETE FROM webhook_sessions WHERE expires_at < ?").bind(
      new Date(Date.now() - 86400000).toISOString()
    ),
    env.DB.prepare(
      "UPDATE webhook_deliveries SET payload_ciphertext=NULL WHERE received_at < ? AND status NOT IN ('pending','processing')"
    ).bind(new Date(Date.now() - 7 * 86400000).toISOString()),
  ])
}
