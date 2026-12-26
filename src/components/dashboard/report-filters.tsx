import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Search, SlidersHorizontal, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useGatewayOptions } from "@/hooks/use-gateway-options"
import type { FiltersProps } from "@/lib/dashboard-types"
import { FilterSelect, type FilterSelectOption } from "./filter-select"
import { PeriodSelector } from "./period-selector"

type ReportFilter = {
  label: string
  value: string
  options: FilterSelectOption[]
  select: (value: string) => void
}

type ReportFiltersProps = {
  filters: FiltersProps
  extra?: ReportFilter[]
  search?: {
    label: string
    placeholder: string
    query: string
    setQuery: (query: string) => void
  }
}

export function ReportFilters({
  filters,
  extra = [],
  search,
}: ReportFiltersProps) {
  const gateways = useGatewayOptions(filters.demo)
  const fields: ReportFilter[] = [
    {
      label: "Conta",
      value: filters.accountFilter,
      select: filters.setAccountFilter,
      options: [
        { value: "all", label: "Todas as contas" },
        ...filters.accountOptions.map(({ id, name }) => ({
          value: id,
          label: name,
        })),
      ],
    },
    {
      label: "Produto",
      value: filters.productFilter,
      select: filters.setProductFilter,
      options: ["Todos os produtos", ...filters.productOptions].map(
        (value) => ({ value, label: value })
      ),
    },
    {
      label: "Gateway",
      value: filters.gatewayFilter,
      select: filters.setGatewayFilter,
      options: gateways,
    },
    ...extra,
  ]
  const active = fields.filter(
    (field) => field.value !== field.options[0].value
  )
  return (
    <section aria-label="Filtros do relatório" className="report-controls">
      <div className="report-toolbar">
        <PeriodSelector
          ariaLabel="Período"
          onDateRangeApply={filters.onDateRangeApply}
          onPeriodChange={filters.setPeriod}
          period={filters.period}
          value={filters.dateRange}
        />
        {search && (
          <div className="table-search">
            <Search size={17} aria-hidden="true" />
            <Input
              type="search"
              aria-label={search.label}
              placeholder={search.placeholder}
              value={search.query}
              onChange={(event) => search.setQuery(event.target.value)}
            />
          </div>
        )}
        <Collapsible className="report-source-filters">
          <CollapsibleTrigger>
            <SlidersHorizontal size={15} aria-hidden="true" />
            Filtros
            {active.length > 0 && <span>{active.length}</span>}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="report-source-grid">
              {fields.map((field) => (
                <div className="select-filter" key={field.label}>
                  <span>{field.label}</span>
                  <FilterSelect
                    ariaLabel={`Filtrar por ${field.label.toLocaleLowerCase("pt-BR")}`}
                    value={field.value}
                    onValueChange={field.select}
                    className="select-filter-control"
                    options={field.options}
                  />
                </div>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
      {(active.length > 0 || search?.query) && (
        <div className="applied-filters">
          {active.map(({ label, value, options, select }) => {
            const text =
              options.find((item) => item.value === value)?.label ?? value
            return (
              <Button
                variant="secondary"
                size="plain"
                className="applied-filter"
                key={label}
                type="button"
                aria-label={`Remover filtro de ${label}, ${text}`}
                onClick={() => select(options[0].value)}
              >
                <span>{text}</span> <X size={14} aria-hidden="true" />
              </Button>
            )
          })}
          <Button variant="ghost" onClick={filters.onClearFilters}>
            Limpar filtros
          </Button>
        </div>
      )}
    </section>
  )
}
