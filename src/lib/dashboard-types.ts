import type { Notify } from "@/hooks/use-feedback"
import { type DateRange } from "@/lib/dashboard-dates"
import { type AdAccount, type Campaign, type Sale } from "@/lib/dashboard-data"
import {
  type SalesSummary,
  type SaleStatusFilter,
  type SaleAttributionFilter,
} from "@/lib/sales"

export type Page =
  | "overview"
  | "campaigns"
  | "funnel"
  | "sales"
  | "meta-ads"
  | "security"
  | "webhooks"
  | "pixels"
  | "visits"

export type Period = number

export type Level = "Campanhas" | "Conjuntos" | "Anúncios"

export type Gateway = string

export type CampaignPerformanceFilter = "all" | "with-sales" | "without-sales"

export type CampaignColumn =
  | "account"
  | "spend"
  | "sales"
  | "revenue"
  | "profit"
  | "roas"
  | "cpa"
  | "cpc"
  | "cpm"
  | "ctr"

export type DashboardTotals = {
  spend: number
  revenue: number
  orders: number
  refunds: number
  refundRate: number
  refundedRevenue: number
  chargebacks: number
  chargebackRevenue: number
  adTax: number
  productTax: number
  arpu: number | null
  clicks: number
  impressions: number
  matchRate: number
  profit: number
  roas: number | null
  roi: number | null
}

export type FunnelMetrics = {
  impressions: number | null
  clicks: number | null
  visitBuyers?: number
  checkoutBuyers?: number
  identifiedBuyers?: number
  unlinkedPurchases?: number
  coverage?: "partial" | "complete"
  mode?: "meta" | "all"
  landingPageViews: number | null
  checkouts: number | null
  purchases: number
}

export type SyncActivity = {
  id: string
  type: "meta"
  status: "queued" | "running" | "completed" | "partial" | "failed"
  date_from: string
  date_to: string
  requested_count: number
  completed_count: number
  error_message: string | null
  created_at: string
  completed_at: string | null
}

export type FiltersProps = {
  period: Period
  setPeriod: (period: Period) => void
  dateRange: DateRange
  onDateRangeApply: (range: DateRange) => void
  accountFilter?: string
  setAccountFilter?: (account: string) => void
  productFilter: string
  productOptions: string[]
  setProductFilter: (product: string) => void
  gatewayFilter: Gateway
  setGatewayFilter: (gateway: Gateway) => void
  query: string
  setQuery: (query: string) => void
}

export type OverviewPageProps = {
  accountsReady: boolean
  period: Period
  setPeriod: (period: Period) => void
  dateRange: DateRange
  onDateRangeApply: (range: DateRange) => void
  accountFilter: string
  setAccountFilter: (account: string) => void
  productFilter: string
  productOptions: string[]
  setProductFilter: (product: string) => void
  gatewayFilter: Gateway
  setGatewayFilter: (gateway: Gateway) => void
  chartMode: "Receita" | "Investimento"
  setChartMode: (mode: "Receita" | "Investimento") => void
  totals: DashboardTotals
  accountOptions: AdAccount[]
  dailyData?: Array<{
    label: string
    date?: string
    spend: number
    revenue: number
  }>
  dataReady: boolean
  dataUpdatedAt: string | null
  onClearFilters: () => void
  demo: boolean
  loading: boolean
  error: string
  onRetry: () => void
}

export type CampaignsPageProps = {
  rowsLimited: boolean
  dataReady: boolean
  onClearFilters: () => void
  period: Period
  setPeriod: (period: Period) => void
  dateRange: DateRange
  onDateRangeApply: (range: DateRange) => void
  accountFilter: string
  setAccountFilter: (account: string) => void
  accountOptions: AdAccount[]
  productFilter: string
  productOptions: string[]
  setProductFilter: (product: string) => void
  gatewayFilter: Gateway
  setGatewayFilter: (gateway: Gateway) => void
  query: string
  setQuery: (query: string) => void
  performanceFilter: CampaignPerformanceFilter
  setPerformanceFilter: (filter: CampaignPerformanceFilter) => void
  level: Level
  setLevel: (level: Level) => void
  rows: Campaign[]
  page: number
  setPage: (page: number) => void
  selectedIds: string[]
  setSelectedIds: (ids: string[]) => void
  columns: Record<CampaignColumn, boolean>
  setColumns: (columns: Record<CampaignColumn, boolean>) => void
  onShowSales: (campaign: Campaign) => void
  onToast: Notify
  demo: boolean
  live: boolean
  loading: boolean
  error: string
  onRetry: () => void
}

export type FunnelPageProps = {
  pixelFilter: string
  setPixelFilter: (value: string) => void
  funnelMode: "meta" | "all"
  setFunnelMode: (value: "meta" | "all") => void
  period: Period
  setPeriod: (period: Period) => void
  dateRange: DateRange
  onDateRangeApply: (range: DateRange) => void
  accountFilter: string
  setAccountFilter: (account: string) => void
  accountOptions: AdAccount[]
  metrics: FunnelMetrics | null
  demo: boolean
  loading: boolean
  error: string
  onRetry: () => void
}

export type SalesPageProps = FiltersProps & {
  onClearFilters: () => void
  rows: Sale[]
  total: number
  summary: SalesSummary | null
  page: number
  setPage: (page: number) => void
  loading: boolean
  error: string
  onRetry: () => void
  statusFilter: SaleStatusFilter
  setStatusFilter: (filter: SaleStatusFilter) => void
  attributionFilter: SaleAttributionFilter
  setAttributionFilter: (filter: SaleAttributionFilter) => void
  onSelectSale: (sale: Sale) => void
  demo: boolean
  accountFilter: string
  setAccountFilter: (account: string) => void
  accountOptions: AdAccount[]
}

export type AuthState =
  | "checking"
  | "setup"
  | "setup-locked"
  | "demo"
  | "authenticated"
  | "required"
  | "error"
