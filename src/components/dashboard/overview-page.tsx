import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableCaption,
} from "@/components/ui/table"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ReportFilters } from "./report-filters"
import { type OverviewPageProps } from "@/lib/dashboard-types"
import { useMemo } from "react"
import { isPeriodSelected } from "@/lib/chart-dates"
import { daysBetween } from "@/lib/dashboard-dates"
import { dailyMetrics } from "@/lib/dashboard-data"
import { Button } from "@/components/ui/button"
import { Clock3, Plug, Webhook } from "lucide-react"
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { MetricCard } from "@/components/dashboard/metric-card"
import { preciseCurrency, formatPercent, numberFormat } from "@/lib/formatters"
import { AD_TAX_RATE, PRODUCT_TAX_RATE } from "@/lib/metrics"
import { Card, CardHeader, CardContent } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { PerformanceChart } from "@/components/dashboard/performance-chart"

export function OverviewPage(props: OverviewPageProps) {
  const filtered =
    props.accountFilter !== "all" ||
    props.productFilter !== "Todos os produtos" ||
    props.gatewayFilter !== "Todos os gateways"
  const noMovement =
    props.dataReady &&
    props.totals.spend === 0 &&
    props.totals.revenue === 0 &&
    props.totals.orders === 0 &&
    props.totals.refunds === 0 &&
    props.totals.chargebacks === 0 &&
    props.totals.impressions === 0 &&
    props.totals.clicks === 0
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
          <p>Compare o investimento em anúncios com as vendas aprovadas.</p>
        </div>
      </div>

      <ReportFilters filters={props} />
      {props.error ? (
        <Alert className="inline-error" variant="destructive">
          <AlertDescription>
            {props.error} Tente novamente para consultar os indicadores.
          </AlertDescription>
          <Button onClick={props.onRetry} size="sm" variant="outline">
            Tentar novamente
          </Button>
        </Alert>
      ) : !props.dataReady || props.loading ? (
        <Empty className="data-state" role="status" aria-busy={props.loading}>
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
              {!isPeriodSelected(props.dateRange, 14) && (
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
              detail="Gasto no Meta Ads antes dos impostos."
            />
            <MetricCard
              label="Receita líquida"
              value={preciseCurrency.format(props.totals.revenue)}
              detail="Valor líquido das vendas aprovadas."
            />
            <MetricCard
              label={
                props.totals.profit < 0 ? "Prejuízo estimado" : "Lucro estimado"
              }
              emphasis
              value={preciseCurrency.format(props.totals.profit)}
              detail="Após descontar anúncios e impostos."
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
                    multiple
                    aria-label="Séries do gráfico"
                    className="chart-switch"
                    onValueChange={(selected) => {
                      if (selected.length === 2) props.setChartMode("Comparar")
                      else if (
                        selected[0] === "Receita" ||
                        selected[0] === "Investimento"
                      ) {
                        props.setChartMode(selected[0])
                      }
                    }}
                    value={
                      props.chartMode === "Comparar"
                        ? ["Receita", "Investimento"]
                        : [props.chartMode]
                    }
                  >
                    <ToggleGroupItem
                      value="Receita"
                      aria-disabled={props.chartMode === "Receita"}
                    >
                      <span className="series-key revenue" aria-hidden="true" />
                      Receita
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="Investimento"
                      aria-disabled={props.chartMode === "Investimento"}
                    >
                      <span className="series-key spend" aria-hidden="true" />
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
                  <Collapsible
                    className="chart-values"
                    hidden={!chartData.length}
                  >
                    <CollapsibleTrigger>Dados por dia</CollapsibleTrigger>
                    <CollapsibleContent>
                      <Table
                        containerClassName="chart-data-table table-scroll"
                        containerLabel="Valores diários do gráfico"
                      >
                        <TableCaption className="sr-only">
                          Investimento e receita por dia
                        </TableCaption>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Data</TableHead>
                            <TableHead>Investimento</TableHead>
                            <TableHead>Receita líquida</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {chartData.map((point) => (
                            <TableRow key={point.date ?? point.label}>
                              <TableHead scope="row">{point.label}</TableHead>
                              <TableCell>
                                {preciseCurrency.format(point.spend)}
                              </TableCell>
                              <TableCell>
                                {preciseCurrency.format(point.revenue)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CollapsibleContent>
                  </Collapsible>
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

          <Collapsible className="deductions-panel">
            <CollapsibleTrigger>
              <span>
                Perdas e impostos estimados{" "}
                <small>Ver composição do resultado</small>
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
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

                    <small>
                      {props.totals.chargebacks} pedidos contestados
                    </small>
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
            </CollapsibleContent>
          </Collapsible>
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
          <div className="disclaimer">
            <Clock3 size={14} /> O lucro e o ROI incluem estimativas de 12,5%
            sobre anúncios e 6% sobre a receita líquida. A receita média
            considera vendas aprovadas, sem representar usuários distintos.
          </div>
        </>
      )}
    </>
  )
}
