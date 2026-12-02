import { useGatewayOptions } from "@/hooks/use-gateway-options"
import { useState } from "react"
import { type SalesPageProps, type Gateway } from "@/lib/dashboard-types"
import { Button } from "@/components/ui/button"
import {
  RefreshCw,
  Sparkles,
  ArrowRight,
  Search,
  Link2,
  ChevronRight,
  Clock3,
} from "lucide-react"
import {
  Alert,
  AlertTitle,
  AlertDescription,
  AlertAction,
} from "@/components/ui/alert"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card"
import { preciseCurrency } from "@/lib/formatters"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { FilterSelect } from "@/components/dashboard/filter-select"
import { PeriodSelector } from "@/components/dashboard/period-selector"
import { type SaleStatusFilter, type SaleAttributionFilter } from "@/lib/sales"
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table"
import { GatewayBadge, SaleStatus } from "@/components/dashboard/sale-badges"
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
import { Pagination } from "@/components/dashboard/pagination"

export function SalesPage(props: SalesPageProps & { embedded?: boolean }) {
  const gatewayOptions = useGatewayOptions(props.demo)

  const [filtersOpen, setFiltersOpen] = useState(
    () => window.matchMedia("(min-width: 761px)").matches
  )
  const filterCount =
    Number(props.accountFilter !== "all") +
    Number(props.productFilter !== "Todos os produtos") +
    Number(props.gatewayFilter !== "Todos os gateways") +
    Number(props.statusFilter !== "all") +
    Number(props.attributionFilter !== "all")
  const summary = props.summary
  const matchedRate = summary?.total
    ? Math.round((summary.matched / summary.total) * 100)
    : 0
  const firstRow = props.total ? (props.page - 1) * 25 + 1 : 0
  const lastRow = Math.min(props.page * 25, props.total)

  return (
    <>
      {!props.embedded && (
        <div className="page-heading">
          <div>
            <h1>Vendas</h1>
            <p>
              Pedidos dos seus gateways, com origem e status em um só lugar.
            </p>
          </div>
        </div>
      )}
      {props.demo && (
        <Alert className="demo-notice">
          <span className="notice-spark">
            <Sparkles size={15} />
          </span>
          <div className="demo-notice-copy">
            <AlertTitle>Dados de demonstração</AlertTitle>
            <AlertDescription>
              Pedidos reais chegam pelos webhooks dos gateways.
            </AlertDescription>
          </div>
          <AlertAction className="demo-notice-action">
            <Button
              onClick={() =>
                window.dispatchEvent(new CustomEvent("navigate-webhooks"))
              }
              size="sm"
              variant="link"
            >
              Configurar gateways
              <ArrowRight data-icon="inline-end" />
            </Button>
          </AlertAction>
        </Alert>
      )}
      <section className="sales-context" aria-label="Filtros de vendas">
        {" "}
        <PeriodSelector
          ariaLabel="Período"
          dateRangeClassName="sales-date-range"
          onDateRangeApply={props.onDateRangeApply}
          onPeriodChange={props.setPeriod}
          period={props.period}
          value={props.dateRange}
        />
        <details
          className="analysis-filters"
          open={filtersOpen}
          onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
        >
          <summary>
            Conta, produto, gateway e status
            {filterCount ? ` · ${filterCount} filtros ativos` : " · todos"}
          </summary>
          <div className="sales-filter-row">
            <FilterSelect
              className="inline-filter"
              ariaLabel="Filtrar conta de anúncio"
              value={props.accountFilter}
              onValueChange={props.setAccountFilter}
              options={[
                { value: "all", label: "Todas as contas" },
                ...props.accountOptions.map((account) => ({
                  value: account.id,
                  label: account.name,
                })),
              ]}
            />
            <FilterSelect
              className="inline-filter"
              ariaLabel="Filtrar produto"
              value={props.productFilter}
              onValueChange={props.setProductFilter}
              options={[
                { value: "Todos os produtos", label: "Todos os produtos" },
                ...props.productOptions.map((product) => ({
                  value: product,
                  label: product,
                })),
              ]}
            />
            <FilterSelect
              className="inline-filter"
              ariaLabel="Filtrar status da venda"
              value={props.statusFilter}
              onValueChange={(value) =>
                props.setStatusFilter(value as SaleStatusFilter)
              }
              options={[
                { value: "all", label: "Todos os status" },
                { value: "approved", label: "Aprovadas" },
                { value: "refunded", label: "Reembolsadas" },
                { value: "chargeback", label: "Chargebacks" },
                { value: "pending", label: "Aguardando" },
                { value: "refused", label: "Recusada" },
                { value: "canceled", label: "Cancelada" },
              ]}
            />
            <FilterSelect
              className="inline-filter"
              ariaLabel="Filtrar atribuição"
              value={props.attributionFilter}
              onValueChange={(value) =>
                props.setAttributionFilter(value as SaleAttributionFilter)
              }
              options={[
                { value: "all", label: "Toda atribuição" },
                { value: "matched", label: "Atribuídas" },
                { value: "unmatched", label: "Sem atribuição" },
              ]}
            />
            <FilterSelect
              ariaLabel="Filtrar gateway"
              value={props.gatewayFilter}
              onValueChange={(value) =>
                props.setGatewayFilter(value as Gateway)
              }
              className="inline-filter"
              options={gatewayOptions}
            />{" "}
            <div className="sales-live-note">
              <span /> Atualizado sob demanda
            </div>
          </div>
        </details>
        <div className="table-tools sales-tools">
          <div className="table-search">
            <Search size={15} />
            <Input
              aria-label="Buscar venda"
              placeholder="Buscar por produto, campanha ou ID..."
              value={props.query}
              onChange={(event) => props.setQuery(event.target.value)}
            />
          </div>
        </div>
        <Button variant="ghost" onClick={props.onClearFilters}>
          Limpar filtros
        </Button>
        {filterCount > 0 && (
          <p className="active-filter-context">
            {[
              props.accountFilter !== "all"
                ? (props.accountOptions.find(
                    (account) => account.id === props.accountFilter
                  )?.name ?? props.accountFilter)
                : null,
              props.productFilter !== "Todos os produtos"
                ? props.productFilter
                : null,
              props.gatewayFilter !== "Todos os gateways"
                ? props.gatewayFilter
                : null,
              props.statusFilter !== "all"
                ? {
                    approved: "Aprovadas",
                    pending: "Aguardando",
                    refused: "Recusadas",
                    canceled: "Canceladas",
                    refunded: "Reembolsadas",
                    chargeback: "Chargebacks",
                  }[props.statusFilter]
                : null,
              props.attributionFilter === "matched"
                ? "Atribuídas"
                : props.attributionFilter === "unmatched"
                  ? "Sem atribuição"
                  : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </section>
      {summary && !props.loading && !props.error && (
        <div
          className="sales-summary-grid"
          aria-label="Resumo dos filtros atuais"
        >
          <Card className="sales-summary-card">
            <CardHeader className="sales-summary-header">
              <CardTitle>Pedidos no período</CardTitle>
            </CardHeader>
            <CardContent>
              <strong className="sales-summary-value">
                {summary?.total ?? 0}
              </strong>
              <CardDescription>
                {summary.approved}{" "}
                {summary.approved === 1 ? "aprovado" : "aprovados"}
              </CardDescription>
            </CardContent>
          </Card>
          <Card className="sales-summary-card">
            <CardHeader className="sales-summary-header">
              <CardTitle>Receita aprovada</CardTitle>
            </CardHeader>
            <CardContent>
              <strong className="sales-summary-value">
                {preciseCurrency.format(summary?.approvedRevenue ?? 0)}
              </strong>
              <CardDescription>
                {summary?.approvedAmountCount !== summary?.approved
                  ? "Valores convertidos para BRL"
                  : "Reembolsos e chargebacks excluídos"}
              </CardDescription>
            </CardContent>
          </Card>
          <Card className="sales-summary-card">
            <CardHeader className="sales-summary-header">
              <CardTitle>Com atribuição</CardTitle>
            </CardHeader>
            <CardContent>
              <strong className="sales-summary-value">
                {summary?.matched ?? 0} <em>/ {summary?.total ?? 0}</em>
              </strong>
              <CardDescription>
                {matchedRate}% vinculados a anúncios
              </CardDescription>
            </CardContent>
          </Card>
          <Card className="sales-summary-card">
            <CardHeader className="sales-summary-header">
              <CardTitle>Ticket médio</CardTitle>
            </CardHeader>
            <CardContent>
              <strong className="sales-summary-value">
                {summary?.averageTicket === null || !summary
                  ? "—"
                  : preciseCurrency.format(summary.averageTicket)}
              </strong>
              <CardDescription>Pedidos aprovados convertidos</CardDescription>
            </CardContent>
          </Card>
        </div>
      )}
      <Card className="panel sales-panel">
        <CardHeader className="panel-header sales-table-heading">
          <div>
            <h2>
              Pedidos recebidos{" "}
              <Badge className="table-count" variant="secondary">
                {props.total}
              </Badge>
            </h2>
          </div>
        </CardHeader>
        <CardContent className="sales-panel-content">
          {props.error ? (
            <Alert className="inline-error sales-error" variant="destructive">
              <AlertDescription>{props.error}</AlertDescription>
              <Button onClick={props.onRetry} size="sm" variant="outline">
                Tentar novamente
              </Button>
            </Alert>
          ) : props.loading ? (
            <div aria-live="polite" className="loading-state">
              <RefreshCw className="spin" size={17} /> Carregando transações…
            </div>
          ) : props.rows.length ? (
            <>
              <p className="table-scroll-hint">
                Deslize para ver mais colunas ou abra os detalhes do pedido.
              </p>
              <Table
                className="data-table sales-table"
                containerClassName="table-scroll"
                containerLabel="Pedidos recebidos; use as setas para rolar"
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto / pedido</TableHead>
                    <TableHead className="numeric-cell">
                      Valor líquido
                    </TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="sales-metadata">Data</TableHead>
                    <TableHead className="sales-metadata">Gateway</TableHead>
                    <TableHead className="sales-metadata">Atribuição</TableHead>
                    <TableHead className="sale-actions" aria-label="Detalhes" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {props.rows.map((sale) => (
                    <TableRow key={`${sale.sourceId ?? ""}:${sale.id}`}>
                      <TableCell>
                        <div className="product-cell">
                          <strong>{sale.product}</strong>
                          <small className="transaction-id">{sale.id}</small>
                          <small className="sale-mobile-meta">
                            {sale.gateway} · {sale.date}
                          </small>
                        </div>
                      </TableCell>
                      <TableCell className="numeric-cell">
                        {sale.amountLabel ??
                          preciseCurrency.format(sale.amount)}
                      </TableCell>
                      <TableCell>
                        <SaleStatus status={sale.status} />
                      </TableCell>
                      <TableCell className="date-cell sales-metadata">
                        {sale.date}
                      </TableCell>
                      <TableCell className="sales-metadata">
                        <GatewayBadge gateway={sale.gateway} />
                      </TableCell>
                      <TableCell className="sales-metadata">
                        <Badge
                          className={
                            "attribution-pill " +
                            (sale.matched ? "matched" : "unmatched")
                          }
                          variant={sale.matched ? "secondary" : "outline"}
                        >
                          {sale.matched ? (
                            <>
                              <Link2 data-icon="inline-start" />
                              {sale.campaign}
                            </>
                          ) : (
                            "Sem atribuição"
                          )}
                        </Badge>
                      </TableCell>
                      <TableCell className="sale-actions">
                        <Button
                          aria-label={"Abrir detalhes da transação " + sale.id}
                          className="row-menu"
                          onClick={() => props.onSelectSale(sale)}
                          size="icon"
                          variant="ghost"
                        >
                          <ChevronRight />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          ) : (
            <Empty className="empty-state">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Search />
                </EmptyMedia>
                <EmptyTitle>Nenhuma venda encontrada</EmptyTitle>
                <EmptyDescription>
                  Experimente ajustar período, filtros ou busca.
                </EmptyDescription>
              </EmptyHeader>
              <Button onClick={props.onClearFilters} variant="outline">
                Limpar filtros
              </Button>
              <Button onClick={() => props.setPeriod(14)} variant="ghost">
                Ver últimos 14 dias
              </Button>
            </Empty>
          )}
          <div className="table-footer">
            <span>
              Exibindo{" "}
              <strong>
                {firstRow}–{lastRow}
              </strong>{" "}
              de <strong>{props.total}</strong>{" "}
              {props.demo ? "transações demonstrativas" : "transações"}
            </span>
            <Pagination
              label="vendas"
              onChange={props.setPage}
              page={props.page}
              pageSize={25}
              totalItems={props.total}
            />
          </div>
        </CardContent>
      </Card>
      <div className="disclaimer">
        <Clock3 size={13} /> Receita aprovada em BRL considera apenas conversões
        disponíveis. Reembolsos e chargebacks aparecem na lista e não entram no
        total aprovado.
        {props.demo ? " Os valores do exemplo são fictícios." : ""}
      </div>
    </>
  )
}
