import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { useReportQuery } from "@/hooks/use-report-query"
import { Pagination } from "@/components/dashboard/pagination"
import { useState } from "react"
import type { DateRange } from "@/lib/dashboard-dates"
import type { Notify } from "@/hooks/use-feedback"
import type { Sale } from "@/lib/dashboard-data"
import type { ApiSale } from "@/lib/api-types"
import { mapApiSale } from "@/lib/sale-mapper"
import { apiRequest } from "@/lib/api-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import { PeriodSelector } from "./period-selector"
import { FilterSelect } from "./filter-select"
import { ArrowLeft } from "lucide-react"
type Visitor = {
  visitor_id: string
  first_at: string
  last_at: string
  first_url: string
  last_url: string
  first_params_json: string
  first_referrer: string | null
  first_user_agent: string | null
  country: string | null
  sessions: number
  page_views: number
  purchases: number
  reversed: number
  pixels: string | null
}
type Visit = {
  event_id: string
  incoming_json: string
  referrer: string | null
  user_agent: string | null
  pixel_id: string | null
}
type Event = {
  event_id: string
  type: string
  occurred_at: string
  url: string
  pixel_name: string | null
  utms_json: string
}
type Order = {
  id: number
  external_id: string
  product_name: string
  status: string
  occurred_at: string
  last_event_at: string
  amount_brl: number | null
  attributed_visit_id: string | null
  visit_snapshot_json: string | null
}
type Journey = {
  profile: Visitor
  events: Event[]
  sales: Order[]
  orderEvents?: Order[]
  visits: Visit[]
  retentionDays: number
  limit: number
}
const date = (v: string) =>
  new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
const names: Record<string, string> = {
  page_view: "Visitou a página",
  view_content: "Viu o conteúdo",
  initiate_checkout: "Iniciou checkout",
  lead: "Enviou lead",
  add_to_cart: "Adicionou ao carrinho",
  approved: "Compra aprovada",
  refunded: "Reembolsado",
  chargeback: "Chargeback",
  pending: "Aguardando pagamento",
  refused: "Recusado",
  canceled: "Cancelado",
}
function device(ua: string | null) {
  if (!ua) return "—"
  const platform = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac/.test(ua)
          ? "macOS"
          : "Outro sistema"
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Outro navegador"
  return browser + " · " + platform
}
function Parameters({ json }: { json: string }) {
  const values = Object.entries(JSON.parse(json) as Record<string, string>)
  return values.length ? (
    <dl className="journey-parameters">
      {values.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <p className="muted">Sem parâmetros de campanha neste acesso.</p>
  )
}
const visitsPageSize = 30

function readVisits(result: { rows: Visitor[]; total: number }) {
  return result
}
function readJourney(result: Journey) {
  return result
}
function readPixels(result: { pixels: Array<{ id: string; name: string }> }) {
  return result.pixels
}

export function VisitsPage({
  demo,
  dateRange,
  period,
  onPeriodChange,
  onDateRangeApply,
  onToast,
  onSelectSale,
}: {
  demo: boolean
  dateRange: DateRange
  period: number
  onPeriodChange: (p: number) => void
  onDateRangeApply: (r: DateRange) => void
  onToast: Notify
  onSelectSale: (s: Sale) => void
}) {
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState("")
  const [pixel, setPixel] = useState("all")
  const [converted, setConverted] = useState("all")
  const [source, setSource] = useState("")
  const [refresh, setRefresh] = useState(0)
  const [selected, setSelected] = useState("")
  const params = new URLSearchParams({
    from: dateRange.from,
    to: dateRange.to,
    page: String(page),
    query,
    converted,
    source,
  })
  if (pixel !== "all") params.set("pixelId", pixel)
  const visitQuery = useReportQuery(
    !demo && !selected ? `/api/visits?${params}` : null,
    refresh,
    "Não foi possível consultar as visitas.",
    readVisits,
    query || source ? 200 : 0
  )
  const journeyQuery = useReportQuery(
    selected ? `/api/visits/${encodeURIComponent(selected)}` : null,
    refresh,
    "Não foi possível consultar a jornada.",
    readJourney
  )
  const pixelQuery = useReportQuery(
    demo ? null : "/api/pixels",
    refresh,
    "O filtro de pixels está indisponível.",
    readPixels
  )
  const activeQuery = selected ? journeyQuery : visitQuery
  const error = activeQuery.status === "error" ? activeQuery.error : ""
  const journey = journeyQuery.status === "ready" ? journeyQuery.data : null
  const rows = visitQuery.status === "ready" ? visitQuery.data.rows : []
  const total = visitQuery.status === "ready" ? visitQuery.data.total : 0
  const pixels = pixelQuery.status === "ready" ? pixelQuery.data : []
  const lastPage =
    visitQuery.status === "ready"
      ? Math.max(1, Math.ceil(total / visitsPageSize))
      : page
  if (page > lastPage) setPage(lastPage)

  function clearFilters() {
    setQuery("")
    setSource("")
    setPixel("all")
    setConverted("all")
    setPage(1)
  }

  async function openSale(id: number) {
    try {
      const r = await apiRequest<{ sale: ApiSale }>(`/api/sales/${id}`)
      onSelectSale(mapApiSale(r.sale))
    } catch (e) {
      onToast(
        e instanceof Error ? e.message : "Não foi possível abrir a venda.",
        "error"
      )
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Visitas</h1>
          <p>Da primeira visita à compra, com a origem de cada acesso.</p>
        </div>
        {selected && (
          <Button variant="outline" onClick={() => setSelected("")}>
            <ArrowLeft data-icon="inline-start" />
            Voltar à lista
          </Button>
        )}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
          <Button variant="outline" onClick={() => setRefresh((v) => v + 1)}>
            Tentar novamente
          </Button>
        </Alert>
      )}
      {selected ? (
        journey ? (
          <>
            <section className="journey-summary">
              <h2>Visitante {journey.profile.visitor_id.slice(0, 8)}</h2>
              <dl className="journey-parameters">
                <div>
                  <dt>Primeira visita</dt>
                  <dd>{date(journey.profile.first_at)}</dd>
                </div>
                <div>
                  <dt>Última visita</dt>
                  <dd>{date(journey.profile.last_at)}</dd>
                </div>
                <div>
                  <dt>Página de entrada</dt>
                  <dd>{journey.profile.first_url}</dd>
                </div>
                <div>
                  <dt>Referência inicial</dt>
                  <dd>{journey.profile.first_referrer ?? "Acesso direto"}</dd>
                </div>
                <div>
                  <dt>Navegador / dispositivo</dt>
                  <dd>{device(journey.profile.first_user_agent)}</dd>
                </div>
                <div>
                  <dt>País</dt>
                  <dd>{journey.profile.country ?? "—"}</dd>
                </div>
                <div>
                  <dt>Sessões / páginas</dt>
                  <dd>
                    {journey.profile.sessions} / {journey.profile.page_views}
                  </dd>
                </div>
              </dl>
              <h3>Parâmetros da primeira visita</h3>
              <Parameters json={journey.profile.first_params_json} />
            </section>
            <section className="journey-summary">
              <h2>Pedidos vinculados</h2>
              {journey.sales.length ? (
                journey.sales.map((s) => (
                  <div className="journey-order" key={s.id}>
                    <div>
                      <strong>{s.product_name}</strong>
                      <p>
                        {s.external_id} · {names[s.status] ?? s.status} ·{" "}
                        {date(s.occurred_at)}
                      </p>
                      <p>
                        {s.attributed_visit_id
                          ? "Visita identificada"
                          : "Identificador recebido; visita ainda não localizada"}
                        {s.visit_snapshot_json
                          ? ` · ${JSON.parse(s.visit_snapshot_json).url}`
                          : ""}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => void openSale(s.id)}
                    >
                      Abrir pedido
                    </Button>
                  </div>
                ))
              ) : (
                <p>Nenhum pedido associado a este visitante.</p>
              )}
            </section>
            <section className="journey-summary">
              <h2>Linha do tempo</h2>
              <p className="muted">
                Detalhes de acessos dos últimos {journey.retentionDays} dias,
                até {journey.limit} eventos. Resumos e vínculos com compras
                permanecem após esse prazo.
              </p>
              <ol className="journey-timeline">
                {[
                  ...journey.events.map((e) => ({
                    at: e.occurred_at,
                    key: e.event_id,
                    event: e,
                    order: null as Order | null,
                  })),
                  ...(journey.orderEvents?.length
                    ? journey.orderEvents
                    : journey.sales
                  ).map((s) => ({
                    at: journey.orderEvents?.length
                      ? s.occurred_at
                      : s.last_event_at || s.occurred_at,
                    key: "sale-" + s.id + "-" + s.status + "-" + s.occurred_at,
                    event: null as Event | null,
                    order: s,
                  })),
                ]
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map((item) => (
                    <li key={item.key}>
                      <time>{date(item.at)}</time>
                      <strong>
                        {item.event
                          ? names[item.event.type]
                          : names[item.order!.status]}
                      </strong>
                      {item.event ? (
                        <>
                          <p>
                            {item.event.url} ·{" "}
                            {item.event.pixel_name ?? "Sem pixel vinculado"}
                          </p>
                          {item.event.type === "page_view" && (
                            <Collapsible>
                              <CollapsibleTrigger>
                                Parâmetros e referência
                              </CollapsibleTrigger>
                              <CollapsibleContent>
                                <p>
                                  {journey.visits.find(
                                    (v) => v.event_id === item.event!.event_id
                                  )?.referrer ?? "Acesso direto"}
                                </p>
                                <Parameters
                                  json={
                                    journey.visits.find(
                                      (v) => v.event_id === item.event!.event_id
                                    )?.incoming_json ?? "{}"
                                  }
                                />
                                <p className="muted">
                                  Atribuição usada no acesso
                                </p>
                                <Parameters json={item.event.utms_json} />
                              </CollapsibleContent>
                            </Collapsible>
                          )}
                        </>
                      ) : (
                        <p>
                          {item.order!.product_name} · {item.order!.external_id}
                        </p>
                      )}
                    </li>
                  ))}
              </ol>
              {!journey.events.length && (
                <p>
                  Não há detalhes de acessos disponíveis neste período de
                  retenção.
                </p>
              )}
            </section>
          </>
        ) : journeyQuery.status === "loading" ? (
          <p role="status">Carregando jornada…</p>
        ) : null
      ) : (
        <>
          {!demo && (
            <div className="filter-bar">
              <PeriodSelector
                ariaLabel="Período das visitas"
                period={period}
                value={dateRange}
                onPeriodChange={(p) => {
                  setPage(1)
                  onPeriodChange(p)
                }}
                onDateRangeApply={(r) => {
                  setPage(1)
                  onDateRangeApply(r)
                }}
              />
              <FilterSelect
                ariaLabel="Filtrar visitas por pixel"
                value={pixel}
                onValueChange={(v) => {
                  setPixel(v)
                  setPage(1)
                }}
                options={[
                  { value: "all", label: "Todos os pixels" },
                  ...pixels.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <FilterSelect
                ariaLabel="Filtrar visitas por conversão"
                value={converted}
                onValueChange={(v) => {
                  setConverted(v)
                  setPage(1)
                }}
                options={[
                  { value: "all", label: "Todas as jornadas" },
                  { value: "yes", label: "Com compra" },
                  { value: "no", label: "Sem compra" },
                ]}
              />
              <Input
                aria-label="Filtrar origem"
                placeholder="Origem (utm_source)"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value)
                  setPage(1)
                }}
              />
              <Input
                aria-label="Buscar visitante ou campanha"
                placeholder="Visitante, página ou campanha"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(1)
                }}
              />
            </div>
          )}
          {pixelQuery.status === "error" && (
            <div className="report-notice" role="status">
              <p>{pixelQuery.error}</p>
              <Button
                variant="outline"
                onClick={() => setRefresh((value) => value + 1)}
              >
                Tentar novamente
              </Button>
            </div>
          )}
          {visitQuery.status === "ready" && page <= lastPage && (
            <p className="muted">
              {total} {total === 1 ? "visitante" : "visitantes"} no período.
            </p>
          )}
          {demo ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Acompanhe jornadas reais</EmptyTitle>
                <EmptyDescription>
                  Entre no workspace e configure a coleta em Pixels para
                  registrar visitas.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : error ? null : visitQuery.status === "loading" ||
            page > lastPage ? (
            <p role="status">Carregando visitas…</p>
          ) : rows.length ? (
            <>
              <Table className="data-table" containerLabel="Lista de visitas">
                <TableHeader>
                  <TableRow>
                    {[
                      "Visitante",
                      "Primeira visita",
                      "Última visita",
                      "Origem",
                      "Pixels",
                      "Sessões",
                      "Compras",
                      "Jornada",
                    ].map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((v) => (
                    <TableRow key={v.visitor_id}>
                      <TableCell>{v.visitor_id.slice(0, 8)}</TableCell>
                      <TableCell>{date(v.first_at)}</TableCell>
                      <TableCell>{date(v.last_at)}</TableCell>
                      <TableCell>
                        {JSON.parse(v.first_params_json).utm_source ??
                          "Direto / sem UTM"}
                      </TableCell>
                      <TableCell>{v.pixels ?? "Sem vínculo"}</TableCell>
                      <TableCell>{v.sessions}</TableCell>
                      <TableCell>
                        {v.purchases} aprovadas
                        {v.reversed > 0 && <div>{v.reversed} revertidas</div>}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          onClick={() => setSelected(v.visitor_id)}
                        >
                          Abrir
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination
                page={page}
                totalItems={total}
                pageSize={visitsPageSize}
                onChange={setPage}
                label="visitas"
              />
            </>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nenhuma visita neste filtro</EmptyTitle>
                <EmptyDescription>
                  Revise o período ou verifique a instalação em Pixels.
                </EmptyDescription>
              </EmptyHeader>
              {(query || source || pixel !== "all" || converted !== "all") && (
                <Button variant="outline" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              )}
            </Empty>
          )}
        </>
      )}
    </>
  )
}
