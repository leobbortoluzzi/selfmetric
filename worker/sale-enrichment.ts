import { linkPurchase } from "./journeys"
import { record, text, adReference, recoverAttribution } from "./tracking"
import { hashCapiIdentifier } from "./capi"
import { enqueueCapi } from "./capi"
import { currencyMinorUnit } from "../src/lib/metrics"

export type Provider =
  | "hotmart"
  | "kiwify"
  | "cakto"
  | "kirvano"
  | "cartpanda"
  | "mundpay"
  | "generic"
export function pick(input: unknown, ...paths: string[]): unknown {
  for (const path of paths) {
    let value: unknown = input
    for (const key of path.split(".")) value = record(value)[key]
    if (value !== undefined && value !== null && value !== "") return value
  }
  return null
}
function number(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  let normalized = value.trim().replace(/R\$|US\$|[$€£]|\s/g, "")
  if (!normalized) return null
  if (normalized.includes(","))
    normalized = normalized.replaceAll(".", "").replace(",", ".")
  return Number.isFinite(Number(normalized)) ? Number(normalized) : null
}
function gatewayDate(value: unknown, provider: Provider) {
  if (typeof value !== "string") return value
  // Kirvano's documented local timestamps use Brasília time, without an offset.
  if (
    provider === "kirvano" &&
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
  )
    return value.replace(" ", "T") + "-03:00"
  return value
}
function gatewayStatus(value: unknown): string | null {
  const status = String(value ?? "").toLowerCase()
  if (/chargeback|chargedback/.test(status)) return "chargeback"
  if (/refund/.test(status)) return "refunded"
  if (/refus|declin|reject/.test(status)) return "refused"
  if (/approved|paid|completed|renewed/.test(status)) return "approved"
  if (/pending|waiting|generated|gerado|abandon/.test(status)) return "pending"
  return null
}
export function paymentMethod(value: unknown) {
  const v = String(value ?? "").toLowerCase()
  if (!v) return null
  if (/credit|card|cartao|cartão/.test(v)) return "credit_card"
  if (/pix/.test(v)) return "pix"
  if (/boleto|slip/.test(v)) return "boleto"
  if (/paypal/.test(v)) return "paypal"
  return v.slice(0, 40)
}
export function adaptGateway(
  provider: Provider,
  input: unknown,
  saleType = "producer"
): Record<string, unknown> | null {
  if (provider === "hotmart" || provider === "kiwify") return record(input)
  const data = provider === "cakto" ? (pick(input, "data") ?? input) : input
  const product = record(pick(data, "product"))
  const products = pick(data, "products")
  const first = Array.isArray(products) ? record(products[0]) : {}
  const currency = String(pick(data, "currency") ?? "BRL").toUpperCase()
  const unit = 10 ** currencyMinorUnit(currency)
  const grossMinor = number(pick(data, "gross_minor", "amount_in_cents"))
  const grossMajor = number(
    pick(
      data,
      "gross",
      "total_price",
      "total",
      "amount",
      "value",
      "baseAmount",
      "offer.price"
    )
  )
  const gross =
    grossMinor ?? (grossMajor !== null ? Math.round(grossMajor * unit) : null)
  const commissions = pick(data, "commissions")
  const commission = Array.isArray(commissions)
    ? commissions
        .map(record)
        .find(
          (c) =>
            String(c.type)
              .toLowerCase()
              .replaceAll("_", "-")
              .replace("coproducer", "co-producer") === saleType
        )
    : null
  const netMajor =
    number(pick(data, "net", "netAmount")) ??
    number(pick(commission, "totalAmount", "value", "total_price")) ??
    number(
      pick(data, "commission.total_price", "commission.value", "commission")
    ) ??
    (saleType === "producer"
      ? number(pick(data, "producerCommission", "producer_commission"))
      : null)
  const fees = provider === "cakto" ? number(pick(data, "fees")) : null
  const netMinor = number(pick(data, "net_minor"))
  const net =
    netMinor ??
    (netMajor !== null
      ? Math.round(netMajor * unit)
      : fees !== null
        ? Math.max(0, (gross ?? 0) - Math.round(fees * unit))
        : gross)
  const status =
    gatewayStatus(pick(input, "event")) ?? gatewayStatus(pick(data, "status"))
  if (!status) return null
  const utms = record(
    pick(
      data,
      "utms",
      "utm",
      "tracking",
      "trackingParameters",
      "tracking_parameters"
    )
  )
  const id = pick(
    data,
    "sale_id",
    "order_id",
    "orderId",
    "transaction_id",
    "id",
    "checkout_id"
  )
  if (!id) return null
  return {
    order_id: String(id),
    status,
    amount_in_cents: net ?? undefined,
    amount_missing: net === null,
    net_explicit: netMinor !== null || netMajor !== null || fees !== null,
    product_missing:
      !product.name && !first.name && !pick(data, "product_name"),
    currency,
    gross_minor: gross ?? undefined,
    created_at: gatewayDate(
      pick(data, "created_at", "createdAt", "date"),
      provider
    ),
    event_created_at:
      pick(input, "event_created_at", "updated_at", "timestamp") ??
      gatewayDate(
        pick(data, "updatedAt", "updated_at", "paidAt", "payment.finished_at"),
        provider
      ),
    product_id: product.id ?? first.id ?? pick(data, "product_id"),
    product_name:
      product.name ??
      first.name ??
      pick(data, "product_name") ??
      "Produto não identificado",
    tracking: utms,
    visitor_id: pick(
      data,
      "rt_vid",
      "visitor_id",
      "tracking.rt_vid",
      "utms.rt_vid",
      "trackingParameters.rt_vid",
      "utm.rt_vid"
    ),
    payment_method: pick(
      data,
      "payment_method",
      "paymentMethod",
      "payment.method"
    ),
    installments: pick(data, "installments", "payment.installments"),
    is_recurring:
      [true, 1, "true", "1"].includes(
        pick(data, "recurring", "is_recurring") as string | number | boolean
      ) ||
      String(pick(data, "type")).toUpperCase() === "RECURRING" ||
      /renewed|renewal|recurring/i.test(String(pick(input, "event"))),
    src: pick(data, "src", "tracking.src", "utms.src", "utm.src"),
    event_id: pick(input, "event_id", "webhook_id"),
    customer: {
      email: pick(data, "customer.email", "buyer.email", "customer_email"),
      phone: pick(
        data,
        "customer.phone",
        "customer.phone_number",
        "buyer.phone"
      ),
    },
  }
}
export async function enrichSale(
  db: D1Database,
  provider: Provider,
  input: unknown,
  occurredAt: string,
  currency: string,
  pixelId?: string | null,
  fallbackVisitor?: string | null
) {
  const visitor =
    text(
      pick(
        input,
        "rt_vid",
        "visitor_id",
        "tracking.rt_vid",
        "utm.rt_vid",
        "utms.rt_vid",
        "data.purchase.origin.rt_vid",
        "data.purchase.tracking.rt_vid",
        "TrackingParameters.rt_vid",
        "data.rt_vid",
        "data.tracking.rt_vid"
      ),
      100
    ) ??
    fallbackVisitor ??
    null
  const visit = await recoverAttribution(db, visitor, occurredAt, pixelId)
  const recovered = visit ? record(JSON.parse(visit.utms_json)) : {}
  const purchase = pick(input, "data.purchase", "purchase")
  const grossCurrency = String(
    pick(
      input,
      "gross_currency",
      "data.purchase.full_price.currency_value",
      "data.purchase.full_price.currency_code",
      "data.purchase.price.currency_value",
      "data.purchase.price.currency_code",
      "purchase.full_price.currency_value",
      "purchase.price.currency_value"
    ) ?? currency
  ).toUpperCase()
  let gross = number(
    pick(
      input,
      "gross_minor",
      "gross_amount_minor",
      "data.purchase.gross_minor"
    )
  )
  if (gross === null) {
    const raw = number(
      pick(
        input,
        "gross",
        "gross_amount",
        "data.purchase.full_price.value",
        "data.purchase.price.value",
        "purchase.price.value"
      )
    )
    if (raw !== null)
      gross = Math.round(raw * 10 ** currencyMinorUnit(grossCurrency))
    else if (provider === "kiwify")
      gross = number(pick(input, "order_value", "amount"))
  }
  return {
    visitor,
    visit,
    recovered,
    gross,
    grossCurrency,
    method: paymentMethod(
      pick(
        input,
        "payment_method",
        "paymentMethod",
        "payment.method",
        "data.purchase.payment.type",
        "purchase.payment.type"
      )
    ),
    installments: number(
      pick(
        input,
        "installments",
        "payment.installments",
        "data.purchase.payment.installments_number"
      )
    ),
    recurring: Boolean(
      pick(
        input,
        "is_recurring",
        "recurring",
        "subscription_id",
        "data.subscription.id",
        "subscriptionId"
      )
    ),
    src:
      text(
        pick(
          input,
          "src",
          "tracking.src",
          "TrackingParameters.src",
          "data.purchase.origin.src"
        )
      ) ?? text(recovered.src),
    saleType: ["affiliate", "co-producer"].includes(
      String(record(input).sale_type)
    )
      ? String(record(input).sale_type)
      : "producer",
    purchase,
  }
}
export function recoveredIds(utms: Record<string, unknown>) {
  return {
    campaignId: adReference(utms.utm_campaign),
    adsetId: adReference(utms.utm_medium) ?? adReference(utms.utm_term),
    adId: adReference(utms.utm_content),
  }
}
export async function enqueuePurchase(
  env: Env,
  provider: Provider,
  id: string,
  visit: Awaited<ReturnType<typeof recoverAttribution>>,
  input: unknown,
  sourceId = ""
) {
  await linkPurchase(env.DB, provider, id, sourceId)
  const sale = await env.DB.prepare(
    "SELECT status, currency, amount_minor, gross_minor, gross_currency, occurred_at, visitor_id, pixel_id FROM sales WHERE provider = ? AND external_id = ? AND source_id = ?"
  )
    .bind(provider, id, sourceId)
    .first<{
      status: string
      currency: string
      amount_minor: number
      gross_minor: number | null
      gross_currency: string | null
      occurred_at: string
      visitor_id: string | null
      pixel_id: string | null
    }>()
  if (!sale || sale.status !== "approved") return
  const email = text(
    pick(
      input,
      "customer.email",
      "buyer.email",
      "data.buyer.email",
      "customer_email"
    )
  )?.toLowerCase()
  const phone = text(
    pick(
      input,
      "customer.phone",
      "buyer.phone",
      "data.buyer.checkout_phone",
      "customer.phone_number"
    )
  )?.replace(/\D/g, "")
  await enqueueCapi(
    env,
    {
      event_name: "Purchase",
      event_id: `${provider}-${sourceId ? `${sourceId}-` : ""}${id}`,
      event_time: Math.floor(Date.parse(sale.occurred_at) / 1000),
      action_source: "website",
      event_source_url: visit?.url,
      user_data: {
        em: email ? [await hashCapiIdentifier(email)] : undefined,
        ph: phone ? [await hashCapiIdentifier(phone)] : undefined,
        external_id: sale.visitor_id
          ? [await hashCapiIdentifier(sale.visitor_id)]
          : undefined,
        fbp: visit?.fbp,
        fbc: visit?.fbc,
        client_ip_address: visit?.ip,
        client_user_agent: visit?.user_agent,
      },
      custom_data: {
        value: sale.amount_minor / 10 ** currencyMinorUnit(sale.currency),
        currency: sale.currency,
        ...(sale.gross_minor === null
          ? {}
          : {
              gross:
                sale.gross_minor /
                10 ** currencyMinorUnit(sale.gross_currency ?? sale.currency),
              grossCurrency: sale.gross_currency ?? sale.currency,
            }),
      },
    },
    sale.pixel_id
  )
}
