import { META_API_VERSION } from "./settings"
import { Hono } from "hono"
import type { WorkerBindings } from "./types"
import { decryptSecret, encryptSecret } from "./secure-store"
import { fetchAdAccounts } from "./meta"
export async function discoverMetaAccounts(token: string) {
  if (!token || token.length > 2000 || /\s/.test(token))
    throw new Error("Informe um token de até 2.000 caracteres.")
  let accounts: Awaited<ReturnType<typeof fetchAdAccounts>> = []
  try {
    accounts = await fetchAdAccounts(META_API_VERSION, token)
  } catch (error) {
    if (error instanceof Error && error.message.includes("código 190"))
      throw error
  }
  if (!accounts.length)
    accounts = await fetchAdAccounts(
      META_API_VERSION,
      token,
      "me/assigned_ad_accounts"
    )
  if (!accounts.length)
    throw new Error(
      "Nenhuma conta acessível. Confira a atribuição de contas e a permissão ads_read do token."
    )
  return [...new Map(accounts.map((a) => [a.id, a])).values()]
}
export const metaConnectionRoutes = new Hono<WorkerBindings>()
metaConnectionRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store")
  await next()
})
metaConnectionRoutes.get("/", async (c) => {
  const [connections, accounts] = await Promise.all([
    c.env.DB.prepare(
      "SELECT id,name,status,checked_at,last_error,accounts_json FROM meta_connections ORDER BY name"
    ).all(),
    c.env.DB.prepare(
      "SELECT id,name,meta_connection_id FROM ad_accounts WHERE meta_connection_id IS NOT NULL ORDER BY name"
    ).all(),
  ])
  return c.json({
    connections: connections.results,
    accounts: accounts.results,
  })
})
metaConnectionRoutes.post("/validate", async (c) => {
  const body = await c.req.json<{ token?: string }>().catch(() => null)
  try {
    return c.json({
      accounts: await discoverMetaAccounts(
        typeof body?.token === "string" ? body.token.trim() : ""
      ),
    })
  } catch (error) {
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Falha ao validar o token.",
      },
      400
    )
  }
})
metaConnectionRoutes.put("/", async (c) => {
  const body = await c.req
    .json<{
      id?: string
      name?: string
      token?: string
      accountIds?: string[]
      transfer?: boolean
    }>()
    .catch(() => null)
  if (
    !body ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    body.name.length > 100 ||
    !Array.isArray(body.accountIds) ||
    body.accountIds.length > 100 ||
    body.accountIds.some(
      (id) => typeof id !== "string" || !/^act_\d+$/.test(id)
    )
  )
    return c.json({ error: "Informe nome e contas válidas." }, 400)
  const id = body.id ?? crypto.randomUUID()
  const existing = await c.env.DB.prepare(
    "SELECT token_ciphertext FROM meta_connections WHERE id=?"
  )
    .bind(id)
    .first<{ token_ciphertext: string }>()
  if (body.id && !existing)
    return c.json({ error: "Conexão não encontrada." }, 404)
  try {
    const token =
      body.token?.trim() ||
      (existing ? await decryptSecret(existing.token_ciphertext, c.env) : "")
    const accounts = await discoverMetaAccounts(token)
    const selected = accounts.filter((a) => body.accountIds!.includes(a.id))
    if (selected.length !== new Set(body.accountIds).size)
      throw new Error(
        "O token não possui acesso a todas as contas selecionadas."
      )
    const conflicts = await c.env.DB.prepare(
      "SELECT id FROM ad_accounts WHERE meta_connection_id IS NOT NULL AND meta_connection_id != ?"
    )
      .bind(id)
      .all<{ id: string }>()
    if (
      !body.transfer &&
      conflicts.results.some((a) => body.accountIds!.includes(a.id))
    )
      return c.json(
        {
          error:
            "Uma conta pertence a outra conexão. Confirme a transferência.",
          conflict: true,
        },
        409
      )
    await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO meta_connections(id,name,token_ciphertext,status,checked_at,accounts_json) VALUES(?,?,?,'active',?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,token_ciphertext=excluded.token_ciphertext,status='active',checked_at=excluded.checked_at,last_error=NULL,accounts_json=excluded.accounts_json"
      ).bind(
        id,
        body.name.trim(),
        await encryptSecret(token, c.env),
        new Date().toISOString(),
        JSON.stringify(accounts)
      ),
      c.env.DB.prepare(
        "UPDATE ad_accounts SET meta_connection_id=NULL WHERE meta_connection_id=?"
      ).bind(id),
      ...selected.map((a) =>
        c.env.DB.prepare(
          "INSERT INTO ad_accounts(id,name,account_status,currency,timezone_name,business_name,meta_connection_id) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,account_status=excluded.account_status,currency=excluded.currency,timezone_name=excluded.timezone_name,business_name=excluded.business_name,meta_connection_id=excluded.meta_connection_id"
        ).bind(a.id, a.name, a.status, a.currency, a.timezone, a.business, id)
      ),
    ])
    return c.json({ saved: true, id })
  } catch (error) {
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Não foi possível salvar.",
      },
      400
    )
  }
})
metaConnectionRoutes.delete("/:id", async (c) => {
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE ad_accounts SET meta_connection_id=NULL WHERE meta_connection_id=?"
    ).bind(c.req.param("id")),
    c.env.DB.prepare("DELETE FROM meta_connections WHERE id=?").bind(
      c.req.param("id")
    ),
  ])
  return c.json({ removed: true })
})
