import { useEffect, useState } from "react"
import { apiRequest } from "@/lib/api-client"
import { type FunnelPageProps } from "@/lib/dashboard-types"
import { Button } from "@/components/ui/button"
import { Sparkles, ArrowRight } from "lucide-react"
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

export function FunnelPage(props: FunnelPageProps) {
  const [pixels, setPixels] = useState<{ id: string; name: string }[]>([])
  const [pixelError, setPixelError] = useState("")
  useEffect(() => {
    if (props.demo) return
    const controller = new AbortController()
    void apiRequest<{ pixels: typeof pixels }>("/api/pixels", {
      signal: controller.signal,
    })
      .then((r) => setPixels(r.pixels))
      .catch((e) => {
        if (!controller.signal.aborted) setPixelError(e.message)
      })
    return () => controller.abort()
  }, [props.demo])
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

      {props.demo && (
        <Alert className="demo-notice">
          <span className="notice-spark">
            <Sparkles size={15} />
          </span>
          <div className="demo-notice-copy">
            <AlertTitle>Funil de demonstração</AlertTitle>
            <AlertDescription>
              Os números exibidos são fictícios e servem apenas como exemplo.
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
              Configurar Meta Ads <ArrowRight data-icon="inline-end" />
            </Button>
          </AlertAction>
        </Alert>
      )}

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
        <FilterSelect
          ariaLabel="Filtrar funil por pixel"
          value={props.pixelFilter}
          onValueChange={props.setPixelFilter}
          options={[
            { value: "all", label: "Todos os pixels" },
            ...pixels.map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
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

      {pixelError && (
        <Alert variant="destructive">
          <AlertDescription>
            Não foi possível consultar pixels: {pixelError}
          </AlertDescription>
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
            Visitas e checkouts: visitantes únicos coletados pelo Selfmetric.
            Compras: pedidos aprovados dos webhooks. A taxa de compra usa
            compradores com checkout identificado no período.
            {!all &&
              " Impressões e cliques são métricas agregadas da Meta, não uma coorte de pessoas."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!all && props.metrics?.coverage === "partial" && (
            <p role="status">
              Cobertura parcial: existem conjuntos sem pixel identificado.
              Impressões e cliques mostram apenas os vínculos confirmados.
            </p>
          )}
          {props.metrics && (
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
              const overall = purchaseStage
                ? null
                : funnelConversion(current, impressions)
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
                        <span style={{ width: `${barWidth}%` }} />
                      </div>
                    </div>
                    <span className="funnel-stage-meta">
                      {index > 0
                        ? `${formatFunnelPercent(overall)} do topo`
                        : all
                          ? "Selfmetric"
                          : "Meta Ads"}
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
