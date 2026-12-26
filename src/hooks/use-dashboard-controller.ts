import { apiRequest } from "@/lib/api-client"
import {
  readDashboardLocation,
  dashboardLocationUrl,
  type DashboardLocation,
} from "@/lib/dashboard-location"
import { useConfirmPageLeave } from "@/hooks/use-unsaved-changes"
import { useDashboardMetrics } from "@/hooks/use-dashboard-metrics"
import { useState, useEffect, useEffectEvent, useRef, useCallback } from "react"
import {
  type Page,
  type ChartMode,
  type AuthState,
  type Gateway,
  type Level,
  type CampaignPerformanceFilter,
} from "@/lib/dashboard-types"
import {
  type DateRange,
  dateRangeForDays,
  daysBetween,
} from "@/lib/dashboard-dates"
import { type SaleStatusFilter, type SaleAttributionFilter } from "@/lib/sales"
import { type Sale, type Campaign } from "@/lib/dashboard-data"
import { useFeedback } from "@/hooks/use-feedback"
import { useCampaignColumns } from "@/hooks/use-campaign-columns"
import { useDashboardData } from "@/hooks/use-dashboard-data"
import { useFunnelData } from "@/hooks/use-funnel-data"
import { useSalesData } from "@/hooks/use-sales-data"
import { useSyncController } from "@/hooks/use-sync-controller"

export function useDashboardController(
  authState: AuthState,
  onLogOut: () => void
) {
  const confirmPageLeave = useConfirmPageLeave()
  const [location, setLocation] = useState(readDashboardLocation)
  const {
    page,
    dateRange,
    accountFilter,
    productFilter,
    gatewayFilter,
    level,
    campaignQuery,
    campaignPerformanceFilter,
    salesQuery,
    saleStatusFilter,
    saleAttributionFilter,
    campaignPage,
    salesPage,
  } = location
  const {
    salesTab = "orders",
    funnelPixel = "all",
    funnelMode = "meta",
  } = location
  const period = daysBetween(dateRange)

  const updateLocation = useCallback((patch: Partial<DashboardLocation>) => {
    setLocation((current) => ({ ...current, ...patch }))
  }, [])

  const setSalesPage = useCallback(
    (salesPage: number) => {
      updateLocation({ salesPage })
    },
    [updateLocation]
  )

  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([])

  const [selectedSale, setSelectedSale] = useState<Sale | null>(null)

  const [helpOpen, setHelpOpen] = useState(false)

  const [chartMode, setChartMode] = useState<ChartMode>("Comparar")

  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const [dataRefresh, setDataRefresh] = useState(0)

  const { toast, toastKind, setToast } = useFeedback()

  const { campaignColumns, setCampaignColumns } = useCampaignColumns()

  const {
    dashboardLoading,
    rowsLimited,
    hasPendingCurrency,
    dataReady,
    accountsReady,
    accountsLoading,
    accountsError,
    productsError,
    dataUpdatedAt,
    dashboardError,
    adAccountList,
    liveCampaigns,
    liveSummary,
    liveDaily,
    productOptions,
  } = useDashboardData({
    authState,
    page,
    dateRange,
    level,
    accountFilter,
    gatewayFilter,
    productFilter,
    dataRefresh,
  })

  const { liveFunnel, funnelLoading, funnelError } = useFunnelData({
    pixelFilter: funnelPixel,
    mode: funnelMode,
    enabled: page === "funnel" && authState === "authenticated",
    dateRange,
    accountFilter,
    dataRefresh,
  })

  const {
    liveSalesTotal,
    liveSalesSummary,
    salesLoading,
    salesError,
    liveSales,
  } = useSalesData({
    enabled:
      page === "sales" &&
      salesTab === "orders" &&
      authState === "authenticated",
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
  })

  const { recentActivity, syncing, requestSync } = useSyncController({
    authState,
    dateRange,
    accountFilter,
    adAccountList,
    dataRefresh,
    setToast,
    setDataRefresh,
  })

  function updateReportFilters(patch: Partial<DashboardLocation>) {
    updateLocation({ ...patch, campaignPage: 1, salesPage: 1 })
    setSelectedCampaignIds([])
  }

  function clearFilters() {
    updateReportFilters({
      accountFilter: "all",
      productFilter: "Todos os produtos",
      gatewayFilter: "Todos os gateways",
      ...(page === "campaigns" && {
        campaignQuery: "",
        campaignPerformanceFilter: "all",
      }),
      ...(page === "sales" &&
        salesTab === "orders" && {
          salesQuery: "",
          saleStatusFilter: "all",
          saleAttributionFilter: "all",
        }),
    })
  }

  const {
    visibleCampaigns,
    totals,
    currentSalesPage,
    displayedSales,
    salesTotal,
    salesSummary,
  } = useDashboardMetrics({
    accountFilter,
    productFilter,
    gatewayFilter,
    campaignQuery,
    authState,
    liveCampaigns,
    campaignPerformanceFilter,
    rangeDays: period,
    level,
    liveSummary,
    salesQuery,
    saleStatusFilter,
    saleAttributionFilter,
    liveSales,
    salesPage,
    liveSalesTotal,
    liveSalesSummary,
  })

  const locationUrl = dashboardLocationUrl(location)
  const previousUrl = useRef(locationUrl)
  useEffect(() => {
    const currentUrl = window.location.pathname + window.location.search
    if (currentUrl !== locationUrl)
      window.history.replaceState(window.history.state, "", locationUrl)
    previousUrl.current = locationUrl
  }, [locationUrl])

  function focusPage() {
    window.requestAnimationFrame(() => {
      document.getElementById("main-content")?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: "instant" })
    })
  }

  const handleBrowserNavigation = useEffectEvent(async () => {
    if (!(await confirmPageLeave())) {
      window.history.pushState(null, "", previousUrl.current)
      return
    }
    const next = readDashboardLocation()
    setLocation(next)
    setSelectedCampaignIds([])
    setSelectedSale(null)
    setMobileNavOpen(false)
    if (next.page !== page) focusPage()
  })
  const handleIntegrationNavigation = useEffectEvent(() => navigate("meta-ads"))
  const handleWebhookNavigation = useEffectEvent(() => navigate("webhooks"))
  const handleTrackingNavigation = useEffectEvent(() => navigate("pixels"))
  useEffect(() => {
    const onPopState = () => handleBrowserNavigation()
    const onIntegrations = () => handleIntegrationNavigation()
    const onWebhooks = () => handleWebhookNavigation()
    const onTracking = () => handleTrackingNavigation()
    const refreshDashboard = () => setDataRefresh((value) => value + 1)
    window.addEventListener("popstate", onPopState)
    window.addEventListener("navigate-integrations", onIntegrations)
    window.addEventListener("navigate-webhooks", onWebhooks)
    window.addEventListener("navigate-tracking", onTracking)
    window.addEventListener("dashboard-refresh", refreshDashboard)
    window.addEventListener("meta-connections-changed", refreshDashboard)
    return () => {
      window.removeEventListener("popstate", onPopState)
      window.removeEventListener("navigate-integrations", onIntegrations)
      window.removeEventListener("navigate-webhooks", onWebhooks)
      window.removeEventListener("navigate-tracking", onTracking)
      window.removeEventListener("dashboard-refresh", refreshDashboard)
      window.removeEventListener("meta-connections-changed", refreshDashboard)
    }
  }, [])

  function pageUrl(nextPage: Page) {
    return dashboardLocationUrl({ ...location, page: nextPage })
  }

  async function navigate(
    nextPage: Page,
    patch: Partial<DashboardLocation> = {}
  ) {
    if (nextPage !== page && !(await confirmPageLeave())) return false
    const next = { ...location, ...patch, page: nextPage }
    if (nextPage !== page)
      window.history.pushState(null, "", dashboardLocationUrl(next))
    setLocation(next)
    setMobileNavOpen(false)
    setSelectedSale(null)
    focusPage()
    return true
  }

  function openIntegrations() {
    setHelpOpen(false)
    navigate("meta-ads")
  }

  async function showCampaignSales(campaign: Campaign) {
    if (
      await navigate("sales", {
        salesTab: "orders",
        accountFilter: campaign.accountId,
        saleStatusFilter: "all",
        saleAttributionFilter: "matched",
        salesQuery:
          authState === "authenticated"
            ? campaign.id
            : ((campaign.demoCampaignName ?? campaign.name)
                .split("•")
                .at(-1)
                ?.trim() ?? campaign.name),
        campaignPage: 1,
        salesPage: 1,
      })
    )
      setSelectedCampaignIds([])
  }

  async function logOut() {
    if (!(await confirmPageLeave())) return
    try {
      await apiRequest(
        "/api/auth/logout",
        { method: "POST" },
        "Não foi possível encerrar a sessão."
      )
      onLogOut()
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Não foi possível sair.",
        "error"
      )
    }
  }

  function retryData() {
    setDataRefresh((value) => value + 1)
  }

  return {
    dataRefresh,
    salesTab,
    setSalesTab: (salesTab: "orders" | "origins") =>
      updateLocation({ salesTab }),
    authState,
    mobileNavOpen,
    setMobileNavOpen,
    page,
    navigate,
    pageUrl,
    clearFilters,
    connectAccount: () => navigate("meta-ads"),
    adAccountList,
    accountFilter,
    updateAccountFilter: (accountFilter: string) =>
      updateReportFilters({ accountFilter }),
    setHelpOpen,
    logOut,
    recentActivity,
    period,
    updatePeriod: (days: number) =>
      updateReportFilters({ dateRange: dateRangeForDays(days) }),
    dateRange,
    applyDateRange: (dateRange: DateRange) =>
      updateReportFilters({ dateRange }),
    productFilter,
    updateProductFilter: (productFilter: string) =>
      updateReportFilters({ productFilter }),
    gatewayFilter,
    updateGatewayFilter: (gatewayFilter: Gateway) =>
      updateReportFilters({ gatewayFilter }),
    chartMode,
    setChartMode,
    totals,
    productOptions,
    liveDaily,
    requestSync,
    syncing,
    dashboardLoading,
    rowsLimited,
    hasPendingCurrency,
    dataReady,
    accountsReady,
    accountsLoading,
    accountsError,
    productsError,
    dataUpdatedAt,
    dashboardError,
    retryData,
    campaignQuery,
    updateCampaignQuery: (campaignQuery: string) =>
      updateReportFilters({ campaignQuery }),
    campaignPerformanceFilter,
    updateCampaignPerformanceFilter: (
      campaignPerformanceFilter: CampaignPerformanceFilter
    ) => updateReportFilters({ campaignPerformanceFilter }),
    level,
    updateLevel: (level: Level) => updateReportFilters({ level }),
    visibleCampaigns,
    campaignPage,
    setCampaignPage: (campaignPage: number) => updateLocation({ campaignPage }),
    selectedCampaignIds,
    setSelectedCampaignIds,
    campaignColumns,
    setCampaignColumns,
    showCampaignSales,
    setToast,
    funnelPixel,
    setFunnelPixel: (funnelPixel: string) => updateLocation({ funnelPixel }),
    funnelMode,
    setFunnelMode: (funnelMode: "meta" | "all") =>
      updateLocation({ funnelMode }),
    liveFunnel,
    funnelLoading,
    funnelError,
    salesQuery,
    updateSalesQuery: (salesQuery: string) =>
      updateReportFilters({ salesQuery }),
    displayedSales,
    salesTotal,
    salesSummary,
    salesPage: currentSalesPage,
    setSalesPage,
    salesLoading,
    salesError,
    saleStatusFilter,
    updateSaleStatusFilter: (saleStatusFilter: SaleStatusFilter) =>
      updateReportFilters({ saleStatusFilter }),
    saleAttributionFilter,
    updateSaleAttributionFilter: (
      saleAttributionFilter: SaleAttributionFilter
    ) => updateReportFilters({ saleAttributionFilter }),
    setSelectedSale,
    toast,
    toastKind,
    helpOpen,
    openIntegrations,
    selectedSale,
  }
}

export type DashboardController = ReturnType<typeof useDashboardController>
