import { Component, Suspense, lazy, type ReactNode } from "react"
import { demoFunnelMetrics } from "@/lib/dashboard-config"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { type Gateway } from "@/lib/dashboard-types"

import type { DashboardController } from "@/hooks/use-dashboard-controller"
const OverviewPage = lazy(() =>
  import("./overview-page").then((module) => ({ default: module.OverviewPage }))
)

const CampaignsPage = lazy(() =>
  import("./campaigns-page").then((module) => ({
    default: module.CampaignsPage,
  }))
)

const FunnelPage = lazy(() =>
  import("./funnel-page").then((module) => ({ default: module.FunnelPage }))
)

const SalesPage = lazy(() =>
  import("./sales-page").then((module) => ({ default: module.SalesPage }))
)

const MetaAdsPage = lazy(() =>
  import("./meta-ads-page").then((m) => ({ default: m.MetaAdsPage }))
)
const PixelsPage = lazy(() =>
  import("./pixels-page").then((m) => ({ default: m.PixelsPage }))
)
const VisitsPage = lazy(() =>
  import("./visits-page").then((m) => ({ default: m.VisitsPage }))
)

const WebhooksPage = lazy(() =>
  import("./webhooks-page").then((module) => ({ default: module.WebhooksPage }))
)

const AttributionPage = lazy(() =>
  import("@/components/dashboard/attribution-page").then((module) => ({
    default: module.AttributionPage,
  }))
)

const SecurityPage = lazy(() =>
  import("./security-page").then((module) => ({ default: module.SecurityPage }))
)

class PageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className="report-notice" role="alert">
        <p>Não foi possível abrir esta página.</p>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => window.location.reload()}
        >
          Recarregar página
        </button>
      </section>
    )
  }
}

export function DashboardContent({
  page,
  salesTab,
  setSalesTab,
  clearFilters,
  dataReady,
  dataRefresh,
  dataUpdatedAt,
  period,
  updatePeriod,
  dateRange,
  applyDateRange,
  accountFilter,
  updateAccountFilter,
  productFilter,
  updateProductFilter,
  gatewayFilter,
  updateGatewayFilter,
  chartMode,
  setChartMode,
  totals,
  adAccountList,
  productOptions,
  liveDaily,
  authState,
  dashboardLoading,
  rowsLimited,
  hasPendingCurrency,
  accountsReady,
  dashboardError,
  retryData,
  productsError,
  campaignQuery,
  updateCampaignQuery,
  campaignPerformanceFilter,
  updateCampaignPerformanceFilter,
  level,
  updateLevel,
  visibleCampaigns,
  campaignPage,
  setCampaignPage,
  selectedCampaignIds,
  setSelectedCampaignIds,
  campaignColumns,
  setCampaignColumns,
  showCampaignSales,
  setToast,
  funnelPixel,
  setFunnelPixel,
  funnelMode,
  setFunnelMode,
  liveFunnel,
  funnelLoading,
  funnelError,
  salesQuery,
  updateSalesQuery,
  displayedSales,
  salesTotal,
  salesSummary,
  salesPage,
  setSalesPage,
  salesLoading,
  salesError,
  saleStatusFilter,
  updateSaleStatusFilter,
  saleAttributionFilter,
  updateSaleAttributionFilter,
  setSelectedSale,
}: Pick<
  DashboardController,
  | "salesTab"
  | "setSalesTab"
  | "page"
  | "clearFilters"
  | "dataRefresh"
  | "dataReady"
  | "dataUpdatedAt"
  | "period"
  | "updatePeriod"
  | "dateRange"
  | "applyDateRange"
  | "accountFilter"
  | "updateAccountFilter"
  | "productFilter"
  | "updateProductFilter"
  | "gatewayFilter"
  | "updateGatewayFilter"
  | "chartMode"
  | "setChartMode"
  | "totals"
  | "adAccountList"
  | "productOptions"
  | "liveDaily"
  | "authState"
  | "dashboardLoading"
  | "rowsLimited"
  | "hasPendingCurrency"
  | "accountsReady"
  | "dashboardError"
  | "retryData"
  | "productsError"
  | "campaignQuery"
  | "updateCampaignQuery"
  | "campaignPerformanceFilter"
  | "updateCampaignPerformanceFilter"
  | "level"
  | "updateLevel"
  | "visibleCampaigns"
  | "campaignPage"
  | "setCampaignPage"
  | "selectedCampaignIds"
  | "setSelectedCampaignIds"
  | "campaignColumns"
  | "setCampaignColumns"
  | "showCampaignSales"
  | "setToast"
  | "funnelPixel"
  | "setFunnelPixel"
  | "funnelMode"
  | "setFunnelMode"
  | "liveFunnel"
  | "funnelLoading"
  | "funnelError"
  | "salesQuery"
  | "updateSalesQuery"
  | "displayedSales"
  | "salesTotal"
  | "salesSummary"
  | "salesPage"
  | "setSalesPage"
  | "salesLoading"
  | "salesError"
  | "saleStatusFilter"
  | "updateSaleStatusFilter"
  | "saleAttributionFilter"
  | "updateSaleAttributionFilter"
  | "setSelectedSale"
>) {
  return (
    <main className="page-content" id="main-content" tabIndex={-1}>
      {productsError && ["overview", "campaigns", "sales"].includes(page) && (
        <div className="report-notice" role="status">
          <p>{productsError} O filtro de produtos está indisponível.</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={retryData}
          >
            Tentar novamente
          </button>
        </div>
      )}
      {hasPendingCurrency && (
        <p className="report-notice" role="status">
          Há valores aguardando cotação PTAX. Os indicadores financeiros incluem
          apenas valores já convertidos em reais.
        </p>
      )}
      <PageErrorBoundary key={page}>
        <Suspense fallback={<p role="status">Carregando página…</p>}>
          {page === "overview" && (
            <OverviewPage
              accountsReady={accountsReady}
              dataReady={dataReady}
              dataUpdatedAt={dataUpdatedAt}
              onClearFilters={clearFilters}
              period={period}
              setPeriod={updatePeriod}
              dateRange={dateRange}
              onDateRangeApply={applyDateRange}
              accountFilter={accountFilter}
              setAccountFilter={updateAccountFilter}
              productFilter={productFilter}
              setProductFilter={updateProductFilter}
              gatewayFilter={gatewayFilter}
              setGatewayFilter={updateGatewayFilter}
              chartMode={chartMode}
              setChartMode={setChartMode}
              totals={totals}
              accountOptions={adAccountList}
              productOptions={productOptions}
              dailyData={liveDaily ?? undefined}
              demo={authState === "demo"}
              loading={dashboardLoading}
              error={dashboardError}
              onRetry={retryData}
            />
          )}
          {page === "campaigns" && (
            <CampaignsPage
              rowsLimited={rowsLimited}
              dataReady={dataReady}
              onClearFilters={clearFilters}
              period={period}
              setPeriod={updatePeriod}
              dateRange={dateRange}
              onDateRangeApply={applyDateRange}
              accountFilter={accountFilter}
              setAccountFilter={updateAccountFilter}
              accountOptions={adAccountList}
              productFilter={productFilter}
              productOptions={productOptions}
              setProductFilter={updateProductFilter}
              gatewayFilter={gatewayFilter}
              setGatewayFilter={updateGatewayFilter}
              query={campaignQuery}
              setQuery={updateCampaignQuery}
              performanceFilter={campaignPerformanceFilter}
              setPerformanceFilter={updateCampaignPerformanceFilter}
              level={level}
              setLevel={updateLevel}
              rows={visibleCampaigns}
              page={campaignPage}
              setPage={setCampaignPage}
              selectedIds={selectedCampaignIds}
              setSelectedIds={setSelectedCampaignIds}
              columns={campaignColumns}
              setColumns={setCampaignColumns}
              onShowSales={showCampaignSales}
              onToast={setToast}
              demo={authState === "demo"}
              live={authState === "authenticated"}
              loading={dashboardLoading}
              error={dashboardError}
              onRetry={retryData}
            />
          )}
          {page === "funnel" && (
            <FunnelPage
              pixelFilter={funnelPixel}
              setPixelFilter={setFunnelPixel}
              funnelMode={funnelMode}
              setFunnelMode={setFunnelMode}
              period={period}
              setPeriod={updatePeriod}
              dateRange={dateRange}
              onDateRangeApply={applyDateRange}
              accountFilter={accountFilter}
              setAccountFilter={updateAccountFilter}
              accountOptions={adAccountList}
              metrics={
                authState === "authenticated" ? liveFunnel : demoFunnelMetrics
              }
              demo={authState === "demo"}
              loading={funnelLoading}
              error={funnelError}
              onRetry={retryData}
            />
          )}
          {page === "sales" && (
            <Tabs
              value={salesTab}
              onValueChange={(value) =>
                setSalesTab(value as "orders" | "origins")
              }
              className="integration-tabs sales-workspace"
            >
              <div className="page-heading">
                <div>
                  <h1>Vendas</h1>
                  <p>
                    Consulte os pedidos ou compare as origens que geram receita.
                  </p>
                </div>
              </div>
              <TabsList
                className="integration-tab-list"
                aria-label="Visões de vendas"
              >
                <TabsTrigger value="orders">Pedidos</TabsTrigger>
                <TabsTrigger value="origins">Por origem</TabsTrigger>
              </TabsList>
              <TabsContent value="orders">
                <SalesPage
                  embedded
                  onClearFilters={clearFilters}
                  period={period}
                  setPeriod={updatePeriod}
                  dateRange={dateRange}
                  onDateRangeApply={applyDateRange}
                  gatewayFilter={gatewayFilter}
                  setGatewayFilter={updateGatewayFilter}
                  productFilter={productFilter}
                  setProductFilter={updateProductFilter}
                  query={salesQuery}
                  setQuery={updateSalesQuery}
                  rows={displayedSales}
                  total={salesTotal}
                  summary={salesSummary}
                  page={salesPage}
                  setPage={setSalesPage}
                  loading={salesLoading}
                  error={salesError}
                  onRetry={retryData}
                  statusFilter={saleStatusFilter}
                  setStatusFilter={updateSaleStatusFilter}
                  attributionFilter={saleAttributionFilter}
                  setAttributionFilter={updateSaleAttributionFilter}
                  onSelectSale={setSelectedSale}
                  accountFilter={accountFilter}
                  setAccountFilter={updateAccountFilter}
                  accountOptions={adAccountList}
                  productOptions={productOptions}
                  demo={authState === "demo"}
                />
              </TabsContent>
              <TabsContent value="origins">
                <AttributionPage
                  embedded
                  revision={dataRefresh}
                  period={period}
                  onPeriodChange={updatePeriod}
                  dateRange={dateRange}
                  onDateRangeApply={applyDateRange}
                  accountId={accountFilter}
                  product={productFilter}
                  provider={gatewayFilter}
                  accounts={adAccountList}
                  products={productOptions}
                  onAccountChange={updateAccountFilter}
                  onProductChange={updateProductFilter}
                  onProviderChange={(value) =>
                    updateGatewayFilter(value as Gateway)
                  }
                  demo={authState === "demo"}
                />
              </TabsContent>
            </Tabs>
          )}
          {page === "meta-ads" && (
            <MetaAdsPage onToast={setToast} demo={authState === "demo"} />
          )}
          {page === "pixels" && (
            <PixelsPage onToast={setToast} demo={authState === "demo"} />
          )}
          {page === "visits" && (
            <VisitsPage
              onToast={setToast}
              onSelectSale={setSelectedSale}
              demo={authState === "demo"}
              dateRange={dateRange}
              period={period}
              onPeriodChange={updatePeriod}
              onDateRangeApply={applyDateRange}
            />
          )}
          {page === "webhooks" && (
            <WebhooksPage demo={authState === "demo"} onToast={setToast} />
          )}
          {page === "security" && (
            <SecurityPage demo={authState === "demo"} onToast={setToast} />
          )}
        </Suspense>
      </PageErrorBoundary>
    </main>
  )
}
