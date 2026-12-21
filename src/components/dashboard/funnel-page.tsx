import { useState } from "react"
import { m } from "framer-motion"
import { useReportQuery } from "@/hooks/use-report-query"
import { type FunnelPageProps } from "@/lib/dashboard-types"
import { Button } from "@/components/ui/button"
import {
  Alert,
  AlertTitle,
  AlertDescription,
  AlertAction,
} from "@/components/ui/alert"
import { PeriodSelector } from "@/components/dashboard/period-selector"
import { FilterSelect } from "@/components/dashboard/filter-select"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card"
import {
  funnelConversion,
  numberFormat,
  formatFunnelPercent,
} from "@/lib/formatters"

function readPixels(result: { pixels: { id: string; name: string }[] }) {
  if (!Array.isArray(result.pixels))
    throw new Error("A lista de pixels está indisponível.")
  return result.pixels
}

export function FunnelPage(props: FunnelPageProps) {
  const [revision, setRevision] = useState(0)
  const pixelQuery = useReportQuery(
    props.demo ? null : "/api/pixels",
    revision,
    "Não foi possível carregar os pixels.",
    readPixels
  )
  const pixels = pixelQuery.status === "ready" ? pixelQuery.data : []
  const all = props.funnelMode === "all"
  const stages = all ? funnelStageLabels.slice(2) : funnelStageLabels
  const fullValues: Array<number | null> = props.metrics
    ? [
        props.metrics.impressions,
        props.metrics.clicks,
        props.metrics.landingPageViews,
        props.metrics.checkouts,
        props.metrics.purchases,
      ]
    : [null, null, null, null, null]
  const values = all ? fullValues.slice(2) : fullValues
  const impressions = values[0] ?? 0

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Funil</h1>
          <p>Veja em quais etapas o tráfego avança até virar compra.</p>
        </div>
      </div>

      <div className="filter-bar funnel-date-filter">
        <PeriodSelector
          ariaLabel="Período do funil"
          onDateRangeApply={props.onDateRangeApply}
          onPeriodChange={props.setPeriod}
          period={props.period}
          value={props.dateRange}
        />
        <div className="filter-divider" />
        <FilterSelect
          ariaLabel="Visão do funil"
          value={props.funnelMode}
          onValueChange={(v) => props.setFunnelMode(v as "meta" | "all")}
          options={[
            { value: "meta", label: "Anúncios Meta" },
            { value: "all", label: "Todos os acessos" },
          ]}
        />
        {!props.demo && (
          <FilterSelect
            ariaLabel="Filtrar funil por pixel"
            value={props.pixelFilter}
            onValueChange={props.setPixelFilter}
            options={[
              { value: "all", label: "Todos os pixels" },
              ...pixels.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
        )}
        {!all && (
          <div className="select-filter">
            <span>Conta</span>
            <FilterSelect
              ariaLabel="Filtrar funil por conta"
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
        )}
      </div>

      {pixelQuery.status === "error" && (
        <Alert variant="destructive">
          <AlertDescription>{pixelQuery.error}</AlertDescription>
          <AlertAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRevision((value) => value + 1)}
            >
              Recarregar pixels
            </Button>
          </AlertAction>
        </Alert>
      )}
      {props.error && (
        <Alert className="inline-error" variant="destructive">
          <AlertTitle>Não foi possível carregar o funil</AlertTitle>
          <AlertDescription>{props.error}</AlertDescription>
          <AlertAction>
            <Button onClick={props.onRetry} size="sm" variant="outline">
              Tentar novamente
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Card className="funnel-card">
        <CardHeader>
          <CardTitle>Etapas do funil</CardTitle>
          <CardDescription>
            Visitas e checkouts contam visitantes únicos. As compras são pedidos
            aprovados pelos gateways. A taxa de compra considera quem chegou ao
            checkout e comprou no período.
            {!all &&
              " A Meta pode contar mais de uma impressão ou clique por pessoa."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!all && props.metrics?.coverage === "partial" && (
            <p role="status">
              Há conjuntos sem pixel identificado. Impressões e cliques mostram
              apenas os vínculos confirmados.
            </p>
          )}
          {props.metrics && props.metrics.purchases > 0 && (
            <p>
              {props.metrics.identifiedBuyers ?? 0} compradores identificados ·{" "}
              {props.metrics.unlinkedPurchases ?? 0} compras sem visita
              vinculada.
            </p>
          )}
          <ol className="funnel-stage-list" aria-label="Etapas de conversão">
            {stages.map((stage, index) => {
              const current = values[index] ?? null
              const previous = index > 0 ? (values[index - 1] ?? null) : null
              const purchaseStage = index === stages.length - 1
              const conversion =
                index > 0
                  ? purchaseStage
                    ? funnelConversion(
                        props.metrics?.checkoutBuyers ?? null,
                        previous
                      )
                    : props.metrics?.coverage === "partial" &&
                        index === 2 &&
                        !all
                      ? null
                      : funnelConversion(current, previous)
                  : null
              const partial =
                !all && props.metrics?.coverage === "partial" && index >= 2
              const overall =
                partial || (purchaseStage && !all)
                  ? null
                  : funnelConversion(
                      purchaseStage
                        ? (props.metrics?.visitBuyers ?? null)
                        : current,
                      impressions
                    )
              const barWidth =
                current === null
                  ? 0
                  : index === 0
                    ? impressions > 0
                      ? 100
                      : 0
                    : conversion === null
                      ? 0
                      : Math.min(conversion, 100)
              const countLabel =
                props.loading && !props.metrics
                  ? "Carregando…"
                  : current === null
                    ? "—"
                    : numberFormat.format(current)

              return (
                <li key={stage.title}>
                  <div className="funnel-stage-card">
                    <div className="funnel-stage-heading">
                      <span className="funnel-stage-number">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div>
                        <h3>{stage.title}</h3>
                        <span className="funnel-stage-label">
                          {stage.label} · {stage.source}
                        </span>
                      </div>
                    </div>
                    <strong className="funnel-stage-count">{countLabel}</strong>
                    <div className="funnel-stage-transition">
                      <strong>
                        {index === 0
                          ? impressions > 0
                            ? "Base"
                            : "—"
                          : current === null
                            ? "Sem dado"
                            : formatFunnelPercent(conversion)}
                      </strong>
                      <span>
                        {index === 0
                          ? all
                            ? "Visitantes no período"
                            : "Impressões no período"
                          : purchaseStage
                            ? "conversão identificada no checkout"
                            : "da etapa anterior"}
                      </span>
                      <div className="funnel-stage-track" aria-hidden="true">
                        <m.span
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: barWidth / 100 }}
                        />
                      </div>
                    </div>
                    <span className="funnel-stage-meta">
                      {index === 0
                        ? stage.source
                        : overall === null
                          ? stage.label
                          : `${formatFunnelPercent(overall)} ${all ? "dos visitantes" : "das impressões"}`}
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
        </CardContent>
      </Card>
    </>
  )
}

const funnelStageLabels = [
  { title: "Viu o anúncio", label: "Impressões", source: "Meta Ads" },
  { title: "Clicou", label: "Cliques", source: "Meta Ads" },
  {
    title: "Viu a página",
    label: "Visitantes únicos",
    source: "Selfmetric",
  },
  {
    title: "Chegou ao checkout",
    label: "Visitantes com checkout",
    source: "Selfmetric",
  },
  {
    title: "Efetuou a compra",
    label: "Pedidos aprovados",
    source: "Gateways conectados",
  },
] as const
