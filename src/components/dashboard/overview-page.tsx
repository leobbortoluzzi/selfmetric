import { useGatewayOptions } from "@/hooks/use-gateway-options"
import { type OverviewPageProps, type Gateway } from "@/lib/dashboard-types"
import { useMemo } from "react"
import { daysBetween } from "@/lib/dashboard-dates"
import { dailyMetrics } from "@/lib/dashboard-data"
import { Button } from "@/components/ui/button"
import {
  ArrowRight,
  Clock3,
  SlidersHorizontal,
  ChevronDown,
  Info,
  Plug,
  Webhook,
} from "lucide-react"
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
import {
  Alert,
  AlertTitle,
  AlertDescription,
  AlertAction,
} from "@/components/ui/alert"
import { PeriodSelector } from "@/components/dashboard/period-selector"
import { FilterSelect } from "@/components/dashboard/filter-select"
import { MetricCard } from "@/components/dashboard/metric-card"
import { preciseCurrency, formatPercent, numberFormat } from "@/lib/formatters"
import { AD_TAX_RATE, PRODUCT_TAX_RATE } from "@/lib/metrics"
import { Card, CardHeader, CardContent } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PerformanceChart } from "@/components/dashboard/performance-chart"

export function OverviewPage(props: OverviewPageProps) {
  const gatewayOptions = useGatewayOptions(props.demo)

  const filterCount =
    Number(props.accountFilter !== "all") +
    Number(props.productFilter !== "Todos os produtos") +
    Number(props.gatewayFilter !== "Todos os gateways")
  const filtered = filterCount > 0
  const noMovement =
    props.dataReady &&
    props.totals.spend === 0 &&
    props.totals.revenue === 0 &&
    props.totals.orders === 0
  const disconnected =
    noMovement &&
    props.accountsReady &&
    !props.accountOptions.length &&
    !filtered

  const accountName = props.accountOptions.find(
    (account) => account.id === props.accountFilter
  )?.name
  const chartData = useMemo(() => {
    if (props.dailyData) return props.dailyData
    if (!props.demo) return []

    const dayCount = Math.max(1, Math.min(120, daysBetween(props.dateRange)))
    const sourcePoints = Array.from(
      { length: dayCount },
      (_, index) => dailyMetrics[index % dailyMetrics.length]
    )
    const spendWeight =
      sourcePoints.reduce((sum, point) => sum + point.spend, 0) || 1
    const revenueWeight =
      sourcePoints.reduce((sum, point) => sum + point.revenue, 0) || 1
    const date = new Date(`${props.dateRange.from}T00:00:00.000Z`)

    return sourcePoints.map((point, index) => {
      const pointDate = new Date(date)
      pointDate.setUTCDate(pointDate.getUTCDate() + index)
      return {
        date: pointDate.toISOString().slice(0, 10),
        label: pointDate.toLocaleDateString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          timeZone: "UTC",
        }),
        spend: (point.spend / spendWeight) * props.totals.spend,
        revenue: (point.revenue / revenueWeight) * props.totals.revenue,
      }
    })
  }, [
    props.dailyData,
    props.demo,
    props.dateRange,
    props.totals.revenue,
    props.totals.spend,
  ])

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Visão geral</h1>
          <p>Acompanhe investimento, receita e lucro no período selecionado.</p>
        </div>
      </div>

      {props.demo && (
        <Alert className="demo-notice" role="note">
          <Info aria-hidden="true" />
          <div className="demo-notice-copy">
            <AlertTitle>Dados de demonstração</AlertTitle>
            <AlertDescription>
              Explore o painel com exemplos. Saia da demonstração para usar suas
              integrações.
            </AlertDescription>
          </div>
          <AlertAction className="demo-notice-action">
            <Button
              nativeButton={false}
              render={<a href={window.location.pathname} />}
              size="sm"
              variant="link"
            >
              Abrir workspace
              <ArrowRight data-icon="inline-end" />
            </Button>
          </AlertAction>
        </Alert>
      )}

      <div className="filter-bar overview-filter-bar">
        <PeriodSelector
          ariaLabel="Período"
          onDateRangeApply={props.onDateRangeApply}
          onPeriodChange={props.setPeriod}
          period={props.period}
          value={props.dateRange}
        />
        <details className="overview-source-filters">
          <summary>
            <SlidersHorizontal size={15} aria-hidden="true" />
            Filtros
            {filtered && (
              <span aria-label={`${filterCount} filtros ativos`}>
                {filterCount}
              </span>
            )}
            <ChevronDown
              size={14}
              className="filter-chevron"
              aria-hidden="true"
            />
          </summary>
          <div className="overview-source-grid">
            <div className="select-filter">
              <span>Conta</span>
              <FilterSelect
                ariaLabel="Filtrar por conta"
                value={props.accountFilter}
                onValueChange={props.setAccountFilter}
                className="select-filter-control"
                options={[
                  { value: "all", label: "Todas as contas" },
                  ...props.accountOptions.map((account) => ({
                    value: account.id,
                    label: account.name,
                  })),
                ]}
              />
            </div>
            <div className="select-filter product-filter">
              <span>Produto</span>
              <FilterSelect
                ariaLabel="Filtrar por produto"
                value={props.productFilter}
                onValueChange={props.setProductFilter}
                className="select-filter-control"
                options={[
                  { value: "Todos os produtos", label: "Todos os produtos" },
                  ...props.productOptions.map((product) => ({
                    value: product,
                    label: product,
                  })),
                ]}
              />
            </div>
            <div className="select-filter gateway-filter">
              <span>Gateway</span>
              <FilterSelect
                ariaLabel="Filtrar por gateway"
                value={props.gatewayFilter}
                onValueChange={(value) =>
                  props.setGatewayFilter(value as Gateway)
                }
                className="select-filter-control"
                options={gatewayOptions}
              />
            </div>
            {filtered && (
              <Button variant="ghost" onClick={props.onClearFilters}>
                Limpar filtros
              </Button>
            )}
          </div>
        </details>
      </div>

      {props.error && (
        <Alert className="inline-error" variant="destructive">
          <AlertDescription>
            {props.error} Tente novamente para consultar os indicadores.
          </AlertDescription>
          <Button onClick={props.onRetry} size="sm" variant="outline">
            Tentar novamente
          </Button>
        </Alert>
      )}
      {!props.dataReady || props.loading ? (
        <Empty className="data-state" aria-busy={props.loading}>
          <EmptyHeader>
            <EmptyTitle>
              {props.loading
                ? "Consultando o resultado do período…"
                : "Dados indisponíveis"}
            </EmptyTitle>
            <EmptyDescription>
              {props.loading
                ? "Os indicadores serão exibidos assim que a consulta terminar."
                : "Tente consultar novamente para ver investimento, receita e lucro."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : noMovement ? (
        <Empty className="data-state">
          <EmptyHeader>
            <EmptyTitle>
              {disconnected
                ? "Conecte investimento e vendas"
                : "Sem movimento neste período"}
            </EmptyTitle>
            <EmptyDescription>
              {disconnected
                ? "Conecte a Meta e seus gateways para acompanhar o resultado das campanhas."
                : "A consulta terminou, mas não há investimento nem vendas neste recorte."}
            </EmptyDescription>
          </EmptyHeader>
          {disconnected ? (
            <div className="data-state-actions">
              <Button
                onClick={() =>
                  window.dispatchEvent(new Event("navigate-integrations"))
                }
              >
                <Plug aria-hidden="true" data-icon="inline-start" />
                Conectar Meta Ads
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  window.dispatchEvent(new Event("navigate-webhooks"))
                }
              >
                <Webhook aria-hidden="true" data-icon="inline-start" />
                Configurar webhook
              </Button>
            </div>
          ) : (
            <div className="data-state-actions">
              {filtered && (
                <Button onClick={props.onClearFilters}>Limpar filtros</Button>
              )}
              {props.period !== 14 && (
                <Button
                  variant={filtered ? "outline" : "default"}
                  onClick={() => props.setPeriod(14)}
                >
                  Ver últimos 14 dias
                </Button>
              )}
            </div>
          )}
        </Empty>
      ) : (
        <>
          <dl className="primary-metrics" aria-label="Resultado do período">
            <MetricCard
              label="Investimento"
              value={preciseCurrency.format(props.totals.spend)}
              detail="Valor investido no Meta Ads, sem imposto estimado."
            />
            <MetricCard
              label="Receita líquida"
              value={preciseCurrency.format(props.totals.revenue)}
              detail="Vendas aprovadas; reembolsos e chargebacks excluídos."
            />
            <MetricCard
              label="Lucro estimado"
              emphasis
              tone={props.totals.profit < 0 ? "negative" : undefined}
              value={preciseCurrency.format(props.totals.profit)}
              detail="Receita menos investimento e impostos estimados."
            />
          </dl>
          <dl className="efficiency-metrics" aria-label="Eficiência e volume">
            <div>
              <dt>ROAS</dt>
              <dd>
                {props.totals.roas === null
                  ? "—"
                  : `${props.totals.roas.toFixed(2).replace(".", ",")}x`}
                <small>Receita ÷ investimento</small>
              </dd>
            </div>
            <div>
              <dt>ROI estimado</dt>
              <dd>
                {props.totals.roi === null
                  ? "—"
                  : `${formatPercent(props.totals.roi * 100)}%`}
                <small>Considera impostos estimados</small>
              </dd>
            </div>
            <div>
              <dt>Vendas aprovadas</dt>
              <dd>
                {numberFormat.format(props.totals.orders)}
                <small>
                  Média{" "}
                  {props.totals.arpu === null
                    ? "—"
                    : preciseCurrency.format(props.totals.arpu)}{" "}
                  por venda
                </small>
              </dd>
            </div>
          </dl>

          <div className="analytics-grid">
            <Card className="panel performance-panel">
              <CardHeader className="panel-header chart-header">
                <div>
                  <h2>Evolução no período</h2>
                  <p>Valores diários em reais</p>
                </div>
                <div className="chart-actions">
                  <ToggleGroup
                    aria-label="Métrica do gráfico"
                    className="chart-switch"
                    onValueChange={(selected) => {
                      if (selected[0]) {
                        props.setChartMode(
                          selected[0] as "Receita" | "Investimento"
                        )
                      }
                    }}
                    value={[props.chartMode]}
                  >
                    <ToggleGroupItem value="Receita">Receita</ToggleGroupItem>
                    <ToggleGroupItem value="Investimento">
                      Investimento
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </CardHeader>
              <CardContent className="performance-panel-content">
                <PerformanceChart
                  key={`${props.dateRange.from}/${props.dateRange.to}`}
                  mode={props.chartMode}
                  data={chartData}
                />
                <div className="chart-tools">
                  <details className="chart-values" hidden={!chartData.length}>
                    <summary>
                      Dados por dia <ChevronDown size={14} aria-hidden="true" />
                    </summary>
                    <div
                      className="chart-data-table table-scroll"
                      tabIndex={0}
                      role="region"
                      aria-label="Valores diários do gráfico"
                    >
                      <table>
                        <caption>Investimento e receita por dia</caption>
                        <thead>
                          <tr>
                            <th>Data</th>
                            <th>Investimento</th>
                            <th>Receita líquida</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chartData.map((point) => (
                            <tr key={point.date ?? point.label}>
                              <th scope="row">{point.label}</th>
                              <td>{preciseCurrency.format(point.spend)}</td>
                              <td>{preciseCurrency.format(point.revenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                  <span className="chart-timezone">
                    Fuso:{" "}
                    {props.accountOptions.find(
                      (item) => item.id === props.accountFilter
                    )?.timezone || "Horário da conta"}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          <details className="deductions-panel">
            <summary>
              Perdas e impostos estimados{" "}
              <span>Ver composição do resultado</span>
            </summary>
            <dl className="deductions-list">
              <div>
                <dt>Receita reembolsada</dt>
                <dd>
                  {preciseCurrency.format(props.totals.refundedRevenue)}
                  <small>
                    {props.totals.refunds} pedidos ·{" "}
                    {formatPercent(props.totals.refundRate)}% das vendas
                    finalizadas
                  </small>
                </dd>
              </div>
              <div>
                <dt>Chargebacks</dt>
                <dd>
                  {preciseCurrency.format(props.totals.chargebackRevenue)}

                  <small>{props.totals.chargebacks} pedidos contestados</small>
                </dd>
              </div>
              <div>
                <dt>
                  Imposto sobre anúncios · {formatPercent(AD_TAX_RATE * 100)}%
                </dt>
                <dd>
                  {preciseCurrency.format(props.totals.adTax)}
                  <small>Estimativa sobre investimento</small>
                </dd>
              </div>
              <div>
                <dt>
                  Imposto sobre produtos ·{" "}
                  {formatPercent(PRODUCT_TAX_RATE * 100)}%
                </dt>
                <dd>
                  {preciseCurrency.format(props.totals.productTax)}
                  <small>Estimativa sobre receita líquida</small>
                </dd>
              </div>
            </dl>
          </details>
          <div className="secondary-metrics">
            <span>{numberFormat.format(props.totals.clicks)} cliques</span>
            <span>
              {numberFormat.format(props.totals.impressions)} impressões
            </span>
            <span className="metric-account-note">
              {accountName
                ? `Conta: ${accountName}`
                : `${props.accountOptions.length} contas ${props.demo ? "de exemplo" : "de anúncio"}`}
            </span>
          </div>
          {props.dataUpdatedAt && !props.demo && (
            <p className="data-timestamp">
              Última consulta válida:{" "}
              {new Date(props.dataUpdatedAt).toLocaleString("pt-BR")}. A
              sincronização das fontes pode ter ocorrido antes.
            </p>
          )}
        </>
      )}
      <div className="disclaimer">
        <Clock3 size={14} /> O lucro e o ROI incluem estimativas de 12,5% sobre
        anúncios e 6% sobre a receita líquida. A receita média considera vendas
        aprovadas, sem representar usuários distintos.
      </div>
    </>
  )
}
