import type { SalesSummary } from "@/lib/sales"

export type ApiSale = {
  source_id?: string
  platform_name?: string | null
  external_id: string
  provider: string
  status: string
  currency: string
  amount_minor: number
  amount_brl: number | null
  occurred_at: string
  product_name: string
  campaign_name?: string | null
  campaign_id?: string | null
  adset_id?: string | null
  ad_id?: string | null
  payment_method?: string | null
  gross_minor?: number | null
  gross_currency?: string | null
  installments?: number | null
  is_recurring?: number | null
  sale_type?: string | null
}

export type SalesResponse = {
  sales: ApiSale[]
  total: number
  summary: SalesSummary
}

export type LiveDashboardSummary = {
  spend: number
  revenue: number
  allNetRevenue: number
  refundedRevenue: number
  chargebackRevenue: number
  profit: number
  roas: number | null
  roi: number | null
  sales: number
  refunds: number
  chargebacks: number
  refundRate: number
  arpu: number | null
  clicks: number
  impressions: number
  attributedSales: number
  unmatchedSales: number
  hasPendingCurrency?: boolean
}

export type DashboardResponse = {
  source: "live"
  rowsLimited?: boolean
  rows: Array<{
    id: string
    name: string
    accountId: string
    accountName: string
    spend: number
    revenue: number
    sales: number
    clicks: number
    impressions: number
    fxMissing: boolean
  }>
  summary: Omit<LiveDashboardSummary, "refunds" | "chargebacks"> & {
    refundedOrders: number
    chargebackOrders: number
  }
  daily?: Array<{ date: string; spend: number; revenue: number }>
}
