import type { ApiSale } from "@/lib/api-types"
import type { Sale } from "@/lib/dashboard-data"
import { currencyMinorUnit } from "@/lib/metrics"
import { gatewayLabel } from "@/lib/formatters"

const saleDateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
})

export function mapApiSale(row: ApiSale): Sale {
  const currencyCode = typeof row.currency === "string" ? row.currency : "BRL"
  const nativeAmount =
    Number(row.amount_minor ?? 0) / 10 ** currencyMinorUnit(currencyCode)
  const convertedAmount =
    typeof row.amount_brl === "number" ? row.amount_brl : null
  const status = saleStatusLabel(row.status)
  const timestamp = Date.parse(row.occurred_at)
  const date = Number.isFinite(timestamp)
    ? saleDateFormat.format(timestamp)
    : "—"
  return {
    id: String(row.external_id ?? ""),
    sourceId: row.source_id,
    date,
    product: String(row.product_name ?? "Produto não identificado"),
    buyer: "—",
    gateway: row.platform_name || gatewayLabel(String(row.provider)),
    paymentMethod:
      typeof row.payment_method === "string" ? row.payment_method : undefined,
    grossLabel:
      typeof row.gross_minor === "number"
        ? new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency:
              typeof row.gross_currency === "string"
                ? row.gross_currency
                : currencyCode,
          }).format(
            row.gross_minor /
              10 **
                currencyMinorUnit(
                  typeof row.gross_currency === "string"
                    ? row.gross_currency
                    : currencyCode
                )
          )
        : undefined,
    installments:
      typeof row.installments === "number" ? row.installments : undefined,
    recurring: Boolean(row.is_recurring),
    saleType: String(row.sale_type ?? "producer"),
    amount: convertedAmount ?? 0,
    amountLabel:
      new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: convertedAmount === null ? currencyCode : "BRL",
      }).format(convertedAmount ?? nativeAmount) +
      (convertedAmount === null ? " · aguardando PTAX" : ""),
    status,
    campaign: String(row.campaign_name ?? row.campaign_id ?? "Sem atribuição"),
    matched: Boolean(row.campaign_id || row.adset_id || row.ad_id),
  }
}

export function saleStatusLabel(status: string): Sale["status"] {
  if (status === "canceled") return "Cancelada"
  return status === "approved"
    ? "Aprovada"
    : status === "refunded"
      ? "Reembolsada"
      : status === "chargeback"
        ? "Chargeback"
        : status === "refused"
          ? "Recusada"
          : "Aguardando"
}
