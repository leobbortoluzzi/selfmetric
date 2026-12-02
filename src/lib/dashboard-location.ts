import { isDateRangeWithinLimit } from "@/lib/date-range"
import {
  dateRangeForDays,
  daysBetween,
  type DateRange,
} from "@/lib/dashboard-dates"
import type {
  Page,
  Gateway,
  Level,
  CampaignPerformanceFilter,
} from "@/lib/dashboard-types"
import type { SaleStatusFilter, SaleAttributionFilter } from "@/lib/sales"

export function isLocalDemo() {
  return (
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get("demo") === "1"
  )
}

export type DashboardLocation = {
  page: Page
  salesTab?: "orders" | "origins"
  funnelPixel?: string
  funnelMode?: "meta" | "all"
  dateRange: DateRange
  accountFilter: string
  productFilter: string
  gatewayFilter: Gateway
  level: Level
  campaignQuery: string
  salesQuery: string
  campaignPerformanceFilter: CampaignPerformanceFilter
  saleStatusFilter: SaleStatusFilter
  saleAttributionFilter: SaleAttributionFilter
  campaignPage: number
  salesPage: number
}
function option<T extends string>(
  value: string | null,
  options: readonly T[],
  fallback: T
): T {
  return options.includes(value as T) ? (value as T) : fallback
}
function resultPage(value: string | null) {
  const page = Number(value)
  return Number.isSafeInteger(page) && page > 0 && page < 100000 ? page : 1
}
export function readDashboardLocation(
  search = window.location.search
): DashboardLocation {
  const params = new URLSearchParams(search)
  const from = params.get("from") ?? ""
  const to = params.get("to") ?? ""
  const dateRange = isDateRangeWithinLimit(from, to)
    ? { from, to }
    : dateRangeForDays(14)
  return {
    page: option(
      params.get("view") === "tracking"
        ? "pixels"
        : params.get("view") === "attribution"
          ? "sales"
          : params.get("view"),
      [
        "overview",
        "campaigns",
        "funnel",
        "sales",
        "meta-ads",
        "security",
        "webhooks",
        "pixels",
        "visits",
      ],
      "overview"
    ),
    salesTab:
      params.get("view") === "attribution" ||
      params.get("salestab") === "origins"
        ? "origins"
        : "orders",
    dateRange,
    funnelPixel: params.get("pixel") || "all",
    funnelMode: params.get("funnelmode") === "all" ? "all" : "meta",
    accountFilter: params.get("account") || "all",
    productFilter: params.get("product") || "Todos os produtos",
    gatewayFilter:
      params.get("gateway")?.trim().slice(0, 80) || "Todos os gateways",
    level: option(
      params.get("level"),
      ["Campanhas", "Conjuntos", "Anúncios"],
      "Campanhas"
    ),
    campaignQuery: params.get("campaignq") ?? "",
    salesQuery: params.get("salesq") ?? "",
    campaignPerformanceFilter: option(
      params.get("performance"),
      ["all", "with-sales", "without-sales"],
      "all"
    ),
    saleStatusFilter: option(
      params.get("status"),
      [
        "all",
        "approved",
        "refunded",
        "chargeback",
        "pending",
        "refused",
        "canceled",
      ],
      "all"
    ),
    saleAttributionFilter: option(
      params.get("attribution"),
      ["all", "matched", "unmatched"],
      "all"
    ),
    campaignPage: resultPage(params.get("cpage")),
    salesPage: resultPage(params.get("spage")),
  }
}
export function dashboardLocationUrl(
  state: DashboardLocation,
  pathname = window.location.pathname
) {
  const params = new URLSearchParams({
    view: state.page,
    from: state.dateRange.from,
    to: state.dateRange.to,
  })
  if (typeof window !== "undefined" && isLocalDemo()) params.set("demo", "1")
  const optional: Array<[string, string, string]> = [
    ["salestab", state.salesTab ?? "orders", "orders"],
    ["pixel", state.funnelPixel ?? "all", "all"],
    ["funnelmode", state.funnelMode ?? "meta", "meta"],
    ["account", state.accountFilter, "all"],
    ["product", state.productFilter, "Todos os produtos"],
    ["gateway", state.gatewayFilter, "Todos os gateways"],
    ["level", state.level, "Campanhas"],
    ["campaignq", state.campaignQuery, ""],
    ["salesq", state.salesQuery, ""],
    ["performance", state.campaignPerformanceFilter, "all"],
    ["status", state.saleStatusFilter, "all"],
    ["attribution", state.saleAttributionFilter, "all"],
    ["cpage", String(state.campaignPage), "1"],
    ["spage", String(state.salesPage), "1"],
  ]
  for (const [key, value, fallback] of optional)
    if (value !== fallback) params.set(key, value)
  return `${pathname}?${params}`
}
export function locationPeriod(state: DashboardLocation) {
  return daysBetween(state.dateRange)
}
