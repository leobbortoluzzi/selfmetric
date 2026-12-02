import { productPixel } from "./pixel-routing"
import { convertToBrl } from "../src/lib/metrics"
import { sha256 } from "./secure-store"
import { attributionDate, resolveSaleAttribution } from "./attribution"
import type { QueueMessage } from "./messages"

import {
  enrichSale,
  recoveredIds,
  enqueuePurchase,
  type Provider,
} from "./sale-enrichment"
import { adReference, text } from "./tracking"
type SaleStatus =
  "canceled" | "approved" | "refunded" | "chargeback" | "pending" | "refused"
type JsonRecord = Record<string, unknown>

type NormalizedSale = {
  externalId: string
  status: SaleStatus
  productId: string | null
  productName: string
  currency: string
  amountMinor: number
  hasExplicitNet: boolean
  occurredAt: string
  hasPurchaseDate: boolean
  eventOccurredAt: string | null
  campaignId: string | null
  adsetId: string | null
  adId: string | null
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  utmContent: string | null
  utmTerm: string | null
}

function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {}
}

function asText(value: unknown) {
  if (typeof value === "string" && value.trim()) return value.trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return null
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (
    typeof value === "string" &&
    value.trim() &&
    Number.isFinite(Number(value))
  )
    return Number(value)
  return null
}

function firstValue(...values: unknown[]) {
  return values.find(
    (value) => value !== null && value !== undefined && value !== ""
  )
}

function extractStatus(provider: Provider, value: unknown): SaleStatus {
  if (value === "canceled") return "canceled"
  const normalized = (asText(value) ?? "").toLowerCase().replaceAll("-", "_")
  if (
    [
      "approved",
      "purchase_approved",
      "complete",
      "purchase_complete",
      "paid",
      "succeeded",
      "approved_payment",
    ].includes(normalized)
  )
    return "approved"
  if (["refunded", "purchase_refunded", "refund"].includes(normalized))
    return "refunded"
  if (
    [
      "chargeback",
      "purchase_chargeback",
      "chargedback",
      "dispute",
      "protested",
    ].includes(normalized)
  )
    return "chargeback"
  if (
    [
      "waiting_payment",
      "pending",
      "started",
      "processing",
      "under_analysis",
    ].includes(normalized)
  )
    return "pending"
  if (
    ["refused", "declined", "purchase_refused", "sale_refused"].includes(
      normalized
    )
  )
    return "refused"
  return provider === "hotmart" && normalized === "complete"
    ? "approved"
    : "pending"
}

function dateValue(value: unknown) {
  const numeric = asNumber(value)
  const date =
    numeric !== null
      ? new Date(numeric > 10_000_000_000 ? numeric : numeric * 1000)
      : new Date(asText(value) ?? "")
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function normalizeId(value: unknown) {
  const text = asText(value)
  return adReference(text)
}

function firstId(...values: unknown[]) {
  for (const value of values) {
    const normalized = normalizeId(value)
    if (normalized) return normalized
  }
  return null
}

function getAttribution(
  provider: Provider,
  bodyValue: unknown,
  saleValue: unknown,
  purchaseValue: unknown
): Omit<
  NormalizedSale,
  | "externalId"
  | "status"
  | "productId"
  | "productName"
  | "currency"
  | "amountMinor"
  | "hasExplicitNet"
  | "occurredAt"
  | "hasPurchaseDate"
  | "eventOccurredAt"
> {
  const body = asRecord(bodyValue)
  const sale = asRecord(saleValue)
  const purchase = asRecord(purchaseValue)
  const origin = asRecord(firstValue(purchase.origin, sale.origin, body.origin))
  const tracking = asRecord(
    firstValue(
      purchase.tracking,
      sale.tracking,
      body.tracking,
      body.TrackingParameters,
      origin.tracking
    )
  )
  const utm = asRecord(
    firstValue(purchase.utm, sale.utm, body.utm, tracking.utm)
  )
  const source = asRecord(firstValue(body.data, body.event_data))
  const campaign = firstValue(
    utm.utm_campaign,
    tracking.utm_campaign,
    origin.utm_campaign,
    sale.utm_campaign,
    body.utm_campaign
  )
  const campaignId = firstId(
    sale.campaign_id,
    sale.meta_campaign_id,
    purchase.campaign_id,
    purchase.meta_campaign_id,
    tracking.campaign_id,
    tracking.utm_campaign_id,
    utm.campaign_id,
    utm.utm_campaign_id,
    campaign,
    body.campaign_id
  )
  const adsetId = firstId(
    sale.adset_id,
    sale.ad_set_id,
    purchase.adset_id,
    tracking.adset_id,
    tracking.ad_set_id,
    tracking.utm_adset_id,
    utm.adset_id,
    utm.utm_adset_id,
    utm.utm_medium ?? tracking.utm_medium,
    utm.utm_term ?? tracking.utm_term
  )
  const adId = firstId(
    sale.ad_id,
    purchase.ad_id,
    tracking.ad_id,
    tracking.utm_ad_id,
    utm.ad_id,
    utm.utm_ad_id,
    utm.utm_content,
    tracking.utm_content,
    provider === "hotmart" ? origin.xcod : null
  )

  return {
    campaignId,
    adsetId,
    adId,
    utmSource: asText(
      firstValue(
        utm.utm_source,
        tracking.utm_source,
        sale.utm_source,
        body.utm_source,
        source.utm_source
      )
    ),
    utmMedium: asText(
      firstValue(
        utm.utm_medium,
        tracking.utm_medium,
        sale.utm_medium,
        body.utm_medium,
        source.utm_medium
      )
    ),
    utmCampaign: asText(campaign),
    utmContent: asText(
      firstValue(
        utm.utm_content,
        tracking.utm_content,
        sale.utm_content,
        body.utm_content
      )
    ),
    utmTerm: asText(
      firstValue(utm.utm_term, tracking.utm_term, sale.utm_term, body.utm_term)
    ),
  }
}

export function normalizeSale(
  provider: Provider,
  bodyValue: unknown
): NormalizedSale | null {
  const body = asRecord(bodyValue)
  const data = asRecord(body.data)
  const purchase = asRecord(
    firstValue(data.purchase, body.purchase, body.order, body)
  )
  const sale = asRecord(
    firstValue(data.sale, body.sale, purchase.sale, purchase)
  )
  const product = asRecord(
    firstValue(
      sale.product,
      purchase.product,
      data.product,
      body.product,
      body.Product
    )
  )
  const commissions = asRecord(
    firstValue(sale.commissions, purchase.commissions, body.Commissions)
  )
  const commissionList = firstValue(
    data.commissions,
    purchase.commissions,
    sale.commissions
  )
  const commissionSource =
    body.sale_type === "affiliate"
      ? "AFFILIATE"
      : body.sale_type === "co-producer"
        ? "COPRODUCER"
        : "PRODUCER"
  const producerCommission =
    provider === "hotmart" && Array.isArray(commissionList)
      ? asRecord(
          commissionList.find(
            (value) => asRecord(value).source === commissionSource
          )
        )
      : {}
  const hasCommission = asNumber(producerCommission.value) !== null
  const pricing = asRecord(
    firstValue(purchase.full_price, sale.full_price, purchase.price, sale.price)
  )
  const externalId = asText(
    firstValue(
      purchase.transaction,
      sale.transaction,
      sale.transaction_id,
      purchase.transaction_id,
      body.order_id,
      body.transaction_id,
      body.transaction,
      sale.id
    )
  )
  if (!externalId) return null

  const rawStatus = firstValue(
    body.event,
    body.event_type,
    body.order_status,
    body.status,
    sale.status,
    purchase.status
  )
  const status = extractStatus(provider, rawStatus)
  const currency = (
    asText(
      firstValue(
        hasCommission ? producerCommission.currency_value : null,
        pricing.currency_code,
        pricing.currency_value,
        pricing.currency,
        sale.currency,
        purchase.currency,
        commissions.currency,
        body.currency
      )
    ) ?? "BRL"
  ).toUpperCase()
  const explicitMinor = asNumber(
    firstValue(
      sale.amount_in_cents,
      purchase.amount_in_cents,
      body.amount_in_cents,
      sale.amount_minor,
      commissions.my_commission,
      commissions.charge_amount
    )
  )
  const price =
    asNumber(
      firstValue(
        hasCommission ? producerCommission.value : null,
        pricing.value,
        sale.net_amount,
        sale.amount,
        purchase.amount,
        body.amount,
        body.order_value,
        commissions.my_commission,
        commissions.charge_amount
      )
    ) ?? 0
  const amountMinor =
    explicitMinor !== null
      ? Math.round(explicitMinor)
      : provider === "kiwify" && (body.order_id || body.order_status)
        ? Math.round(price)
        : Math.round(
            price *
              10 **
                (new Intl.NumberFormat("en", {
                  style: "currency",
                  currency,
                }).resolvedOptions().maximumFractionDigits ?? 2)
          )
  const purchaseDate = dateValue(
    firstValue(
      purchase.approved_date,
      sale.approved_date,
      purchase.order_date,
      sale.created_at,
      body.created_at,
      body.createdAt
    )
  )
  const occurredAt = purchaseDate ?? new Date().toISOString()
  const eventOccurredAt = dateValue(
    firstValue(
      body.creation_date,
      body.event_created_at,
      body.updated_at,
      sale.updated_at,
      purchase.updated_at,
      body.timestamp
    )
  )
  const productName =
    asText(
      firstValue(
        product.name,
        product.title,
        product.product_name,
        sale.product_name,
        purchase.product_name,
        body.product_name
      )
    ) ?? "Produto não identificado"

  return {
    externalId,
    status,
    productId: asText(
      firstValue(
        product.id,
        product.product_id,
        sale.product_id,
        purchase.product_id,
        body.product_id
      )
    ),
    productName,
    currency,
    amountMinor,
    hasExplicitNet:
      typeof sale.net_explicit === "boolean"
        ? sale.net_explicit
        : hasCommission ||
          firstValue(
            sale.net_amount,
            sale.amount_minor,
            sale.amount_in_cents,
            commissions.my_commission
          ) !== undefined,
    occurredAt,
    hasPurchaseDate: purchaseDate !== null,
    eventOccurredAt,
    ...getAttribution(provider, bodyValue, sale, purchase),
  }
}

export async function ingestSale(
  env: Env,
  provider: Provider,
  body: unknown,
  queueFx = true,
  origin = { sourceId: "", webhookId: "", platformName: "" }
) {
  const sale = normalizeSale(provider, body)
  if (!sale)
    throw new Error("O evento não contém um identificador de transação.")

  const existing = await env.DB.prepare(
    `SELECT s.occurred_at, s.net_explicit, s.amount_minor, s.currency, s.product_id, s.product_name,s.visitor_id,s.pixel_id,s.pixel_resolved, a.timezone_name FROM sales s
     LEFT JOIN ad_accounts a ON a.id = s.account_id
     WHERE s.provider = ? AND s.external_id = ? AND s.source_id = ?`
  )
    .bind(provider, sale.externalId, origin.sourceId)
    .first<{
      occurred_at: string
      timezone_name: string | null
      net_explicit: number
      amount_minor: number
      currency: string
      product_id: string | null
      product_name: string
      pixel_id: string | null
      pixel_resolved: number
      visitor_id: string | null
    }>()
  if (!sale.hasPurchaseDate && existing) sale.occurredAt = existing.occurred_at
  if (
    existing &&
    (asRecord(body).amount_missing === true ||
      (existing.net_explicit && !sale.hasExplicitNet))
  ) {
    sale.amountMinor = existing.amount_minor
    sale.currency = existing.currency
  }
  if (existing && asRecord(body).product_missing === true) {
    sale.productName = existing.product_name
    sale.productId ??= existing.product_id
  }
  const extra = await enrichSale(
    env.DB,
    provider,
    body,
    sale.occurredAt,
    sale.currency,
    existing?.pixel_resolved
      ? existing.pixel_id
      : (await productPixel(env.DB, provider, origin.sourceId, sale.productId))
          ?.pixel_id,
    existing?.visitor_id
  )
  const ids = recoveredIds(extra.recovered)
  sale.campaignId ??= ids.campaignId
  sale.adsetId ??= ids.adsetId
  sale.adId ??= ids.adId
  sale.utmSource ??= text(extra.recovered.utm_source)
  sale.utmMedium ??= text(extra.recovered.utm_medium)
  sale.utmCampaign ??= text(extra.recovered.utm_campaign)
  sale.utmContent ??= text(extra.recovered.utm_content)
  sale.utmTerm ??= text(extra.recovered.utm_term)
  const attribution = await resolveSaleAttribution(env.DB, sale)
  const timeZone = attribution?.timeZone ?? existing?.timezone_name ?? "UTC"
  const saleDate = attributionDate(sale.occurredAt, timeZone)
  const event = asRecord(body)
  const eventName =
    asText(
      firstValue(event.event, event.event_type, event.order_status, sale.status)
    ) ?? sale.status
  // API sale IDs identify transactions, not individual webhook deliveries.
  const eventId = asText(
    firstValue(
      event.event_id,
      event.webhook_id,
      event.event || event.event_type ? event.id : null
    )
  )
  const eventKey = await sha256(
    JSON.stringify(
      eventId
        ? ["event", origin.sourceId, sale.externalId, eventId]
        : [
            "sale",
            origin.sourceId,
            sale.externalId,
            eventName,
            sale.status,
            sale.eventOccurredAt,
            sale.amountMinor,
            sale.currency,
          ]
    )
  )
  const fxRate =
    sale.currency === "BRL"
      ? { selling_rate: 1 }
      : await env.DB.prepare(
          "SELECT selling_rate FROM fx_rates WHERE currency = ? AND date <= ? ORDER BY date DESC LIMIT 1"
        )
          .bind(sale.currency, saleDate)
          .first<{ selling_rate: number }>()
  const amountBrl = fxRate
    ? convertToBrl(sale.amountMinor, sale.currency, fxRate.selling_rate)
    : null

  const grossRate =
    extra.grossCurrency === "BRL"
      ? { selling_rate: 1 }
      : extra.grossCurrency === sale.currency
        ? fxRate
        : await env.DB.prepare(
            "SELECT selling_rate FROM fx_rates WHERE currency = ? AND date <= ? ORDER BY date DESC LIMIT 1"
          )
            .bind(extra.grossCurrency, saleDate)
            .first<{ selling_rate: number }>()
  // D1 batches are transactional. Check the delivery inside the transaction,
  // then record it, so concurrent retries cannot both update the transaction.
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sales (
      provider, external_id, status, product_id, product_name, currency, amount_minor,
      amount_brl, occurred_at, attribution_date, account_id, campaign_id, adset_id,
      ad_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, last_event_at, net_explicit, gross_minor, gross_currency, gross_brl, payment_method, installments, is_recurring, sale_type, visitor_id, src, source_id, webhook_id, platform_name, pixel_resolved
    ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0
      WHERE NOT EXISTS (
        SELECT 1 FROM webhook_events WHERE provider = ? AND event_key = ?
      )
    ON CONFLICT(provider, source_id, external_id) DO UPDATE SET
      status = excluded.status,
      net_explicit = MAX(sales.net_explicit, excluded.net_explicit),
      gross_minor = COALESCE(excluded.gross_minor, sales.gross_minor),
      gross_currency = CASE WHEN excluded.gross_minor IS NOT NULL THEN excluded.gross_currency ELSE sales.gross_currency END,
      gross_brl = COALESCE(excluded.gross_brl, sales.gross_brl),
      payment_method = COALESCE(excluded.payment_method, sales.payment_method),
      installments = COALESCE(excluded.installments, sales.installments),
      is_recurring = MAX(excluded.is_recurring, sales.is_recurring),
      sale_type = excluded.sale_type,
      visitor_id = COALESCE(sales.visitor_id, excluded.visitor_id),
      src = COALESCE(sales.src, excluded.src),
      product_id = excluded.product_id,
      product_name = excluded.product_name,
      currency = excluded.currency,
      amount_minor = excluded.amount_minor,
      amount_brl = excluded.amount_brl,
      occurred_at = excluded.occurred_at,
      attribution_date = excluded.attribution_date,
      last_event_at = excluded.last_event_at,
      account_id = COALESCE(excluded.account_id, sales.account_id),
      campaign_id = COALESCE(excluded.campaign_id, sales.campaign_id),
      adset_id = COALESCE(excluded.adset_id, sales.adset_id),
      ad_id = COALESCE(excluded.ad_id, sales.ad_id),
      utm_source = COALESCE(excluded.utm_source, sales.utm_source),
      utm_medium = COALESCE(excluded.utm_medium, sales.utm_medium),
      utm_campaign = COALESCE(excluded.utm_campaign, sales.utm_campaign),
      utm_content = COALESCE(excluded.utm_content, sales.utm_content),
      utm_term = COALESCE(excluded.utm_term, sales.utm_term),
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE (
      excluded.last_event_at IS NOT NULL AND sales.last_event_at IS NOT NULL
      AND excluded.last_event_at > sales.last_event_at
    ) OR (
      (excluded.last_event_at IS NULL OR sales.last_event_at IS NULL
        OR excluded.last_event_at = sales.last_event_at)
      AND CASE excluded.status WHEN 'chargeback' THEN 4 WHEN 'refunded' THEN 3
        WHEN 'approved' THEN 2 WHEN 'canceled' THEN 1 WHEN 'refused' THEN 1 ELSE 0 END
        >= CASE sales.status WHEN 'chargeback' THEN 4 WHEN 'refunded' THEN 3
          WHEN 'approved' THEN 2 WHEN 'canceled' THEN 1 WHEN 'refused' THEN 1 ELSE 0 END
    )`
    ).bind(
      provider,
      sale.externalId,
      sale.status,
      sale.productId,
      sale.productName,
      sale.currency,
      sale.amountMinor,
      amountBrl,
      sale.occurredAt,
      saleDate,
      attribution?.accountId ?? null,
      attribution?.campaignId ?? sale.campaignId,
      attribution?.adsetId ?? sale.adsetId,
      attribution?.adId ?? sale.adId,
      sale.utmSource,
      sale.utmMedium,
      sale.utmCampaign,
      sale.utmContent,
      sale.utmTerm,
      sale.eventOccurredAt,
      sale.hasExplicitNet ? 1 : 0,
      extra.gross,
      extra.grossCurrency,
      extra.gross !== null && grossRate
        ? convertToBrl(extra.gross, extra.grossCurrency, grossRate.selling_rate)
        : null,
      extra.method,
      extra.installments,
      extra.recurring ? 1 : 0,
      extra.saleType,
      extra.visitor,
      extra.src,
      origin.sourceId,
      origin.webhookId || null,
      origin.platformName || null,
      provider,
      eventKey
    ),
    env.DB.prepare(
      "INSERT OR IGNORE INTO sale_journey_events(sale_id,status,occurred_at) SELECT s.id,s.status,COALESCE(s.last_event_at,s.occurred_at) FROM sales s WHERE s.provider=? AND s.source_id=? AND s.external_id=? AND s.status=? AND s.last_event_at IS ? AND NOT EXISTS(SELECT 1 FROM webhook_events WHERE provider=? AND event_key=?)"
    ).bind(
      provider,
      origin.sourceId,
      sale.externalId,
      sale.status,
      sale.eventOccurredAt,
      provider,
      eventKey
    ),
    env.DB.prepare(
      "INSERT INTO webhook_events (provider, event_key, processed_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(provider, event_key) DO NOTHING"
    ).bind(provider, eventKey),
  ])
  const stored = await env.DB.prepare(
    "SELECT status, currency, attribution_date, amount_brl FROM sales WHERE provider = ? AND external_id = ? AND source_id = ?"
  )
    .bind(provider, sale.externalId, origin.sourceId)
    .first<{
      status: SaleStatus
      currency: string
      attribution_date: string
      amount_brl: number | null
    }>()
  if (!stored) throw new Error("Não foi possível persistir a venda.")
  if (queueFx && stored.currency !== "BRL" && stored.amount_brl === null) {
    const message: QueueMessage = {
      type: "fx_rate",
      currency: stored.currency,
      date: stored.attribution_date,
    }
    await env.SYNC_QUEUE.send(message)
  }

  if (
    queueFx &&
    extra.gross !== null &&
    extra.grossCurrency !== "BRL" &&
    !grossRate
  )
    await env.SYNC_QUEUE.send({
      type: "fx_rate",
      currency: extra.grossCurrency,
      date: saleDate,
    } satisfies QueueMessage)
  await enqueuePurchase(
    env,
    provider,
    sale.externalId,
    extra.visit,
    body,
    origin.sourceId
  )

  return {
    duplicateEvent: results[2].meta.changes === 0,
    status: stored.status,
    currency: stored.currency,
    date: stored.attribution_date,
    needsFx: stored.amount_brl === null,
    grossNeedsFx: extra.gross !== null && !grossRate,
    grossCurrency: extra.grossCurrency,
  }
}
