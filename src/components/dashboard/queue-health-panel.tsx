import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  CircleAlert,
  Clock3,
  Inbox,
  Radio,
  RefreshCw,
  ArrowLeftRight,
} from "lucide-react"
import { useState } from "react"
import { useReportQuery } from "@/hooks/use-report-query"
import { queueWorkloads, type QueueHealth } from "@/lib/queue-health"
import { operationDate } from "@/lib/operation-date"
import { OperationsPanel } from "./operations-panel"

const workloadLabels = {
  webhook_ingest: { label: "Webhooks de vendas", icon: Radio },
  meta_sync: { label: "Sincronizações do Meta", icon: RefreshCw },
  fx_rate: { label: "Cotações PTAX", icon: ArrowLeftRight },
}
const identity = (result: QueueHealth) => result
const count = new Intl.NumberFormat("pt-BR")

function age(at: string, checkedAt: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.parse(checkedAt) - Date.parse(at)) / 60000)
  )
  if (minutes === 0) return "há menos de 1 min"
  if (minutes < 60) return `há ${count.format(minutes)} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `há ${count.format(hours)} h`
  return `há ${count.format(Math.floor(hours / 24))} d`
}

export function QueueHealthPanel({ demo }: { demo: boolean }) {
  const [revision, setRevision] = useState(0)
  const query = useReportQuery(
    demo ? null : "/api/operations/queue",
    revision,
    "Não foi possível consultar a fila.",
    identity
  )
  const data = query.status === "ready" ? query.data : null
  return (
    <OperationsPanel
      id="queue-health"
      title="Saúde da fila"
      description="Pendências no Selfmetric e tentativas observadas nas últimas 24 h."
      refreshing={query.status === "loading"}
      onRefresh={demo ? undefined : () => setRevision((n) => n + 1)}
    >
      {demo && (
        <p className="operations-note">
          Entre no workspace para consultar a fila da sua instalação.
        </p>
      )}
      {query.status === "loading" && (
        <p className="operations-note" role="status">
          Consultando a fila…
        </p>
      )}
      {query.status === "error" && (
        <Alert variant="destructive">
          <AlertDescription>
            {query.error} Use Atualizar para tentar novamente.
          </AlertDescription>
        </Alert>
      )}
      {data && (
        <>
          <ul className="operations-rows">
            {queueWorkloads.map((workload) => {
              const { label, icon: Icon } = workloadLabels[workload]
              const { open, failures, retries, exhausted } =
                data.workloads[workload]
              const old =
                !!open?.oldestAt &&
                Date.parse(data.checkedAt) - Date.parse(open.oldestAt) >=
                  10 * 60000
              const failed = exhausted > 0 || (failures ?? 0) > 0
              const tone = failed
                ? "negative"
                : old || retries > 0
                  ? "warning"
                  : "neutral"
              const StateIcon = failed
                ? CircleAlert
                : old || retries > 0
                  ? Clock3
                  : Inbox
              return (
                <li key={workload} className="operations-row" data-tone={tone}>
                  <div className="operations-row-label">
                    <Icon size={17} aria-hidden="true" />
                    <div>
                      <strong>{label}</strong>
                      <span>
                        {open
                          ? `${count.format(open.count)} em aberto`
                          : "Sem contagem de pendências"}
                        {open?.oldestAt
                          ? ` · mais antigo ${age(open.oldestAt, data.checkedAt)}`
                          : ""}
                      </span>
                    </div>
                  </div>
                  <span className="operations-row-status">
                    <StateIcon size={16} aria-hidden="true" />
                    <span>
                      {count.format(retries)}{" "}
                      {retries === 1 ? "retentativa" : "retentativas"} ·{" "}
                      {count.format(exhausted)}{" "}
                      {exhausted === 1 ? "esgotada" : "esgotadas"}
                      {failures !== null &&
                        ` · ${count.format(failures)} ${failures === 1 ? "falha" : "falhas"} no app`}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="operations-note">
            O Worker conta as tentativas esgotadas. Consulte o total atual de
            mensagens na fila de falhas (DLQ) no painel da Cloudflare.
          </p>
          <p className="operations-note" role="status">
            Consultado em{" "}
            <time dateTime={data.checkedAt}>
              {operationDate.format(new Date(data.checkedAt))}
            </time>
            .
          </p>
        </>
      )}
    </OperationsPanel>
  )
}
