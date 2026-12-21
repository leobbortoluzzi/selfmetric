import { demoCampaigns } from "@/lib/demo-reports"
import { useMemo } from "react"
import { sales, type Campaign, type Sale } from "@/lib/dashboard-data"
import {
  type Level,
  type DashboardTotals,
  type Gateway,
  type AuthState,
  type CampaignPerformanceFilter,
} from "@/lib/dashboard-types"
import { calculateNetPerformance } from "@/lib/metrics"
import {
  summarizeSales,
  type SaleStatusFilter,
  type SaleAttributionFilter,
  type SalesSummary,
} from "@/lib/sales"
import { type LiveDashboardSummary } from "@/lib/api-types"

export function useDashboardMetrics({
  accountFilter,
  productFilter,
  gatewayFilter,
  campaignQuery,
  authState,
  liveCampaigns,
  campaignPerformanceFilter,
  rangeDays,
  level,
  liveSummary,
  salesQuery,
  saleStatusFilter,
  saleAttributionFilter,
  liveSales,
  salesPage,
  liveSalesTotal,
  liveSalesSummary,
}: {
  accountFilter: string
  productFilter: string
  gatewayFilter: Gateway
  campaignQuery: string
  authState: AuthState
  liveCampaigns: Campaign[] | null
  campaignPerformanceFilter: CampaignPerformanceFilter
  rangeDays: number
  level: Level
  liveSummary: LiveDashboardSummary | null
  salesQuery: string
  saleStatusFilter: SaleStatusFilter
  saleAttributionFilter: SaleAttributionFilter
  liveSales: Sale[] | null
  salesPage: number
  liveSalesTotal: number
  liveSalesSummary: SalesSummary | null
}) {
  const dashboardDemoSales = useMemo(
    () =>
      sales.filter((sale) => {
        const accountMatches =
          accountFilter === "all" || sale.accountId === accountFilter
        const productMatches =
          productFilter === "Todos os produtos" ||
          sale.product === productFilter
        const gatewayMatches =
          gatewayFilter === "Todos os gateways" ||
          sale.gateway === gatewayFilter
        return accountMatches && productMatches && gatewayMatches
      }),
    [accountFilter, gatewayFilter, productFilter]
  )

  const demoCampaignRows = useMemo(
    () => (authState === "demo" ? demoCampaigns(rangeDays, level) : []),
    [authState, rangeDays, level]
  )

  const visibleCampaigns = useMemo(() => {
    const normalizedQuery = campaignQuery.trim().toLocaleLowerCase("pt-BR")
    const campaignSource =
      authState === "authenticated" ? (liveCampaigns ?? []) : demoCampaignRows
    return campaignSource.filter((campaign) => {
      const accountMatches =
        accountFilter === "all" || campaign.accountId === accountFilter
      const productMatches =
        authState === "authenticated" ||
        productFilter === "Todos os produtos" ||
        campaign.product === productFilter
      const gatewayMatches =
        authState === "authenticated" ||
        gatewayFilter === "Todos os gateways" ||
        campaign.gateway === gatewayFilter
      const queryMatches =
        !normalizedQuery ||
        `${campaign.name} ${campaign.id}`
          .toLocaleLowerCase("pt-BR")
          .includes(normalizedQuery)
      const performanceMatches =
        campaignPerformanceFilter === "all" ||
        (campaignPerformanceFilter === "with-sales" && campaign.sales > 0) ||
        (campaignPerformanceFilter === "without-sales" && campaign.sales === 0)
      return (
        accountMatches &&
        productMatches &&
        gatewayMatches &&
        queryMatches &&
        performanceMatches
      )
    })
  }, [
    accountFilter,
    authState,
    campaignPerformanceFilter,
    gatewayFilter,
    liveCampaigns,
    productFilter,
    campaignQuery,
    demoCampaignRows,
  ])

  const overviewCampaigns = useMemo(() => {
    if (authState !== "demo") return []
    return demoCampaigns(rangeDays).filter(
      (campaign) =>
        (accountFilter === "all" || campaign.accountId === accountFilter) &&
        (productFilter === "Todos os produtos" ||
          campaign.product === productFilter) &&
        (gatewayFilter === "Todos os gateways" ||
          campaign.gateway === gatewayFilter)
    )
  }, [accountFilter, authState, gatewayFilter, productFilter, rangeDays])

  const totals = useMemo<DashboardTotals>(() => {
    if (authState === "authenticated" && !liveSummary) {
      return {
        spend: 0,
        revenue: 0,
        orders: 0,
        refunds: 0,
        refundRate: 0,
        refundedRevenue: 0,
        chargebacks: 0,
        chargebackRevenue: 0,
        adTax: 0,
        productTax: 0,
        arpu: null,
        clicks: 0,
        impressions: 0,
        matchRate: 0,
        profit: 0,
        roas: null,
        roi: null,
      }
    }
    if (liveSummary) {
      const matchedRate = liveSummary.sales
        ? Math.round((liveSummary.attributedSales / liveSummary.sales) * 100)
        : 0
      const spend = liveSummary.spend
      const revenue = liveSummary.allNetRevenue
      const netPerformance = calculateNetPerformance(spend, revenue)
      return {
        spend,
        revenue,
        orders: liveSummary.sales,
        refunds: liveSummary.refunds,
        refundRate: liveSummary.refundRate,
        refundedRevenue: liveSummary.refundedRevenue,
        chargebacks: liveSummary.chargebacks,
        chargebackRevenue: liveSummary.chargebackRevenue,
        adTax: netPerformance.adTax,
        productTax: netPerformance.productTax,
        arpu: liveSummary.arpu,
        clicks: liveSummary.clicks,
        impressions: liveSummary.impressions,
        matchRate: matchedRate,
        profit: netPerformance.profit,
        roas: netPerformance.roas,
        roi: netPerformance.roi,
      }
    }
    const spend = overviewCampaigns.reduce((sum, row) => sum + row.spend, 0)
    const revenue = overviewCampaigns.reduce((sum, row) => sum + row.revenue, 0)
    const demoSalesSummary = summarizeSales(dashboardDemoSales)
    const orders = overviewCampaigns.reduce((sum, row) => sum + row.sales, 0)
    const clicks = Math.round(
      overviewCampaigns.reduce((sum, row) => sum + row.clicks, 0)
    )
    const impressions = Math.round(
      overviewCampaigns.reduce((sum, row) => sum + row.impressions, 0)
    )
    const matchedRevenue = overviewCampaigns.reduce(
      (sum, campaign) => sum + (campaign.revenue * campaign.matchRate) / 100,
      0
    )
    const matchRate = revenue ? Math.round((matchedRevenue / revenue) * 100) : 0
    const netPerformance = calculateNetPerformance(spend, revenue)
    const settledSales =
      demoSalesSummary.approved +
      demoSalesSummary.refunded +
      demoSalesSummary.chargebacks
    return {
      spend,
      revenue,
      orders,
      refunds: demoSalesSummary.refunded,
      refundRate: settledSales
        ? (demoSalesSummary.refunded / settledSales) * 100
        : 0,
      refundedRevenue: demoSalesSummary.refundedRevenue,
      chargebacks: demoSalesSummary.chargebacks,
      chargebackRevenue: demoSalesSummary.chargebackRevenue,
      adTax: netPerformance.adTax,
      productTax: netPerformance.productTax,
      arpu: orders > 0 ? revenue / orders : null,
      clicks,
      impressions,
      matchRate,
      profit: netPerformance.profit,
      roas: netPerformance.roas,
      roi: netPerformance.roi,
    }
  }, [authState, dashboardDemoSales, liveSummary, overviewCampaigns])

  const demoFilteredSales = useMemo(() => {
    const normalizedQuery = salesQuery.trim().toLocaleLowerCase("pt-BR")
    return sales.filter((sale) => {
      const gatewayMatches =
        gatewayFilter === "Todos os gateways" || sale.gateway === gatewayFilter
      const productMatches =
        productFilter === "Todos os produtos" || sale.product === productFilter
      const accountMatches =
        accountFilter === "all" || sale.accountId === accountFilter
      const queryMatches =
        !normalizedQuery ||
        `${sale.id} ${sale.product} ${sale.campaign}`
          .toLocaleLowerCase("pt-BR")
          .includes(normalizedQuery)
      const statusMatches =
        saleStatusFilter === "all" ||
        (saleStatusFilter === "approved" && sale.status === "Aprovada") ||
        (saleStatusFilter === "refunded" && sale.status === "Reembolsada") ||
        (saleStatusFilter === "chargeback" && sale.status === "Chargeback") ||
        (saleStatusFilter === "pending" && sale.status === "Aguardando") ||
        (saleStatusFilter === "refused" && sale.status === "Recusada") ||
        (saleStatusFilter === "canceled" && sale.status === "Cancelada")
      const attributionMatches =
        saleAttributionFilter === "all" ||
        (saleAttributionFilter === "matched" && sale.matched) ||
        (saleAttributionFilter === "unmatched" && !sale.matched)
      return (
        gatewayMatches &&
        productMatches &&
        accountMatches &&
        queryMatches &&
        statusMatches &&
        attributionMatches
      )
    })
  }, [
    accountFilter,
    gatewayFilter,
    productFilter,
    salesQuery,
    saleAttributionFilter,
    saleStatusFilter,
  ])

  const currentSalesPage =
    authState === "demo"
      ? Math.min(
          salesPage,
          Math.max(1, Math.ceil(demoFilteredSales.length / 25))
        )
      : salesPage
  const displayedSales =
    authState === "authenticated"
      ? (liveSales ?? [])
      : demoFilteredSales.slice(
          (currentSalesPage - 1) * 25,
          currentSalesPage * 25
        )

  const salesTotal =
    authState === "authenticated" ? liveSalesTotal : demoFilteredSales.length

  const demoSalesSummary = useMemo(
    () => summarizeSales(demoFilteredSales),
    [demoFilteredSales]
  )

  const salesSummary =
    authState === "authenticated" ? liveSalesSummary : demoSalesSummary
  return {
    visibleCampaigns,
    totals,
    currentSalesPage,
    displayedSales,
    salesTotal,
    salesSummary,
    demoFilteredSales,
  }
}
