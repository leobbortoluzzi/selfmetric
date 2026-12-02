import { useGatewayOptions } from "@/hooks/use-gateway-options"
import { apiRequest } from "@/lib/api-client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import { PeriodSelector } from "@/components/dashboard/period-selector"
import { FilterSelect } from "@/components/dashboard/filter-select"
import type { Period } from "@/lib/dashboard-types"
import { RefreshCw } from "lucide-react"
import type { DateRange } from "@/lib/dashboard-dates"

import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"

type Row = {
  value: string
  object_id: string | null
  orders: number
  approved: number
  revenue: number
  spend: number | null
  profit: number | null
  roas: number | null
  cpa: number | null
  averageTicket: number | null
}
type Payment = {
  method: string
  orders: number
  approved: number
  refused: number
  gross: number
  net: number
  gross_missing: number
  net_missing: number
}
type Report = {
  rows: Row[]
  payments: Payment[]
  byHour: { hour: string; revenue: number }[]
  events: { type: string; count: number }[]
  truncated: boolean
}
const decimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const percent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
})
function money(value: number | null) {
  return value === null ? "—" : brl.format(value)
}
export function AttributionPage({
  embedded,
  revision = 0,
  dateRange,
  period,
  onPeriodChange,
  onDateRangeApply,
  accountId,
  product,
  provider,
  demo,
  accounts,
  products,
  onAccountChange,
  onProductChange,
  onProviderChange,
}: {
  revision?: number
  embedded?: boolean
  dateRange: DateRange
  period: Period
  onPeriodChange: (period: Period) => void
  onDateRangeApply: (range: DateRange) => void
  accountId: string
  product: string
  provider: string
  demo: boolean
  accounts: { id: string; name: string }[]
  products: string[]
  onAccountChange: (value: string) => void
  onProductChange: (value: string) => void
  onProviderChange: (value: string) => void
}) {
  const gatewayOptions = useGatewayOptions(demo)

  const [group, setGroup] = useState("campaign")
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    function load() {
      setLoading(true)
      setError("")
      const params = new URLSearchParams({
        from: dateRange.from,
        to: dateRange.to,
        group,
      })
      if (accountId !== "all") params.set("accountId", accountId)
      if (product !== "Todos os produtos") params.set("product", product)
      if (provider !== "Todos os gateways")
        params.set(
          "provider",
          provider === "Genérico" ? "generic" : provider.toLowerCase()
        )
      return apiRequest<Report>(
        `/api/analytics/report?${params}`,
        { signal: controller.signal },
        "Falha ao carregar relatório."
      )
        .then((data) => {
          if (!controller.signal.aborted) setReport(data)
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setError(String(e.message))
            setReport(null)
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }
    void load()
    return () => controller.abort()
  }, [dateRange, accountId, product, provider, group, demo, refresh, revision])
  const totalGross = report?.payments.reduce((sum, p) => sum + p.gross, 0) ?? 0
  const totalNet = report?.payments.reduce((sum, p) => sum + p.net, 0) ?? 0
  const grossMissing =
    report?.payments.reduce((sum, p) => sum + p.gross_missing, 0) ?? 0
  const netMissing =
    report?.payments.reduce((sum, p) => sum + p.net_missing, 0) ?? 0
  return (
    <div className="tracking-page attribution-page">
      {!embedded && (
        <div className="page-heading">
          <div>
            <h1>Atribuição</h1>
            <p>
              Compare a origem das vendas e a aprovação por forma de pagamento.
            </p>
          </div>
          <div className="heading-actions">
            <Button
              className="dashboard-action"
              size="lg"
              onClick={() => setRefresh((v) => v + 1)}
              disabled={loading || demo}
            >
              <RefreshCw
                className={loading ? "spin" : ""}
                data-icon="inline-start"
              />
              {loading ? "Atualizando…" : "Atualizar relatório"}
            </Button>
          </div>
        </div>
      )}
      {embedded && (
        <p className="tracking-hint">
          Compare a origem das vendas e a aprovação por forma de pagamento.
        </p>
      )}
      <div
        className="filter-bar attribution-filters"
        role="group"
        aria-label="Filtros de atribuição"
      >
        <PeriodSelector
          ariaLabel="Período"
          value={dateRange}
          period={period}
          onPeriodChange={onPeriodChange}
          onDateRangeApply={onDateRangeApply}
        />
        <div className="filter-divider" />
        <div className="select-filter">
          <span>Conta</span>
          <FilterSelect
            ariaLabel="Filtrar por conta"
            value={accountId}
            onValueChange={onAccountChange}
            className="select-filter-control"
            options={[
              { value: "all", label: "Todas as contas" },
              ...accounts.map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        </div>
        <div className="select-filter product-filter">
          <span>Produto</span>
          <FilterSelect
            ariaLabel="Filtrar por produto"
            value={product}
            onValueChange={onProductChange}
            className="select-filter-control"
            options={["Todos os produtos", ...products].map((value) => ({
              value,
              label: value,
            }))}
          />
        </div>
        <div className="select-filter gateway-filter">
          <span>Gateway</span>
          <FilterSelect
            ariaLabel="Filtrar por gateway"
            value={provider}
            onValueChange={onProviderChange}
            className="select-filter-control"
            options={gatewayOptions}
          />
        </div>
        <Button
          variant="ghost"
          onClick={() => {
            onAccountChange("all")
            onProductChange("Todos os produtos")
            onProviderChange("Todos os gateways")
          }}
        >
          Limpar filtros
        </Button>
      </div>
      <p className="filter-scope">
        Filtros aplicados às vendas e à receita. Datas e horários de Brasília.
      </p>
      {demo && (
        <Alert>
          <AlertDescription>
            Entre no workspace para consultar os relatórios de atribuição.
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert className="inline-error" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => setRefresh((v) => v + 1)}
          >
            Tentar novamente
          </Button>
        </Alert>
      )}
      {loading && (
        <p role="status">
          {report ? "Atualizando relatório…" : "Carregando relatório…"}
        </p>
      )}
      {netMissing > 0 && (
        <Alert>
          <AlertDescription>
            {netMissing} compras aguardam conversão de moeda. A receita e os
            indicadores permanecem parciais até a atualização do câmbio.
          </AlertDescription>
        </Alert>
      )}
      {report &&
        !loading &&
        !report.rows.length &&
        !report.payments.length &&
        !report.byHour.length && (
          <Empty className="data-state">
            <EmptyHeader>
              <EmptyTitle>Nenhuma venda neste recorte</EmptyTitle>
              <EmptyDescription>
                Verifique período e filtros. Se ainda não recebe pedidos,
                conecte seus gateways.
              </EmptyDescription>
            </EmptyHeader>
            <Button
              variant="outline"
              onClick={() => {
                onAccountChange("all")
                onProductChange("Todos os produtos")
                onProviderChange("Todos os gateways")
              }}
            >
              Limpar filtros
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("navigate-webhooks"))
              }
            >
              Conectar gateways
            </Button>
          </Empty>
        )}
      {report &&
        Boolean(
          report.rows.length || report.payments.length || report.byHour.length
        ) && (
          <div className="attribution-results" aria-busy={loading}>
            <div className="sales-summary-grid">
              {[
                [
                  "Pedidos no período",
                  String(report.payments.reduce((sum, p) => sum + p.orders, 0)),
                  "Todas as formas de pagamento",
                ],
                [
                  "Pedidos aprovados",
                  String(
                    report.payments.reduce((sum, p) => sum + p.approved, 0)
                  ),
                  "Compras com pagamento aprovado",
                ],
                [
                  "Receita líquida",
                  money(totalNet),
                  netMissing
                    ? "Parcial: há compras aguardando câmbio"
                    : "Comissão das compras aprovadas",
                ],
                [
                  "Receita bruta conhecida",
                  money(totalGross),
                  grossMissing
                    ? `${grossMissing} compras sem valor bruto`
                    : "Valor bruto disponível nos gateways",
                ],
              ].map(([label, value, description]) => (
                <Card className="sales-summary-card" key={label}>
                  <CardHeader className="sales-summary-header">
                    <CardTitle>{label}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <strong className="sales-summary-value">{value}</strong>
                    <CardDescription>{description}</CardDescription>
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card className="panel attribution-panel">
              <CardHeader className="panel-header">
                <div>
                  <span className="panel-kicker">ORIGEM DAS VENDAS</span>
                  <CardTitle>
                    Desempenho por UTM · {report.rows.length} grupos
                  </CardTitle>
                  {report.truncated && (
                    <p className="report-context">
                      Limite de 500 grupos atingido. Reduza o período para
                      detalhar.
                    </p>
                  )}
                </div>
                <div className="select-filter attribution-group">
                  <span>Agrupar por</span>
                  <FilterSelect
                    ariaLabel="Agrupar atribuição por"
                    value={group}
                    onValueChange={setGroup}
                    className="select-filter-control"
                    options={[
                      ["campaign", "Campanha"],
                      ["adset", "Conjunto"],
                      ["content", "Conteúdo / anúncio"],
                      ["source", "Origem"],
                      ["term", "Termo / posicionamento"],
                      ["src", "Parâmetro src"],
                    ].map(([value, label]) => ({ value, label }))}
                  />
                </div>
              </CardHeader>
              <CardContent className="report-table-content">
                <p className="report-context">
                  Gasto, lucro e ROAS exigem uma UTM vinculada a um único ID da
                  Meta. Filtros de produto ou gateway mostram receita, sem
                  distribuir gastos.
                </p>
                <Table className="data-table" containerClassName="table-scroll">
                  <TableHeader>
                    <TableRow>
                      {[
                        "UTM",
                        "Pedidos",
                        "Aprovados",
                        "Receita líquida",
                        "Gasto",
                        "Lucro estimado",
                        "ROAS",
                        "CPA",
                        "Ticket médio",
                      ].map((h) => (
                        <TableHead key={h}>{h}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.rows.map((r, i) => (
                      <TableRow key={`${r.value}-${i}`}>
                        <TableCell>{r.value}</TableCell>
                        <TableCell>{r.orders}</TableCell>
                        <TableCell>{r.approved}</TableCell>
                        <TableCell>{money(r.revenue)}</TableCell>
                        <TableCell>{money(r.spend)}</TableCell>
                        <TableCell>{money(r.profit)}</TableCell>
                        <TableCell>
                          {r.roas === null ? "—" : decimal.format(r.roas)}
                        </TableCell>
                        <TableCell>{money(r.cpa)}</TableCell>
                        <TableCell>{money(r.averageTicket)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {!report.rows.length && (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>Nenhuma venda neste período</EmptyTitle>
                      <EmptyDescription>
                        Ajuste o período ou os filtros para consultar outras
                        vendas.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
                {report.truncated && (
                  <p className="report-context">
                    Exibindo os primeiros 500 grupos. Reduza o período para
                    detalhar.
                  </p>
                )}
              </CardContent>
            </Card>
            <Card className="panel attribution-panel">
              <CardHeader className="panel-header">
                <CardTitle>Receita e formas de pagamento</CardTitle>
              </CardHeader>
              <CardContent className="report-table-content">
                <Table className="data-table" containerClassName="table-scroll">
                  <TableHeader>
                    <TableRow>
                      {[
                        "Pagamento",
                        "Pedidos",
                        "Aprovados",
                        "Recusados",
                        "Aprovação",
                        "Receita bruta",
                        "Receita líquida",
                      ].map((h) => (
                        <TableHead key={h}>{h}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.payments.map((p) => (
                      <TableRow key={p.method}>
                        <TableCell>
                          {{
                            credit_card: "Cartão de crédito",
                            pix: "Pix",
                            boleto: "Boleto",
                            paypal: "PayPal",
                            unknown: "Não informado",
                          }[p.method] ?? p.method}
                        </TableCell>
                        <TableCell>{p.orders}</TableCell>
                        <TableCell>{p.approved}</TableCell>
                        <TableCell>{p.refused}</TableCell>
                        <TableCell>
                          {p.orders
                            ? percent.format(p.approved / p.orders)
                            : "—"}
                        </TableCell>
                        <TableCell>{money(p.gross)}</TableCell>
                        <TableCell>{money(p.net)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {!report.payments.length && (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>Nenhum pagamento neste período</EmptyTitle>
                      <EmptyDescription>
                        Ajuste o período ou os filtros para consultar outras
                        vendas.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </CardContent>
            </Card>
            <div className="report-secondary-grid">
              <Card className="panel attribution-panel">
                <CardHeader className="panel-header">
                  <CardTitle>Receita por hora · Brasília</CardTitle>
                </CardHeader>
                <CardContent className="report-table-content">
                  <Table
                    className="data-table"
                    containerClassName="table-scroll"
                  >
                    <TableHeader>
                      <TableRow>
                        <TableHead>Hora</TableHead>
                        <TableHead>Receita líquida</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.byHour.map((h) => (
                        <TableRow key={h.hour}>
                          <TableCell>{h.hour}h</TableCell>
                          <TableCell>{money(h.revenue)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {!report.byHour.length && (
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>Nenhuma receita por hora</EmptyTitle>
                        <EmptyDescription>
                          A receita aparece após o recebimento de compras
                          aprovadas.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
    </div>
  )
}
