import { Hono } from "hono"
import type { WorkerBindings } from "../types"
import {
  connectionView,
  createConnection,
  dispatchWebhook,
  getConnection,
  verifyWebhook,
  type Connection,
} from "../webhook-connections"
import {
  decryptSecret,
  encryptSecret,
  randomToken,
  sha256,
} from "../secure-store"
import {
  defaultWebhookConfig,
  mapWebhook,
  validateWebhookConfig,
} from "../../src/lib/webhook-config"
import { hasSameOrigin } from "../http"

async function readBoundedBody(request: Request) {
  if (!request.body) return ""
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0,
    raw = ""
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > 262144) {
        await reader.cancel()
        return null
      }
      raw += decoder.decode(chunk.value, { stream: true })
    }
    return raw + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}
const app = new Hono<WorkerBindings>()
app.use("/api/webhook-connections/*", async (c, next) => {
  c.header("Cache-Control", "no-store")
  if (!["GET", "HEAD"].includes(c.req.method) && !hasSameOrigin(c))
    return c.json({ error: "Origem da solicitação inválida." }, 403)
  await next()
})
app.onError((error, c) =>
  c.json(
    {
      error:
        error instanceof Error && !error.message.includes("D1")
          ? error.message
          : "Não foi possível concluir a operação.",
    },
    400
  )
)
app.get("/api/gateway-options", async (c) => {
  c.header("Cache-Control", "no-store")
  const result = await c.env.DB.prepare(
    "SELECT DISTINCT platform_name FROM webhook_connections WHERE deleted_at IS NULL UNION SELECT DISTINCT platform_name FROM sales WHERE platform_name IS NOT NULL"
  ).all<{ platform_name: string }>()
  return c.json({ platforms: result.results.map((row) => row.platform_name) })
})
app.get("/api/webhook-connections", async (c) => {
  c.header("Cache-Control", "no-store")
  const rows = await c.env.DB.prepare(
    "SELECT * FROM webhook_connections WHERE deleted_at IS NULL ORDER BY created_at DESC"
  ).all<Connection>()
  const origins = await c.env.DB.prepare(
    "SELECT * FROM webhook_origins ORDER BY name"
  ).all()
  return c.json({
    connections: await Promise.all(
      rows.results.map((row) =>
        connectionView(c.env, row, new URL(c.req.url).origin)
      )
    ),
    origins: origins.results,
  })
})
app.post("/api/webhook-connections", async (c) => {
  if (!hasSameOrigin(c))
    return c.json({ error: "Origem da solicitação inválida." }, 403)
  const connection = await createConnection(c.env, await c.req.json())
  return c.json(
    await connectionView(c.env, connection, new URL(c.req.url).origin),
    201
  )
})
app.get("/api/webhook-connections/:id", async (c) => {
  const connection = await getConnection(c.env, c.req.param("id"))
  if (!connection) return c.json({ error: "Webhook não encontrado." }, 404)
  return c.json(
    await connectionView(c.env, connection, new URL(c.req.url).origin)
  )
})
app.put("/api/webhook-connections/:id", async (c) => {
  const connection = await getConnection(c.env, c.req.param("id"))
  if (!connection) return c.json({ error: "Webhook não encontrado." }, 404)
  const input = await c.req.json<Record<string, unknown>>()
  const config = validateWebhookConfig(
    input.config ?? JSON.parse(connection.draft_json)
  )
  const name = String(input.name ?? connection.name).trim()
  if (!name || name.length > 100) throw new Error("Informe um nome válido.")
  const mode = String(input.auth_mode ?? connection.auth_mode)
  if (mode !== "url" && mode !== connection.provider)
    throw new Error("Autenticação incompatível com a plataforma.")
  if (!["url", "hotmart", "cakto"].includes(mode))
    throw new Error("Use a URL secreta para esta plataforma.")
  if (typeof input.secret === "string" && input.secret.length > 500)
    throw new Error("O segredo aceita até 500 caracteres.")
  const secret =
    typeof input.secret === "string" && input.secret
      ? await encryptSecret(input.secret, c.env)
      : connection.secret_ciphertext
  if (mode !== "url" && !secret)
    throw new Error("Informe o token da plataforma.")
  let source = connection.source_id
  if (typeof input.source_id === "string" && input.source_id !== source) {
    if (connection.active_version)
      throw new Error(
        "A origem não pode mudar depois da primeira ativação. Crie outra conexão."
      )
    const row = await c.env.DB.prepare(
      "SELECT provider, platform_name FROM webhook_origins WHERE id=?"
    )
      .bind(input.source_id)
      .first<{ provider: string; platform_name: string }>()
    if (
      row?.provider !== connection.provider ||
      row.platform_name !== connection.platform_name
    )
      throw new Error("Selecione uma origem da mesma plataforma.")
    source = input.source_id
  }
  const statements: D1PreparedStatement[] = []
  let version = connection.active_version
  let status = connection.status
  if (input.activate === true) {
    if (
      !config.rules.some((rule) => rule.action === "approved") ||
      !(config.fields.orderId?.path || config.fields.orderId?.constant) ||
      !(config.fields.event?.path || config.fields.event?.constant) ||
      !(
        config.fields.purchaseDate?.path || config.fields.purchaseDate?.constant
      )
    )
      throw new Error(
        "Mapeie pedido, evento, data da compra e pelo menos uma regra de compra aprovada."
      )
    if (
      connection.provider === "generic" ||
      connection.provider === "cartpanda" ||
      typeof input.sample_id === "string"
    ) {
      const sample = await c.env.DB.prepare(
        "SELECT s.payload_ciphertext FROM webhook_samples s JOIN webhook_sessions t ON t.id=s.session_id WHERE t.connection_id=? AND s.expires_at > ? AND (? IS NULL OR s.id=?) ORDER BY s.received_at DESC LIMIT 1"
      )
        .bind(
          connection.id,
          new Date().toISOString(),
          typeof input.sample_id === "string" ? input.sample_id : null,
          typeof input.sample_id === "string" ? input.sample_id : null
        )
        .first<{ payload_ciphertext: string }>()
      if (!sample)
        throw new Error(
          "Ouça e valide um evento antes de ativar esta plataforma."
        )
      const preview = mapWebhook(
        config,
        JSON.parse(await decryptSecret(sample.payload_ciphertext, c.env))
      )
      if (
        !preview.length ||
        preview.some((item) => item.errors.length || !item.body)
      )
        throw new Error(
          "A amostra precisa gerar pedidos válidos antes da ativação."
        )
    }
    version = crypto.randomUUID()
    status = "active"
    statements.push(
      c.env.DB.prepare(
        "INSERT INTO webhook_versions(id,connection_id,config_json,created_at) VALUES (?,?,?,?)"
      ).bind(
        version,
        connection.id,
        JSON.stringify(config),
        new Date().toISOString()
      )
    )
  } else if (input.status === "paused") status = "paused"
  statements.push(
    c.env.DB.prepare(
      "UPDATE webhook_connections SET name=?,source_id=?,auth_mode=?,secret_ciphertext=?,draft_json=?,active_version=?,status=? WHERE id=?"
    ).bind(
      name,
      source,
      mode,
      secret,
      JSON.stringify(config),
      version,
      status,
      connection.id
    )
  )
  await c.env.DB.batch(statements)
  return c.json(
    await connectionView(
      c.env,
      (await getConnection(c.env, connection.id))!,
      new URL(c.req.url).origin
    )
  )
})
app.delete("/api/webhook-connections/:id", async (c) => {
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE webhook_connections SET deleted_at=?,status='paused' WHERE id=?"
    ).bind(new Date().toISOString(), c.req.param("id")),
    c.env.DB.prepare(
      "UPDATE webhook_sessions SET stopped_at=? WHERE connection_id=?"
    ).bind(new Date().toISOString(), c.req.param("id")),
  ])
  return c.json({ deleted: true })
})
app.post("/api/webhook-connections/:id/defaults", async (c) => {
  const connection = await getConnection(c.env, c.req.param("id"))
  if (!connection) return c.json({ error: "Webhook não encontrado." }, 404)
  return c.json({ config: defaultWebhookConfig(connection.provider) })
})
app.post("/api/webhook-connections/:id/preview", async (c) => {
  const connection = await getConnection(c.env, c.req.param("id"))
  if (!connection) return c.json({ error: "Webhook não encontrado." }, 404)
  const input = await c.req.json<{ config: unknown; sample_id: string }>()
  const sample = await c.env.DB.prepare(
    "SELECT s.payload_ciphertext FROM webhook_samples s JOIN webhook_sessions t ON t.id=s.session_id WHERE s.id=? AND t.connection_id=? AND s.expires_at > ?"
  )
    .bind(input.sample_id, connection.id, new Date().toISOString())
    .first<{ payload_ciphertext: string }>()
  if (!sample)
    return c.json({ error: "Amostra não encontrada ou expirada." }, 404)
  return c.json({
    events: mapWebhook(
      validateWebhookConfig(input.config),
      JSON.parse(await decryptSecret(sample.payload_ciphertext, c.env))
    ),
  })
})
app.post("/api/webhook-connections/:id/listen", async (c) => {
  const connection = await getConnection(c.env, c.req.param("id"))
  if (!connection) return c.json({ error: "Webhook não encontrado." }, 404)
  const now = new Date().toISOString(),
    expires = new Date(Date.now() + 300000).toISOString(),
    id = crypto.randomUUID(),
    token = randomToken()
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE webhook_sessions SET stopped_at=? WHERE connection_id=? AND stopped_at IS NULL"
    ).bind(now, connection.id),
    c.env.DB.prepare(
      "INSERT INTO webhook_sessions(id,connection_id,token_hash,token_ciphertext,expires_at,created_at) VALUES (?,?,?,?,?,?)"
    ).bind(
      id,
      connection.id,
      await sha256(token),
      await encryptSecret(token, c.env),
      expires,
      now
    ),
  ])
  return c.json({
    id,
    expires_at: expires,
    url: `${new URL(c.req.url).origin}/api/webhooks/test/${token}`,
  })
})
app.delete("/api/webhook-connections/:id/listen", async (c) => {
  await c.env.DB.prepare(
    "UPDATE webhook_sessions SET stopped_at=? WHERE connection_id=?"
  )
    .bind(new Date().toISOString(), c.req.param("id"))
    .run()
  return c.json({ stopped: true })
})
app.get("/api/webhook-connections/:id/samples", async (c) => {
  const now = new Date().toISOString()
  const rows = await c.env.DB.prepare(
    "SELECT s.id,s.payload_ciphertext,s.received_at FROM webhook_samples s JOIN webhook_sessions t ON t.id=s.session_id WHERE t.connection_id=? AND s.expires_at > ? ORDER BY s.received_at DESC LIMIT 30"
  )
    .bind(c.req.param("id"), now)
    .all<{ id: string; payload_ciphertext: string; received_at: string }>()
  return c.json({
    samples: await Promise.all(
      rows.results.map(async (row) => ({
        id: row.id,
        received_at: row.received_at,
        payload: JSON.parse(await decryptSecret(row.payload_ciphertext, c.env)),
      }))
    ),
  })
})
app.get("/api/webhook-connections/:id/events", async (c) => {
  const rows = await c.env.DB.prepare(
    "SELECT id,status,cursor,attempts,result_json,error,received_at,version_id,payload_ciphertext IS NOT NULL AS can_retry FROM webhook_deliveries WHERE connection_id=? ORDER BY received_at DESC LIMIT 100"
  )
    .bind(c.req.param("id"))
    .all()
  return c.json({ events: rows.results })
})
app.post("/api/webhook-connections/:id/events/:event/retry", async (c) => {
  const connection = await getConnection(c.env, c.req.param("id"))
  if (!connection?.active_version)
    return c.json(
      { error: "Ative uma configuração antes de reprocessar." },
      400
    )
  const changed = await c.env.DB.prepare(
    "UPDATE webhook_deliveries SET status='pending',version_id=?,cursor=0,result_json='[]',error=NULL,updated_at=? WHERE id=? AND connection_id=? AND status IN ('failed','unsupported') AND payload_ciphertext IS NOT NULL"
  )
    .bind(
      connection.active_version,
      new Date().toISOString(),
      c.req.param("event"),
      connection.id
    )
    .run()
  if (!changed.meta.changes)
    return c.json({ error: "Entrega indisponível para reprocessamento." }, 409)
  await dispatchWebhook(c.env, c.req.param("event"))
  return c.json({ queued: true })
})
app.post("/api/webhooks/:channel/:token", async (c) => {
  c.header("Cache-Control", "no-store")
  const channel = c.req.param("channel")
  if (channel !== "receive" && channel !== "test")
    return c.json({ error: "Rota não encontrada." }, 404)
  if (Number(c.req.header("content-length")) > 262144)
    return c.json({ error: "Evento muito grande." }, 413)
  const raw = await readBoundedBody(c.req.raw)
  if (raw === null) return c.json({ error: "Evento muito grande." }, 413)
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return c.json({ error: "JSON inválido." }, 400)
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return c.json({ error: "Envie um objeto JSON." }, 400)
  const hash = await sha256(c.req.param("token")),
    now = new Date().toISOString()
  if (channel === "test") {
    const session = await c.env.DB.prepare(
      "SELECT id FROM webhook_sessions WHERE token_hash=? AND stopped_at IS NULL AND expires_at > ?"
    )
      .bind(hash, now)
      .first<{ id: string }>()
    if (!session)
      return c.json({ error: "Sessão de teste expirada ou encerrada." }, 410)
    const result = await c.env.DB.prepare(
      "INSERT INTO webhook_samples(id,session_id,payload_ciphertext,received_at,expires_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM webhook_samples WHERE session_id=?) < 10"
    )
      .bind(
        crypto.randomUUID(),
        session.id,
        await encryptSecret(raw, c.env),
        now,
        new Date(Date.now() + 86400000).toISOString(),
        session.id
      )
      .run()
    return c.json({
      received: true,
      test: true,
      captured: !!result.meta.changes,
    })
  }
  const connection = await c.env.DB.prepare(
    "SELECT * FROM webhook_connections WHERE token_hash=? AND deleted_at IS NULL"
  )
    .bind(hash)
    .first<Connection>()
  if (!connection) return c.json({ error: "Webhook não encontrado." }, 404)
  if (!(await verifyWebhook(c.env, connection, c.req.raw, raw)))
    return c.json({ error: "Autenticação inválida." }, 401)
  if (connection.status !== "active" || !connection.active_version)
    return c.json({ received: false, error: "Webhook não está ativo." }, 409)
  const id = crypto.randomUUID()
  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO webhook_deliveries(id,connection_id,version_id,source_id,payload_ciphertext,received_at,updated_at) VALUES (?,?,?,?,?,?,?)"
    ).bind(
      id,
      connection.id,
      connection.active_version,
      connection.source_id,
      await encryptSecret(raw, c.env),
      now,
      now
    ),
    c.env.DB.prepare(
      "UPDATE webhook_connections SET last_received_at=? WHERE id=?"
    ).bind(now, connection.id),
  ])
  await dispatchWebhook(c.env, id)
  return c.json({ received: true, delivery_id: id })
})
export { app as webhookRoutes }
