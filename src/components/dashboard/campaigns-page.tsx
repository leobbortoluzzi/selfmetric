import { Label } from "@/components/ui/label"
import { ReportFilters } from "./report-filters"
import {
  type CampaignsPageProps,
  type CampaignPerformanceFilter,
  type Level,
} from "@/lib/dashboard-types"
import { calculateNetPerformance } from "@/lib/metrics"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { RefreshCw, Settings2, ExternalLink } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { numberFormat, preciseCurrency } from "@/lib/formatters"
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  PopoverTitle,
} from "@/components/ui/popover"
import { campaignColumnOptions } from "@/lib/dashboard-config"
import { CampaignTable } from "@/components/dashboard/campaign-table"

export function CampaignsPage(props: CampaignsPageProps) {
  const spend = props.rows.reduce((sum, row) => sum + row.spend, 0)
  const revenue = props.rows.reduce((sum, row) => sum + row.revenue, 0)
  const orders = props.rows.reduce((sum, row) => sum + row.sales, 0)
  const performance = calculateNetPerformance(spend, revenue)
  const entityCount = props.rows.length

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Campanhas</h1>
          <p>Compare o retorno de campanhas, conjuntos e anúncios.</p>
        </div>
      </div>

      {props.rowsLimited && (
        <p className="report-notice" role="status">
          A tabela e o resumo desta tela mostram os 500 itens com maior
          investimento. Selecione uma conta ou reduza o período para consultar
          um conjunto menor.
        </p>
      )}

      <ReportFilters
        filters={props}
        search={{
          label: "Buscar campanha, conjunto ou anúncio",
          placeholder: "Buscar por nome ou ID",
          query: props.query,
          setQuery: props.setQuery,
        }}
        extra={[
          {
            label: "Resultado",
            value: props.performanceFilter,
            select: (value) =>
              props.setPerformanceFilter(value as CampaignPerformanceFilter),
            options: [
              { value: "all", label: "Todos os resultados" },
              { value: "with-sales", label: "Com vendas" },
              { value: "without-sales", label: "Sem vendas" },
            ],
          },
        ]}
      />

      {props.dataReady && !props.loading && (
        <section
          className="campaign-summary-grid"
          aria-label="Resumo da seleção"
        >
          <CampaignSummaryCard
            label={props.level}
            value={numberFormat.format(entityCount)}
            detail="No filtro atual"
          />
          <CampaignSummaryCard
            label="Investimento"
            value={preciseCurrency.format(spend)}
            detail="Total no período selecionado"
          />
          <CampaignSummaryCard
            label="Receita líquida"
            value={preciseCurrency.format(revenue)}
            detail="Atribuída aos itens listados"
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
            <Popover>
              <PopoverTrigger
                aria-label="Configurar colunas da tabela"
                className="icon-button subtle-icon settings-filter"
              >
                <Settings2 size={18} />
              </PopoverTrigger>
              <PopoverContent align="end" className="column-menu">
                <PopoverTitle>Colunas visíveis</PopoverTitle>
                {campaignColumnOptions.map(([key, label]) => (
                  <Label key={key}>
                    <Checkbox
                      checked={props.columns[key]}
                      onCheckedChange={(checked) =>
                        props.setColumns({
                          ...props.columns,
                          [key]: checked,
                        })
                      }
                    />
                    {label}
                  </Label>
                ))}
              </PopoverContent>
            </Popover>
          </div>
        </CardHeader>
        {props.selectedIds.length > 0 && (
          <div className="selection-toolbar">
            <span>
              {props.selectedIds.length}{" "}
              {props.selectedIds.length === 1
                ? "item selecionado"
                : "itens selecionados"}
            </span>
            <Button
              variant="ghost"
              onClick={() => props.setSelectedIds([])}
              type="button"
            >
              Limpar seleção
            </Button>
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
      {props.live && (
        <div className="disclaimer">
          <ExternalLink size={14} /> Para pausar ou editar, use o menu da linha
          e abra o item no Meta Ads.
        </div>
      )}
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
