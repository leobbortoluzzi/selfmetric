export const webhookPlatforms = {
  hotmart: "Hotmart",
  kiwify: "Kiwify",
  kirvano: "Kirvano",
  cakto: "Cakto",
  cartpanda: "Cartpanda",
  mundpay: "Mundpay",
  generic: "Outra plataforma",
} as const
export type WebhookProvider = keyof typeof webhookPlatforms
export type EventAction =
  | "approved"
  | "pending"
  | "refused"
  | "canceled"
  | "refunded"
  | "chargeback"
  | "ignored"
  | "unsupported"
export const mappingFields = {
  orderId: "Identificador do pedido",
  eventId: "Identificador do evento",
  event: "Tipo do evento",
  status: "Status original",
  purchaseDate: "Data da compra",
  eventDate: "Data do evento",
  productId: "ID do produto",
  productName: "Nome do produto",
  amount: "Valor líquido",
  currency: "Moeda do líquido",
  gross: "Valor bruto",
  grossCurrency: "Moeda do bruto",
  payment: "Pagamento",
  installments: "Parcelas",
  recurring: "Recorrência",
  saleType: "Papel na venda",
  email: "E-mail",
  phone: "Telefone",
  visitorId: "ID do visitante",
  campaignId: "ID da campanha",
  adsetId: "ID do conjunto",
  adId: "ID do anúncio",
  utmSource: "UTM source",
  utmMedium: "UTM medium",
  utmCampaign: "UTM campaign",
  utmContent: "UTM content",
  utmTerm: "UTM term",
  src: "SRC",
  fbp: "FBP",
  fbc: "FBC",
} as const
export type MappingField = keyof typeof mappingFields
export type Selector = {
  path: string
  constant?: string
  unit?: "decimal" | "minor"
  dateFormat?: "iso" | "local" | "seconds" | "milliseconds"
}
export type WebhookConfig = {
  fields: Partial<Record<MappingField, Selector>>
  collectionPath: string
  timezone: string
  rules: {
    value: string
    action: EventAction
    fields?: Partial<Record<MappingField, Selector>>
  }[]
}
export function pathValue(value: unknown, path: string): unknown {
  if (!path) return undefined
  // Deliberately no eval, prototype access, or arbitrary expression language.
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".")
  let result = value
  for (const part of parts) {
    if (["__proto__", "prototype", "constructor"].includes(part))
      return undefined
    if (!result || typeof result !== "object") return undefined
    if (!Object.hasOwn(result, part)) return undefined
    result = (result as Record<string, unknown>)[part]
  }
  return result
}
const rules = (action: EventAction, ...values: string[]) =>
  values.map((value) => ({ value, action }))
export function defaultWebhookConfig(provider: WebhookProvider): WebhookConfig {
  const config: WebhookConfig = {
    fields: {},
    collectionPath: "",
    timezone: "America/Sao_Paulo",
    rules: [],
  }
  const f = (
    key: MappingField,
    path: string,
    options: Partial<Selector> = {}
  ) => {
    config.fields[key] = { path, ...options }
  }
  const money = (
    net: string,
    gross: string,
    currency: string,
    unit: "minor" | "decimal"
  ) => {
    f("amount", net, { unit })
    f("gross", gross, { unit })
    f("currency", currency)
    f("grossCurrency", currency)
  }
  if (provider === "hotmart") {
    f("orderId", "data.purchase.transaction")
    f("event", "event")
    f("eventId", "id")
    f("status", "data.purchase.status")
    f("recurring", "data.subscription.subscriber.code")
    f(
      "purchaseDate",
      "data.purchase.approved_date || data.purchase.order_date",
      {
        dateFormat: "milliseconds",
      }
    )
    f("eventDate", "creation_date", { dateFormat: "milliseconds" })
    f("productId", "data.product.id")
    f("productName", "data.product.name")
    money(
      "data.commissions[source=PRODUCER].value",
      "data.purchase.full_price.value",
      "data.purchase.full_price.currency_value",
      "decimal"
    )
    f("currency", "data.commissions[source=PRODUCER].currency_value")
    f("email", "data.buyer.email")
    f("phone", "data.buyer.checkout_phone")
    f("payment", "data.purchase.payment.type")
    f("installments", "data.purchase.payment.installments_number")
    config.rules = [
      ...rules("approved", "PURCHASE_APPROVED", "PURCHASE_COMPLETE"),
      ...rules("refunded", "PURCHASE_REFUNDED"),
      ...rules("chargeback", "PURCHASE_CHARGEBACK"),
      ...rules("pending", "PURCHASE_BILLET_PRINTED", "PURCHASE_DELAYED"),
      ...rules("canceled", "PURCHASE_CANCELED", "PURCHASE_EXPIRED"),
      ...rules("refused", "PURCHASE_PROTEST"),
    ]
  } else if (provider === "kiwify") {
    f("orderId", "order_id")
    f("event", "webhook_event_type")
    f("status", "order_status")
    f("recurring", "Subscription")
    f("saleType", "sale_type")
    f("purchaseDate", "approved_date || created_at", { dateFormat: "local" })
    f("eventDate", "updated_at", { dateFormat: "local" })
    f("productId", "Product.product_id")
    f("productName", "Product.product_name")
    money(
      "Commissions.my_commission",
      "Commissions.charge_amount",
      "Commissions.currency",
      "minor"
    )
    f("email", "Customer.email")
    f("phone", "Customer.mobile")
    f("payment", "payment_method")
    f("installments", "installments")
    config.rules = [
      ...rules("approved", "order_approved", "paid"),
      ...rules("refunded", "order_refunded", "refunded"),
      ...rules("chargeback", "order_chargeback", "chargedback"),
      ...rules("pending", "pix_created", "billet_created", "waiting_payment"),
      ...rules("refused", "order_rejected", "refused"),
      ...rules("canceled", "canceled"),
      ...rules("ignored", "subscription_canceled", "subscription_late"),
    ]
  } else if (provider === "cakto") {
    config.collectionPath = "data"
    f("orderId", "data.id")
    f("event", "event")
    f("status", "data.status")
    f("recurring", "data.subscription")
    f("purchaseDate", "data.paidAt || data.createdAt")
    f("eventDate", "data.updatedAt")
    f("productId", "data.product.id")
    f("productName", "data.product.name")
    money(
      "data.commissions[type=producer].totalAmount",
      "data.amount",
      "data.offer.currency",
      "decimal"
    )
    f("email", "data.customer.email")
    f("phone", "data.customer.phone")
    f("payment", "data.paymentMethod")
    f("installments", "data.installments")
    config.rules = [
      ...rules("approved", "purchase_approved", "subscription_renewed"),
      ...rules("refunded", "refund"),
      ...rules("chargeback", "chargeback"),
      ...rules("refused", "purchase_refused"),
      ...rules(
        "pending",
        "pix_gerado",
        "boleto_gerado",
        "picpay_gerado",
        "openfinance_nubank_gerado"
      ),
      ...rules(
        "ignored",
        "refund_requested",
        "subscription_canceled",
        "subscription_late",
        "subscription_created",
        "checkout_abandonment"
      ),
    ]
    for (const [event, date] of [
      ["refund", "refundedAt"],
      ["chargeback", "chargedbackAt"],
      ["purchase_approved", "paidAt"],
    ])
      config.rules.find((rule) => rule.value === event)!.fields = {
        eventDate: { path: `data.${date}` },
      }
  } else if (provider === "kirvano") {
    f("orderId", "sale_id")
    f("event", "event")
    f("status", "status")
    f("purchaseDate", "created_at", { dateFormat: "local" })
    f("eventDate", "payment.finished_at", { dateFormat: "local" })
    f("productId", "products[0].id")
    f("productName", "products[0].name")
    money("", "total_price", "", "decimal")
    f("payment", "payment.method")
    f("installments", "payment.installments")
    f("email", "customer.email")
    f("phone", "customer.phone")
    config.rules = [
      ...rules("approved", "SALE_APPROVED"),
      ...rules("refused", "SALE_REFUSED"),
      ...rules("refunded", "SALE_REFUNDED"),
      ...rules("chargeback", "SALE_CHARGEBACK"),
      ...rules("ignored", "SUBSCRIPTION_CANCELED", "ABANDONED_CHECKOUT"),
    ]
  } else if (provider === "mundpay") {
    f("orderId", "data.transaction_id")
    f("event", "event")
    f("status", "data.status")
    f("purchaseDate", "data.created_at")
    f("productId", "data.product.id")
    f("productName", "data.product.name")
    money("", "data.amount", "data.currency", "minor")
    f("email", "data.customer.email")
    f("phone", "data.customer.phone")
    f("payment", "data.payment_method")
    config.rules = [
      ...rules("approved", "paid"),
      ...rules("pending", "awaiting_payment", "incomplete"),
      ...rules("refused", "refused"),
      ...rules("refunded", "refunded"),
      ...rules("chargeback", "chargedback"),
      ...rules("canceled", "canceled"),
    ]
  } else if (provider === "cartpanda") {
    f("event", "event")
    config.rules = [
      ...rules("approved", "order.paid"),
      ...rules("pending", "order.created"),
      ...rules("refunded", "order.refunded"),
      ...rules(
        "ignored",
        "order.updated",
        "product.created",
        "product.updated",
        "product.deleted"
      ),
    ]
  }
  if (provider !== "generic" && provider !== "cartpanda") {
    config.fields.currency ??= { path: "", constant: "BRL" }
    config.fields.grossCurrency ??= { path: "", constant: "BRL" }
    const prefix =
      provider === "cakto"
        ? "data."
        : provider === "mundpay"
          ? "data.tracking."
          : provider === "kiwify"
            ? "TrackingParameters."
            : provider === "kirvano"
              ? "utm."
              : "data.purchase.tracking."
    for (const [field, name] of [
      ["utmSource", "utm_source"],
      ["utmMedium", "utm_medium"],
      ["utmCampaign", "utm_campaign"],
      ["utmContent", "utm_content"],
      ["utmTerm", "utm_term"],
    ] as const)
      f(field, prefix + name)
  }
  if (provider !== "generic")
    f(
      "visitorId",
      "visitor_id || rt_vid || TrackingParameters.rt_vid || tracking.rt_vid || utm.rt_vid || data.rt_vid || data.tracking.rt_vid || data.purchase.origin.rt_vid || data.purchase.tracking.rt_vid"
    )
  return config
}
function selected(payload: unknown, selector?: Selector): unknown {
  if (!selector) return undefined
  if (selector.constant !== undefined) return selector.constant
  if (selector.path.includes(" || ")) {
    for (const path of selector.path.split(" || ")) {
      const candidate = selected(payload, { ...selector, path })
      if (candidate !== undefined && candidate !== null && candidate !== "")
        return candidate
    }
    return undefined
  }
  const match = selector.path.match(/^(.*?)\[([\w]+)=([^\]]+)\]\.(.*)$/)
  if (match) {
    const list = pathValue(payload, match[1])
    const entry = Array.isArray(list)
      ? list.find(
          (item) =>
            String(pathValue(item, match[2])).toLowerCase() ===
            match[3].toLowerCase()
        )
      : undefined
    return pathValue(entry, match[4])
  }
  return pathValue(payload, selector.path)
}
function date(
  value: unknown,
  selector: Selector | undefined,
  timezone: string
) {
  if (value === undefined || value === null || value === "") return undefined
  let result: Date
  if (
    selector?.dateFormat === "seconds" ||
    selector?.dateFormat === "milliseconds"
  )
    result = new Date(
      Number(value) * (selector.dateFormat === "seconds" ? 1000 : 1)
    )
  else if (selector?.dateFormat === "local") {
    const local = String(value).replace(" ", "T")
    const target = new Date(local + "Z")
    if (!Number.isFinite(target.getTime()))
      throw new Error("Data local inválida.")
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(target)
    const part = (type: string) => parts.find((p) => p.type === type)?.value
    const wall = Date.parse(
      `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:${part("second")}Z`
    )
    result = new Date(target.getTime() + target.getTime() - wall)
  } else {
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(String(value)))
      throw new Error("Data ISO precisa incluir fuso horário.")
    result = new Date(String(value))
  }
  if (!Number.isFinite(result.getTime())) throw new Error("Data inválida.")
  return result.toISOString()
}
function money(
  value: unknown,
  selector: Selector | undefined,
  currency: string
) {
  if (value === undefined || value === null || value === "") return undefined
  const raw =
    typeof value === "string" && /R\$|,/.test(value)
      ? value
          .replace(/[^\d,.-]/g, "")
          .replaceAll(".", "")
          .replace(",", ".")
      : value
  const number = Number(raw)
  const digits =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  const result = Math.round(
    number * (selector?.unit === "minor" ? 1 : 10 ** digits)
  )
  if (!Number.isSafeInteger(result) || result < 0)
    throw new Error("Valor monetário inválido.")
  return result
}
export type MappedEvent = {
  action: EventAction
  event: string
  body?: Record<string, unknown>
  errors: string[]
}
export function mapWebhook(
  config: WebhookConfig,
  payload: unknown
): MappedEvent[] {
  const collection = pathValue(payload, config.collectionPath)
  const items = Array.isArray(collection) ? collection : [null]
  if (items.length > 100) throw new Error("Máximo de 100 pedidos por entrega.")
  return items.map((item) => {
    let input = payload
    if (item !== null) {
      const cloned = structuredClone(payload) as Record<string, unknown>
      const parts = config.collectionPath.split(".")
      let node = cloned
      for (const part of parts.slice(0, -1))
        node = node[part] as Record<string, unknown>
      node[parts.at(-1)!] = item
      input = cloned
    }
    const event = String(
      selected(input, config.fields.event) ??
        selected(input, config.fields.status) ??
        ""
    )
    const rule = config.rules.find((r) => r.value === event)
    const status = String(
      selected(input, config.fields.status) ?? ""
    ).toLowerCase()
    if (
      /partial|parcial/.test(status) ||
      /partial|parcial/.test(event.toLowerCase())
    )
      return {
        action: "unsupported",
        event,
        errors: ["Reembolso parcial não suportado."],
      }
    if (/refund_requested|reembolso_solicitado/.test(status))
      return { action: "ignored", event, errors: [] }
    if (!rule)
      return {
        action: "unsupported",
        event,
        errors: ["Evento sem regra explícita."],
      }
    if (rule.action === "ignored" || rule.action === "unsupported")
      return { action: rule.action, event, errors: [] }
    const fields = { ...config.fields, ...rule.fields }
    const value = (key: MappingField) => selected(input, fields[key])
    try {
      const id = value("orderId")
      if (
        (typeof id !== "string" && typeof id !== "number") ||
        !String(id).trim()
      )
        throw new Error("Identificador do pedido ausente.")
      const currency = String(
        value("currency") ?? value("grossCurrency") ?? "BRL"
      ).toUpperCase()
      const grossCurrency = String(
        value("grossCurrency") ?? currency
      ).toUpperCase()
      const net = money(value("amount"), fields.amount, currency)
      const gross = money(value("gross"), fields.gross, grossCurrency)
      if (
        rule.action === "approved" &&
        net === undefined &&
        gross === undefined
      )
        throw new Error("Compra sem valor líquido ou bruto.")
      const purchaseDate = date(
        value("purchaseDate"),
        fields.purchaseDate,
        config.timezone
      )
      if (rule.action === "approved" && !purchaseDate)
        throw new Error("Data da compra ausente.")
      const body: Record<string, unknown> = {
        external_id: String(id),
        transaction: String(id),
        event: rule.action,
        event_id: value("eventId"),
        currency: net !== undefined ? currency : grossCurrency,
        amount_in_cents: net ?? gross ?? 0,
        net_explicit: net !== undefined,
        amount_missing: net === undefined && gross === undefined,
        gross_minor: gross,
        gross_currency: grossCurrency,
        created_at: purchaseDate,
        event_created_at: date(
          value("eventDate"),
          fields.eventDate,
          config.timezone
        ),
        product_id: value("productId"),
        product_name: value("productName"),
        product_missing:
          value("productName") == null || value("productName") === "",
        payment_method: value("payment"),
        installments: value("installments"),
        is_recurring:
          Boolean(value("recurring")) &&
          ![false, "false", 0, "0"].includes(
            value("recurring") as string | number | boolean
          ),
        sale_type: value("saleType"),
        customer: { email: value("email"), phone: value("phone") },
      }
      for (const [key, destination] of [
        ["visitorId", "visitor_id"],
        ["campaignId", "campaign_id"],
        ["adsetId", "adset_id"],
        ["adId", "ad_id"],
        ["utmSource", "utm_source"],
        ["utmMedium", "utm_medium"],
        ["utmCampaign", "utm_campaign"],
        ["utmContent", "utm_content"],
        ["utmTerm", "utm_term"],
        ["src", "src"],
        ["fbp", "fbp"],
        ["fbc", "fbc"],
      ] as const)
        body[destination] = value(key)
      return { action: rule.action, event, body, errors: [] }
    } catch (error) {
      return {
        action: rule.action,
        event,
        errors: [
          error instanceof Error ? error.message : "Mapeamento inválido.",
        ],
      }
    }
  })
}
export function validateWebhookConfig(value: unknown): WebhookConfig {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Configuração inválida.")
  const config = value as WebhookConfig
  if (
    !config.fields ||
    !Array.isArray(config.rules) ||
    config.rules.length > 100 ||
    typeof config.collectionPath !== "string" ||
    config.collectionPath.length > 200
  )
    throw new Error("Campos ou regras inválidos.")
  new Intl.DateTimeFormat("en", { timeZone: config.timezone }).format()
  const checkFields = (fields: Partial<Record<MappingField, Selector>>) => {
    for (const [key, field] of Object.entries(fields)) {
      if (
        !(key in mappingFields) ||
        !field ||
        typeof field.path !== "string" ||
        field.path.length > 300 ||
        (field.constant !== undefined &&
          (typeof field.constant !== "string" ||
            field.constant.length > 300)) ||
        (field.unit !== undefined &&
          !["decimal", "minor"].includes(field.unit)) ||
        (field.dateFormat !== undefined &&
          !["iso", "local", "seconds", "milliseconds"].includes(
            field.dateFormat
          ))
      )
        throw new Error("Seletor inválido.")
    }
  }
  checkFields(config.fields)
  const seen = new Set<string>()
  for (const rule of config.rules) {
    if (
      !rule ||
      typeof rule.value !== "string" ||
      !rule.value ||
      rule.value.length > 150 ||
      seen.has(rule.value) ||
      ![
        "approved",
        "pending",
        "refused",
        "canceled",
        "refunded",
        "chargeback",
        "ignored",
        "unsupported",
      ].includes(rule.action)
    )
      throw new Error("Regra de evento inválida ou duplicada.")
    seen.add(rule.value)
    if (rule.fields) checkFields(rule.fields)
  }
  return config
}
