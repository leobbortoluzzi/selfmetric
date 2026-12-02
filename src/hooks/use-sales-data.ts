import { useEffect } from "react"
import { mapApiSale } from "@/lib/sale-mapper"
import { reportParams } from "@/lib/report-params"
import type { SalesResponse } from "@/lib/api-types"
import type { SaleStatusFilter, SaleAttributionFilter } from "@/lib/sales"
import type { Gateway } from "@/lib/dashboard-types"
import type { DateRange } from "@/lib/dashboard-dates"
import { useReportQuery } from "@/hooks/use-report-query"

const pageSize = 25

function mapSalesResponse(result: SalesResponse) {
  return { ...result, sales: result.sales.map(mapApiSale) }
}

export function useSalesData({
  enabled,
  dateRange,
  accountFilter,
  gatewayFilter,
  productFilter,
  salesQuery,
  saleStatusFilter,
  saleAttributionFilter,
  salesPage,
  setSalesPage,
  dataRefresh,
}: {
  enabled: boolean
  dateRange: DateRange
  accountFilter: string
  gatewayFilter: Gateway
  productFilter: string
  salesQuery: string
  saleStatusFilter: SaleStatusFilter
  saleAttributionFilter: SaleAttributionFilter
  salesPage: number
  setSalesPage: (page: number) => void
  dataRefresh: number
}) {
  const params = reportParams(
    dateRange,
    accountFilter,
    gatewayFilter,
    productFilter
  )
  params.set("limit", String(pageSize))
  params.set("offset", String((salesPage - 1) * pageSize))
  if (salesQuery.trim()) params.set("q", salesQuery.trim())
  if (saleStatusFilter !== "all") params.set("status", saleStatusFilter)
  if (saleAttributionFilter !== "all")
    params.set("attribution", saleAttributionFilter)

  const result = useReportQuery(
    enabled ? `/api/sales?${params}` : null,
    dataRefresh,
    "Não foi possível carregar as vendas.",
    mapSalesResponse,
    salesQuery.trim() ? 200 : 0
  )
  const data = result.status === "ready" ? result.data : null
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / pageSize))
    : salesPage
  useEffect(() => {
    if (salesPage > lastPage) setSalesPage(lastPage)
  }, [salesPage, lastPage, setSalesPage])

  return {
    liveSales: data?.sales ?? null,
    liveSalesTotal: data?.total ?? 0,
    liveSalesSummary: data?.summary ?? null,
    salesLoading: result.status === "loading" || salesPage > lastPage,
    salesError: result.status === "error" ? result.error : "",
  }
}
