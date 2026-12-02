import { decryptSecret } from "./secure-store"
import type { QueueMessage } from "./messages"
import {
  isDateRangeWithinLimit,
  MAX_DATE_RANGE_DAYS,
} from "../src/lib/date-range"
import { META_API_VERSION } from "./settings"
import {
  checkpointSync,
  resumeSync,
  SyncContinuationError,
} from "./sync-progress"
import { repairSaleAttributionPage } from "./attribution"

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {}
}

function asText(value: unknown, fallback = "") {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : fallback
}

function graphEndpoint(version: string, path: string) {
  return new URL(
    `https://graph.facebook.com/${version}/${path.replace(/^\/+/, "")}`
  )
}

export async function graphJson(url: URL, token: string): Promise<JsonRecord> {
  url.searchParams.delete("access_token")
  const response = await fetch(url, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20000),
  })
  const body = asRecord(await response.json().catch(() => ({})))
  if (!response.ok || body.error) {
    const error = asRecord(body.error)
    throw new Error(
      `Meta HTTP ${response.status}, código ${Number(error.code) || "indisponível"}. Confira o token e suas permissões de leitura de anúncios.`
    )
  }
  return body
}

export async function fetchAdAccounts(
  version: string,
  accessToken: string,
  edge = "me/adaccounts"
) {
  const accounts: Array<{
    id: string
    name: string
    status: number | null
    currency: string
    timezone: string
    business: string | null
  }> = []
  let url = graphEndpoint(version, edge)
  url.searchParams.set(
    "fields",
    "id,name,account_status,currency,timezone_name,business{name}"
  )
  url.searchParams.set("limit", "100")

  for (let page = 0; page < 20; page += 1) {
    const result = await graphJson(url, accessToken)
    const data = Array.isArray(result.data) ? result.data : []
    for (const entry of data) {
      const account = asRecord(entry)
      const id = asText(account.id)
      if (!id) continue
      const business = asRecord(account.business)
      accounts.push({
        id,
        name: asText(account.name, id),
        status:
          typeof account.account_status === "number"
            ? account.account_status
            : null,
        currency: asText(account.currency, "BRL"),
        timezone: asText(account.timezone_name, "America/Sao_Paulo"),
        business: asText(business.name) || null,
      })
    }
    const next = asText(asRecord(result.paging).next)
    if (!next) return accounts
    const nextUrl = new URL(next)
    if (
      nextUrl.hostname !== "graph.facebook.com" ||
      nextUrl.protocol !== "https:" ||
      nextUrl.username ||
      nextUrl.password
    )
      throw new Error("Resposta de paginação inválida da Meta.")
    url = nextUrl
  }
  throw new Error("A busca de contas Meta excedeu o limite de páginas.")
}

export async function queueMetaSync(
  env: Env,
  syncId: string,
  from: string,
  to: string,
  accountIds: string[]
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
    throw new Error("Informe um intervalo de datas válido.")
  if (!isDateRangeWithinLimit(from, to))
    throw new Error(
      `A atualização manual aceita intervalos válidos de até ${MAX_DATE_RANGE_DAYS} dias.`
    )
  if (accountIds.length < 1 || accountIds.length > 100)
    throw new Error("Selecione entre 1 e 100 contas de anúncio.")

  const uniqueIds = [...new Set(accountIds)]
  const accounts = await env.DB.prepare(
    `SELECT id,meta_connection_id FROM ad_accounts WHERE id IN (SELECT value FROM json_each(?))`
  )
    .bind(JSON.stringify(uniqueIds))
    .all<{ id: string; meta_connection_id: string | null }>()
  if (accounts.results.length !== uniqueIds.length)
    throw new Error("Uma ou mais contas não estão conectadas ao workspace.")

  if (accounts.results.some((a) => !a.meta_connection_id))
    throw new Error(
      "Associe as contas a um token em Meta Ads antes de atualizar."
    )
  const connections = new Map(
    accounts.results.map((a) => [a.id, a.meta_connection_id!])
  )
  const statements = [
    env.DB.prepare(
      `INSERT INTO sync_runs (id, type, status, date_from, date_to, account_ids_json, requested_count)
      VALUES (?, 'meta', 'queued', ?, ?, ?, ?)`
    ).bind(syncId, from, to, JSON.stringify(uniqueIds), uniqueIds.length),
    ...uniqueIds.map((accountId) =>
      env.DB.prepare(
        "INSERT INTO sync_run_accounts (sync_id, account_id, status) VALUES (?, ?, 'queued')"
      ).bind(syncId, accountId)
    ),
  ]
  await env.DB.batch(statements)

  const results = await Promise.allSettled(
    uniqueIds.map((accountId) =>
      env.SYNC_QUEUE.send({
        type: "meta_sync",
        syncId,
        accountId,
        connectionId: connections.get(accountId),
        from,
        to,
      } satisfies QueueMessage)
    )
  )
  const rejectedAccounts = results.flatMap((result, index) =>
    result.status === "rejected" ? [uniqueIds[index]] : []
  )
  if (rejectedAccounts.length) {
    await env.DB.batch(
      rejectedAccounts.map((accountId) =>
        env.DB.prepare(
          "UPDATE sync_run_accounts SET status = 'failed', error_message = 'Fila indisponível', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE sync_id = ? AND account_id = ? AND status = 'queued'"
        ).bind(syncId, accountId)
      )
    )
    await updateSyncRunStatus(env, syncId)
  }
  return {
    queuedCount: uniqueIds.length - rejectedAccounts.length,
    failedCount: rejectedAccounts.length,
  }
}

type Insight = {
  account_id?: string
  date_start?: string
  campaign_id?: string
  campaign_name?: string
  adset_id?: string
  adset_name?: string
  ad_id?: string
  ad_name?: string
  spend?: string
  impressions?: string
  clicks?: string
  inline_link_clicks?: string | number
  actions?: Array<{
    action_type?: string
    value?: string | number
  }>
  ctr?: string
  cpc?: string
  cpm?: string
}

function metricCount(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "string" && !value.trim()) return null
  const count = Number(value)
  return Number.isFinite(count) && count >= 0 ? count : null
}

function actionCount(actions: Insight["actions"], actionTypes: string[]) {
  if (!actions) return null
  for (const actionType of actionTypes) {
    const action = actions.find((item) => item.action_type === actionType)
    const count = metricCount(action?.value)
    if (count !== null) return count
  }
  return null
}

type MetaCursor =
  | { phase: "insights"; query: string | null }
  | { phase: "attribution"; afterId: number }

export async function consumeMetaSync(
  env: Env,
  message: Extract<QueueMessage, { type: "meta_sync" }>
) {
  const progress = await resumeSync<MetaCursor>(
    env,
    message,
    message.accountId,
    {
      phase: "insights",
      query: null,
    }
  )
  if (!progress) {
    await updateSyncRunStatus(env, message.syncId)
    return
  }
  if (progress.cursor.phase === "attribution") {
    const afterId = await repairSaleAttributionPage(
      env.DB,
      message.accountId,
      progress.cursor.afterId
    )
    const next: MetaCursor | null =
      afterId === null ? null : { phase: "attribution", afterId }
    await checkpointSync(
      env,
      message,
      message.accountId,
      progress.version,
      next,
      0
    )
    if (!next) await updateSyncRunStatus(env, message.syncId)
    return
  }
  const account = await env.DB.prepare(
    "SELECT id,currency,meta_connection_id FROM ad_accounts WHERE id=?"
  )
    .bind(message.accountId)
    .first<{
      id: string
      currency: string
      meta_connection_id: string | null
    }>()
  if (
    !account?.meta_connection_id ||
    (message.connectionId &&
      account.meta_connection_id !== message.connectionId)
  )
    throw new Error("A conexão desta conta mudou. Inicie uma nova atualização.")
  const integration = await env.DB.prepare(
    "SELECT id,token_ciphertext AS access_token_ciphertext FROM meta_connections WHERE id=? AND status='active'"
  )
    .bind(account.meta_connection_id)
    .first<{ id: string; access_token_ciphertext: string }>()
  if (!integration) throw new Error("Revalide o token desta conta em Meta Ads.")
  await env.DB.prepare(
    "UPDATE sync_runs SET status = 'running', started_at = COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) WHERE id = ? AND status IN ('queued', 'running')"
  )
    .bind(message.syncId)
    .run()
  const claimed = await env.DB.prepare(
    `UPDATE sync_run_accounts SET status = 'running',
      started_at = COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      WHERE sync_id = ? AND account_id = ? AND cursor_version = ?
      AND status IN ('queued', 'running')`
  )
    .bind(message.syncId, message.accountId, progress.version)
    .run()

  if (claimed.meta.changes === 0) return

  const version = META_API_VERSION
  const accessToken = await decryptSecret(
    integration.access_token_ciphertext,
    env
  )
  const url = graphEndpoint(version, `${message.accountId}/insights`)
  url.searchParams.set("level", "ad")
  url.searchParams.set("time_increment", "1")
  url.searchParams.set(
    "time_range",
    JSON.stringify({ since: message.from, until: message.to })
  )
  url.searchParams.set(
    "fields",
    "account_id,date_start,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks,inline_link_clicks,actions,ctr,cpc,cpm"
  )
  url.searchParams.set("limit", "5")
  if (progress.cursor.phase === "insights" && progress.cursor.query) {
    url.search = progress.cursor.query
  }

  const missingFxDates = new Set<string>()
  let result: JsonRecord
  try {
    result = await graphJson(url, accessToken)
  } catch (error) {
    if (error instanceof Error && error.message.includes("código 190"))
      await env.DB.prepare(
        "UPDATE meta_connections SET status='error',last_error=? WHERE id=?"
      )
        .bind(
          "Token expirado ou inválido. Substitua e valide novamente.",
          integration.id
        )
        .run()
    throw error
  }
  if (!Array.isArray(result.data))
    throw new Error("A Meta retornou uma lista de métricas inválida.")
  const insights = result.data as Insight[]
  if (insights.length > 5)
    throw new Error("A Meta não respeitou o tamanho da página solicitado.")
  for (const adsetId of new Set(
    insights.map((i) => i.adset_id).filter(Boolean)
  )) {
    try {
      const object = await graphJson(
        graphEndpoint(version, String(adsetId) + "?fields=promoted_object"),
        accessToken
      )
      const metaPixel = asText(asRecord(object.promoted_object).pixel_id)
      if (metaPixel) {
        const pixel = await env.DB.prepare(
          "SELECT id FROM capi_pixels WHERE pixel_id=? AND archived_at IS NULL"
        )
          .bind(metaPixel)
          .first<{ id: string }>()
        if (pixel)
          await env.DB.prepare(
            "INSERT INTO pixel_adsets(account_id,adset_id,pixel_id,origin) VALUES(?,?,?,'meta') ON CONFLICT(account_id,adset_id) DO UPDATE SET pixel_id=excluded.pixel_id WHERE pixel_adsets.origin='meta'"
          )
            .bind(message.accountId, String(adsetId), pixel.id)
            .run()
      }
    } catch {
      /* Optional association never blocks insights. */
    }
  }

  if (insights.length > 5)
    throw new Error("A Meta não respeitou o tamanho da página solicitado.")
  const bindings = await env.DB.prepare(
    "SELECT adset_id,pixel_id FROM pixel_adsets WHERE account_id=?"
  )
    .bind(message.accountId)
    .all<{ adset_id: string; pixel_id: string }>()
  const pixelByAdset = new Map(
    bindings.results.map((b) => [b.adset_id, b.pixel_id])
  )
  const statements = await Promise.all(
    insights
      .filter((item) => item.date_start && item.campaign_id)
      .map(async (item) => {
        const spend = Number(item.spend ?? 0)
        const linkClicks =
          metricCount(item.inline_link_clicks) ??
          actionCount(item.actions, ["link_click"]) ??
          Number(item.clicks ?? 0)
        const landingPageViews = actionCount(item.actions, [
          "landing_page_view",
          "onsite_conversion.landing_page_view",
          "omni_landing_page_view",
        ])
        const checkouts = actionCount(item.actions, [
          "offsite_conversion.fb_pixel_initiate_checkout",
          "offsite_conversion.initiate_checkout",
          "onsite_conversion.initiate_checkout",
          "initiate_checkout",
          "fb_mobile_initiated_checkout",
          "omni_initiated_checkout",
        ])
        const fx =
          account.currency === "BRL"
            ? { selling_rate: 1 }
            : await env.DB.prepare(
                "SELECT selling_rate FROM fx_rates WHERE currency = ? AND date <= ? ORDER BY date DESC LIMIT 1"
              )
                .bind(account.currency, item.date_start)
                .first<{ selling_rate: number }>()
        if (!fx && item.date_start) missingFxDates.add(item.date_start)
        return env.DB.prepare(
          `INSERT INTO ad_metrics (
    account_id, date, campaign_id, campaign_name, adset_id, adset_name, ad_id, ad_name,
    spend, spend_brl, impressions, clicks, ctr, cpc, cpm, link_clicks,
    landing_page_views, checkouts, pixel_id, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  ON CONFLICT(account_id, date, campaign_id, adset_id, ad_id) DO UPDATE SET
    campaign_name = excluded.campaign_name, adset_name = excluded.adset_name, ad_name = excluded.ad_name,
    spend = excluded.spend, spend_brl = excluded.spend_brl, impressions = excluded.impressions, clicks = excluded.clicks,
    ctr = excluded.ctr, cpc = excluded.cpc, cpm = excluded.cpm,
    link_clicks = excluded.link_clicks,
    landing_page_views = excluded.landing_page_views,
    checkouts = excluded.checkouts,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
        ).bind(
          message.accountId,
          item.date_start,
          item.campaign_id,
          item.campaign_name ?? item.campaign_id,
          item.adset_id ?? "",
          item.adset_name ?? "",
          item.ad_id ?? "",
          item.ad_name ?? "",
          spend,
          fx ? spend * fx.selling_rate : null,
          Number(item.impressions ?? 0),
          Number(item.clicks ?? 0),
          Number(item.ctr ?? 0),
          Number(item.cpc ?? 0),
          Number(item.cpm ?? 0),
          linkClicks,
          landingPageViews,
          checkouts,
          pixelByAdset.get(item.adset_id ?? "") ?? null
        )
      })
  )
  if (statements.length) await env.DB.batch(statements)
  for (const date of missingFxDates) {
    await env.SYNC_QUEUE.send({
      type: "fx_rate",
      currency: account.currency,
      date,
    })
  }
  const next = asText(asRecord(result.paging).next)
  let cursor: MetaCursor = { phase: "attribution", afterId: 0 }
  if (next) {
    const nextUrl = new URL(next)
    if (
      nextUrl.hostname !== "graph.facebook.com" ||
      nextUrl.protocol !== "https:"
    )
      throw new Error("Resposta de paginação inválida da Meta.")
    nextUrl.searchParams.delete("access_token")
    if (nextUrl.search === progress.cursor.query)
      throw new Error("A Meta repetiu o cursor de paginação.")
    cursor = { phase: "insights", query: nextUrl.search }
  }
  await checkpointSync(
    env,
    message,
    message.accountId,
    progress.version,
    cursor,
    statements.length
  )
}

export async function markMetaSyncFailed(
  env: Env,
  message: Extract<QueueMessage, { type: "meta_sync" }>,
  error: unknown
) {
  const errorMessage =
    error instanceof Error
      ? error.message.slice(0, 300)
      : "Falha desconhecida ao sincronizar conta."
  await env.DB.prepare(
    `UPDATE sync_run_accounts SET status = 'failed', error_message = ?,
       completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE sync_id = ? AND account_id = ? AND cursor_version = ?
       AND status IN ('queued', 'running')`
  )
    .bind(
      errorMessage,
      message.syncId,
      message.accountId,
      error instanceof SyncContinuationError
        ? error.version
        : (message.version ?? 0)
    )
    .run()
  await updateSyncRunStatus(env, message.syncId)
}

async function updateSyncRunStatus(env: Env, syncId: string) {
  const counts = await env.DB.prepare(
    `SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
    SUM(CASE WHEN status IN ('queued', 'running') THEN 1 ELSE 0 END) AS pending
    FROM sync_run_accounts WHERE sync_id = ?`
  )
    .bind(syncId)
    .first<{
      total: number
      completed: number
      failed: number
      pending: number
    }>()
  if (!counts?.total || counts.pending > 0) return
  const status =
    counts.failed === 0
      ? "completed"
      : counts.completed > 0
        ? "partial"
        : "failed"
  await env.DB.prepare(
    "UPDATE sync_runs SET status = ?, completed_count = ?, completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?"
  )
    .bind(status, counts.completed, syncId)
    .run()
}

export async function consumeFxRate(
  env: Env,
  message: Extract<QueueMessage, { type: "fx_rate" }>
) {
  const currency = message.currency.toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency))
    throw new Error("Código de moeda inválido para cotação PTAX.")
  const endDate = new Date(`${message.date}T12:00:00Z`)
  if (Number.isNaN(endDate.getTime()))
    throw new Error("Data inválida para cotação PTAX.")
  const startDate = new Date(endDate)
  startDate.setUTCDate(startDate.getUTCDate() - 14)
  const formatDate = (date: Date) =>
    `${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}-${date.getUTCFullYear()}`
  const url = new URL(
    "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)"
  )
  url.searchParams.set("@moeda", `'${currency}'`)
  url.searchParams.set("@dataInicial", `'${formatDate(startDate)}'`)
  url.searchParams.set("@dataFinalCotacao", `'${formatDate(endDate)}'`)
  url.searchParams.set("$format", "json")
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`BCB PTAX respondeu HTTP ${response.status}.`)
  const data = asRecord(await response.json())
  const quotes = Array.isArray(data.value) ? data.value.map(asRecord) : []
  const validQuotes = quotes
    .flatMap((quote) => {
      const rate = Number(quote.cotacaoVenda)
      const rawDate = asText(quote.dataHoraCotacao)
      const quoteDate = rawDate?.match(/\d{4}-\d{2}-\d{2}/)?.[0]
      return Number.isFinite(rate) &&
        rate > 0 &&
        quoteDate &&
        quoteDate <= message.date
        ? [{ rate, date: quoteDate }]
        : []
    })
    .sort((left, right) => right.date.localeCompare(left.date))
  const latest = validQuotes[0]
  if (!latest)
    throw new Error(
      `BCB PTAX não retornou cotação de venda para ${currency} até ${message.date}.`
    )

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO fx_rates (currency, date, selling_rate) VALUES (?, ?, ?)
      ON CONFLICT(currency, date) DO UPDATE SET selling_rate = excluded.selling_rate, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    ).bind(currency, latest.date, latest.rate),
    env.DB.prepare(
      `UPDATE sales SET amount_brl = (amount_minor / CAST(? AS REAL)) * ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE currency = ? AND attribution_date = ?`
    ).bind(
      10 **
        (new Intl.NumberFormat("en", {
          style: "currency",
          currency,
        }).resolvedOptions().maximumFractionDigits ?? 2),
      latest.rate,
      currency,
      message.date
    ),
    env.DB.prepare(
      "UPDATE sales SET gross_brl = (gross_minor / CAST(? AS REAL)) * ? WHERE COALESCE(gross_currency, currency) = ? AND attribution_date = ?"
    ).bind(
      10 **
        (new Intl.NumberFormat("en", {
          style: "currency",
          currency,
        }).resolvedOptions().maximumFractionDigits ?? 2),
      latest.rate,
      currency,
      message.date
    ),
    env.DB.prepare(
      `UPDATE ad_metrics SET spend_brl = spend * ? WHERE date = ? AND account_id IN (SELECT id FROM ad_accounts WHERE currency = ?)`
    ).bind(latest.rate, message.date, currency),
  ])
}
