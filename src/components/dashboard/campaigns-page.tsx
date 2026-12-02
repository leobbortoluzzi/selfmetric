import { useGatewayOptions } from "@/hooks/use-gateway-options"
import { useState } from "react"
import {
  type CampaignsPageProps,
  type Gateway,
  type CampaignPerformanceFilter,
  type Level,
} from "@/lib/dashboard-types"
import { calculateNetPerformance } from "@/lib/metrics"
import { Button } from "@/components/ui/button"
import {
  RefreshCw,
  Megaphone,
  ArrowRight,
  Search,
  Settings2,
  ExternalLink,
} from "lucide-react"
import {
  Alert,
  AlertTitle,
  AlertDescription,
  AlertAction,
} from "@/components/ui/alert"
import { PeriodSelector } from "@/components/dashboard/period-selector"
import { numberFormat, preciseCurrency } from "@/lib/formatters"
import { FilterSelect } from "@/components/dashboard/filter-select"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Popover } from "@/components/dashboard/popover"
import { campaignColumnOptions } from "@/lib/dashboard-config"
import { CampaignTable } from "@/components/dashboard/campaign-table"

export function CampaignsPage(props: CampaignsPageProps) {
  const gatewayOptions = useGatewayOptions(props.demo)

  const [filtersOpen, setFiltersOpen] = useState(
    () => window.matchMedia("(min-width: 761px)").matches
  )
  const filterCount =
    Number(props.accountFilter !== "all") +
    Number(props.productFilter !== "Todos os produtos") +
    Number(props.gatewayFilter !== "Todos os gateways") +
    Number(props.performanceFilter !== "all")
  const periodFactor = props.live ? 1 : props.period / 14
  const spend =
    props.rows.reduce((sum, row) => sum + row.spend, 0) * periodFactor
  const revenue =
    props.rows.reduce((sum, row) => sum + row.revenue, 0) * periodFactor
  const orders =
    props.rows.reduce((sum, row) => sum + row.sales, 0) * periodFactor
  const performance = calculateNetPerformance(spend, revenue)
  const entityCount =
    props.live || props.level === "Campanhas"
      ? props.rows.length
      : props.rows.reduce(
          (sum, row) => sum + Math.max(1, row.adsets?.length ?? 1),
          0
        )

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Campanhas</h1>
          <p>Compare resultados e abra cada item no Meta Ads.</p>
        </div>
      </div>

      {props.demo && (
        <Alert className="demo-notice">
          <span className="notice-spark">
            <Megaphone size={16} />
          </span>
          <div className="demo-notice-copy">
            <AlertTitle>Campanhas de demonstração</AlertTitle>
            <AlertDescription>
              Conecte uma conta Meta para consultar campanhas e anúncios reais.
            </AlertDescription>
          </div>
          <AlertAction className="demo-notice-action">
            <Button
              onClick={() =>
                window.dispatchEvent(new CustomEvent("navigate-integrations"))
              }
              size="sm"
              variant="link"
            >
              Conectar conta <ArrowRight data-icon="inline-end" />
            </Button>
          </AlertAction>
        </Alert>
      )}

      {props.rowsLimited && (
        <p className="report-notice" role="status">
          A tabela e o resumo desta tela mostram os 500 itens com maior
          investimento. Selecione uma conta ou reduza o período para consultar
          um conjunto menor.
        </p>
      )}

      <div className="filter-bar campaign-date-filter">
        <PeriodSelector
          ariaLabel="Período das campanhas"
          onDateRangeApply={props.onDateRangeApply}
          onPeriodChange={props.setPeriod}
          period={props.period}
          value={props.dateRange}
        />
      </div>

      <section
        className="campaign-filter-panel"
        aria-label="Filtros de campanhas"
      >
        <div className="campaign-filter-heading">
          <details
            className="analysis-filters"
            open={filtersOpen}
            onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
          >
            <summary>
              Conta, produto e gateway
              {filterCount ? ` · ${filterCount} filtros ativos` : " · todos"}
            </summary>{" "}
            <div className="campaign-filters">
              <FilterSelect
                ariaLabel="Filtrar campanhas por conta"
                value={props.accountFilter}
                onValueChange={props.setAccountFilter}
                className="campaign-filter-control"
                options={[
                  { value: "all", label: "Todas as contas" },
                  ...props.accountOptions.map((account) => ({
                    value: account.id,
                    label: account.name,
                  })),
                ]}
              />
              <FilterSelect
                ariaLabel="Filtrar campanhas por produto"
                value={props.productFilter}
                onValueChange={props.setProductFilter}
                className="campaign-filter-control"
                options={[
                  { value: "Todos os produtos", label: "Todos os produtos" },
                  ...props.productOptions.map((product) => ({
                    value: product,
                    label: product,
                  })),
                ]}
              />
              <FilterSelect
                ariaLabel="Filtrar campanhas por gateway"
                value={props.gatewayFilter}
                onValueChange={(value) =>
                  props.setGatewayFilter(value as Gateway)
                }
                className="campaign-filter-control"
                options={gatewayOptions}
              />
              <FilterSelect
                ariaLabel="Filtrar campanhas pelo resultado"
                value={props.performanceFilter}
                onValueChange={(value) =>
                  props.setPerformanceFilter(value as CampaignPerformanceFilter)
                }
                className="campaign-filter-control"
                options={[
                  { value: "all", label: "Todos os resultados" },
                  { value: "with-sales", label: "Com vendas" },
                  { value: "without-sales", label: "Sem vendas" },
                ]}
              />
            </div>
          </details>
          <Button variant="ghost" onClick={props.onClearFilters}>
            Limpar filtros
          </Button>
        </div>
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
              props.performanceFilter === "with-sales"
                ? "Com vendas"
                : props.performanceFilter === "without-sales"
                  ? "Sem vendas"
                  : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        <div className="table-search campaign-search">
          <Search size={17} />
          <Input
            aria-label="Buscar campanha, conjunto ou anúncio"
            placeholder="Buscar por nome ou ID"
            value={props.query}
            onChange={(event) => props.setQuery(event.target.value)}
          />
        </div>
      </section>

      {props.dataReady && !props.loading && (
        <section
          className="campaign-summary-grid"
          aria-label="Resumo da seleção"
        >
          <CampaignSummaryCard
            label="Entidades"
            value={numberFormat.format(entityCount)}
            detail={`${props.level.toLocaleLowerCase("pt-BR")} no filtro atual`}
          />
          <CampaignSummaryCard
            label="Investimento"
            value={preciseCurrency.format(spend)}
            detail="Total no período selecionado"
          />
          <CampaignSummaryCard
            label="Receita líquida"
            value={preciseCurrency.format(revenue)}
            detail="Atribuída às entidades listadas"
          />
          <CampaignSummaryCard
            label="ROAS consolidado"
            value={
              performance.roas === null
                ? "—"
                : `${performance.roas.toFixed(2).replace(".", ",")}x`
            }
            detail={`${numberFormat.format(orders)} vendas aprovadas atribuídas`}
          />
        </section>
      )}

      {props.error && (
        <Alert className="inline-error" variant="destructive">
          <AlertDescription>{props.error}</AlertDescription>
          <Button onClick={props.onRetry} size="sm" variant="outline">
            Tentar novamente
          </Button>
        </Alert>
      )}
      {props.loading && (
        <div aria-live="polite" className="loading-note">
          <RefreshCw className="spin" size={15} /> Atualizando dados do período…
        </div>
      )}

      <Card className="panel campaigns-panel">
        <CardHeader className="panel-header campaign-header">
          <div>
            <h2>
              {props.level}{" "}
              <Badge className="table-count" variant="secondary">
                {entityCount}
              </Badge>
            </h2>
          </div>
          <div className="campaign-level-tools">
            <ToggleGroup
              aria-label="Nível de detalhamento"
              className="level-switch"
              onValueChange={(selected) => {
                if (selected[0]) props.setLevel(selected[0] as Level)
              }}
              value={[props.level]}
            >
              {(["Campanhas", "Conjuntos", "Anúncios"] as Level[]).map(
                (tab) => (
                  <ToggleGroupItem key={tab} value={tab}>
                    {tab}
                  </ToggleGroupItem>
                )
              )}
            </ToggleGroup>
            <Popover
              label="Configurar colunas da tabela"
              trigger={<Settings2 size={18} />}
              triggerClassName="icon-button subtle-icon settings-filter"
              panelClassName="column-menu"
            >
              {() => (
                <div className="column-menu-content">
                  <strong>Colunas visíveis</strong>
                  {campaignColumnOptions.map(([key, label]) => (
                    <label key={key}>
                      <input
                        checked={props.columns[key]}
                        onChange={(event) =>
                          props.setColumns({
                            ...props.columns,
                            [key]: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </Popover>
          </div>
        </CardHeader>
        {props.selectedIds.length > 0 && (
          <div className="selection-toolbar">
            <span>{props.selectedIds.length} entidade(s) selecionada(s)</span>
            <button onClick={() => props.setSelectedIds([])} type="button">
              Limpar seleção
            </button>
          </div>
        )}
        <CardContent className="campaigns-panel-content">
          {props.loading ? (
            <div className="loading-state" role="status">
              Carregando campanhas do período…
            </div>
          ) : !props.dataReady ? (
            <p className="data-state">
              As campanhas serão exibidas após uma consulta válida.
            </p>
          ) : (
            <CampaignTable
              onClearFilters={props.onClearFilters}
              rows={props.rows}
              level={props.level}
              period={props.period}
              accounts={props.accountOptions}
              live={props.live}
              page={props.page}
              setPage={props.setPage}
              selectedIds={props.selectedIds}
              setSelectedIds={props.setSelectedIds}
              columns={props.columns}
              onShowSales={props.onShowSales}
              onToast={props.onToast}
            />
          )}
        </CardContent>
      </Card>
      <div className="disclaimer">
        <ExternalLink size={14} /> A pausa e a edição continuam no Meta Ads; o
        menu de cada linha abre a entidade diretamente lá.
      </div>
    </>
  )
}

export function CampaignSummaryCard({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <Card className="campaign-summary-card">
      <CardHeader>
        <CardTitle>{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <strong>{value}</strong>
        <span>{detail}</span>
      </CardContent>
    </Card>
  )
}
