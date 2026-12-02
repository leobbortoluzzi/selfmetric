import { useMemo } from "react"
import type { DashboardResponse } from "@/lib/api-types"
import { accounts, type Campaign } from "@/lib/dashboard-data"
import { uniqueProducts } from "@/lib/dashboard-config"
import type { AuthState, Level, Gateway, Page } from "@/lib/dashboard-types"
import type { DateRange } from "@/lib/dashboard-dates"
import { reportParams } from "@/lib/report-params"
import { useReportQuery } from "@/hooks/use-report-query"

const apiLevels = {
  Campanhas: "campaign",
  Conjuntos: "adset",
  Anúncios: "ad",
} satisfies Record<Level, string>

function liveReport(result: DashboardResponse) {
  if (
    result.source !== "live" ||
    !Array.isArray(result.rows) ||
    !result.summary
  )
    throw new Error(
      "A resposta recebida não contém dados válidos do workspace."
    )

  return {
    ...result,
    summary: {
      ...result.summary,
      refunds: result.summary.refundedOrders,
      chargebacks: result.summary.chargebackOrders,
    },
  }
}

type MetaAccountsResponse = {
  accounts?: Array<{ id: string; name: string; timezone_name: string }>
}

function mapAccounts(result: MetaAccountsResponse) {
  return (result.accounts ?? []).map(({ id, name, timezone_name }) => ({
    id,
    name,
    initials: name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase(),
    timezone: timezone_name,
  }))
}

const formatReportDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" })

function readProducts({ products }: { products: string[] }) {
  if (!Array.isArray(products))
    throw new Error("A lista de produtos está indisponível.")
  return products
}

export function useDashboardData({
  authState,
  page,
  dateRange,
  level,
  accountFilter,
  gatewayFilter,
  productFilter,
  dataRefresh,
}: {
  authState: AuthState
  page: Page
  dateRange: DateRange
  level: Level
  accountFilter: string
  gatewayFilter: Gateway
  productFilter: string
  dataRefresh: number
}) {
  const authenticated = authState === "authenticated"
  const demo = authState === "demo"
  const params = reportParams(
    dateRange,
    accountFilter,
    gatewayFilter,
    productFilter
  )
  params.set("level", apiLevels[page === "overview" ? "Campanhas" : level])
  const report = useReportQuery(
    authenticated && (page === "overview" || page === "campaigns")
      ? `/api/dashboard?${params}`
      : null,
    dataRefresh,
    "Não foi possível carregar os dados do dashboard.",
    liveReport
  )
  const accountQuery = useReportQuery(
    authenticated ? "/api/meta/accounts" : null,
    dataRefresh,
    "Não foi possível consultar as contas de anúncio.",
    mapAccounts
  )
  const productQuery = useReportQuery(
    authenticated ? "/api/products" : null,
    dataRefresh,
    "Não foi possível consultar os produtos.",
    readProducts
  )

  const data = report.status === "ready" ? report.data : null
  const liveCampaigns = useMemo<Campaign[] | null>(
    () =>
      data?.rows.map((row) => ({
        ...row,
        name: row.name || row.id,
        status: "—",
        product:
          productFilter === "Todos os produtos"
            ? "Vendas atribuídas"
            : productFilter,
        gateway: gatewayFilter,
        matchRate: 0,
        change: 0,
      })) ?? null,
    [data, gatewayFilter, productFilter]
  )
  const liveDaily = useMemo(
    () =>
      data?.daily?.map((point) => ({
        ...point,
        label: formatReportDate.format(new Date(`${point.date}T00:00:00Z`)),
      })) ?? null,
    [data]
  )

  return {
    rowsLimited: data?.rowsLimited ?? false,
    hasPendingCurrency: data?.summary.hasPendingCurrency ?? false,
    dashboardLoading: report.status === "loading",
    dashboardError: report.status === "error" ? report.error : "",
    accountsReady: accountQuery.status === "ready",
    accountsLoading: accountQuery.status === "loading",
    accountsError: accountQuery.status === "error" ? accountQuery.error : "",
    productsError: productQuery.status === "error" ? productQuery.error : "",
    dataUpdatedAt: report.status === "ready" ? report.updatedAt : null,
    dataReady: demo || report.status === "ready",
    adAccountList: demo
      ? accounts
      : accountQuery.status === "ready"
        ? accountQuery.data
        : [],
    productOptions: demo
      ? uniqueProducts
      : productQuery.status === "ready"
        ? productQuery.data
        : [],
    liveCampaigns,
    liveSummary: data?.summary ?? null,
    liveDaily,
  }
}
