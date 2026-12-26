import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { CircleAlert, CircleCheck, Clock3 } from "lucide-react"
import { useState } from "react"
import { useReportQuery } from "@/hooks/use-report-query"
import {
  retentionPolicies,
  scheduledJobs,
  type InstallationHealth,
  type RetentionSummary,
} from "@/lib/installation-health"
import { operationDate } from "@/lib/operation-date"
import { OperationsPanel } from "./operations-panel"

const identity = (result: InstallationHealth) => result
const jobLabels = {
  tracking: "Tracking e sincronização Meta",
  capi: "Envios CAPI",
  webhooks: "Recuperação de webhooks",
  retention: "Retenção de dados",
}
const vaultLabels = {
  ready: "Chave presente",
  empty: "Chave ainda não criada",
  invalid: "Chave inválida",
  unavailable: "Cofre indisponível",
}
const statuses = {
  positive: CircleCheck,
  warning: Clock3,
  negative: CircleAlert,
}

type Tone = keyof typeof statuses
function DiagnosticRow({
  label,
  description,
  tone,
  status,
}: {
  label: string
  description?: string
  tone: Tone
  status: string
}) {
  const Icon = statuses[tone]
  return (
    <li className="operations-row" data-tone={tone}>
      <div className="operations-row-label">
        <div>
          <strong>{label}</strong>
          {description && <span>{description}</span>}
        </div>
      </div>
      <span className="operations-row-status">
        <Icon size={16} aria-hidden="true" /> {status}
      </span>
    </li>
  )
}

export function InstallationHealthPanel({ demo }: { demo: boolean }) {
  const [revision, setRevision] = useState(0)
  const query = useReportQuery(
    demo ? null : "/api/operations/installation",
    revision,
    "Não foi possível consultar a instalação.",
    identity
  )
  const data = query.status === "ready" ? query.data : null
  const retainedAt = data?.jobs.retention?.lastSuccessAt
  return (
    <OperationsPanel
      id="installation-health"
      title="Diagnóstico da instalação"
      description="Confira os recursos do Worker e a última execução de cada tarefa agendada."
      refreshing={query.status === "loading"}
      onRefresh={demo ? undefined : () => setRevision((n) => n + 1)}
    >
      {demo && (
        <p className="operations-note">
          Entre no workspace para verificar os recursos da sua instalação.
        </p>
      )}
      {query.status === "loading" && (
        <p className="operations-note" role="status">
          Consultando a instalação…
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
            <DiagnosticRow
              label="Banco D1"
              description={data.migration ?? "Nenhuma migração registrada"}
              tone="positive"
              status="Respondendo"
            />
            <DiagnosticRow
              label="Fila de sincronização"
              description="Verifica o vínculo, não o consumidor."
              tone={data.bindings.queue ? "positive" : "negative"}
              status={
                data.bindings.queue ? "Vínculo presente" : "Vínculo ausente"
              }
            />
            <DiagnosticRow
              label="Proteção de login"
              description="8 tentativas por IP por minuto, por localidade da Cloudflare."
              tone={data.bindings.loginRateLimit ? "positive" : "negative"}
              status={
                data.bindings.loginRateLimit
                  ? "Vínculo presente"
                  : "Vínculo ausente"
              }
            />
            <DiagnosticRow
              label="Cofre de segredos"
              description="A chave é criada ao salvar o primeiro segredo. Este teste não decifra credenciais."
              tone={
                data.vault === "ready"
                  ? "positive"
                  : data.vault === "empty"
                    ? "warning"
                    : "negative"
              }
              status={vaultLabels[data.vault]}
            />
          </ul>
          <div className="operations-subsection">
            <h3>Cron · a cada 5 minutos</h3>
            <ul className="operations-rows">
              {scheduledJobs.map((job) => {
                const run = data.jobs[job]
                const delayed =
                  run &&
                  Date.parse(data.checkedAt) - Date.parse(run.scheduledAt) >=
                    15 * 60000
                return (
                  <DiagnosticRow
                    key={job}
                    label={jobLabels[job]}
                    description={
                      run
                        ? `Última execução: ${operationDate.format(new Date(run.finishedAt))}`
                        : "Sem execução registrada"
                    }
                    tone={
                      run?.status === "failed"
                        ? "negative"
                        : !run || delayed
                          ? "warning"
                          : "positive"
                    }
                    status={
                      !run
                        ? "Aguardando execução"
                        : run.status === "failed"
                          ? "Última execução falhou"
                          : delayed
                            ? "Cron atrasado"
                            : "Executada"
                    }
                  />
                )
              })}
            </ul>
            <Collapsible className="operations-retention">
              <CollapsibleTrigger>
                O que a retenção automática remove
              </CollapsibleTrigger>
              <CollapsibleContent>
                <p>
                  {retainedAt
                    ? `Última limpeza bem-sucedida: ${operationDate.format(new Date(retainedAt))}.`
                    : "Nenhuma limpeza bem-sucedida registrada."}
                </p>
                <dl>
                  {(
                    Object.keys(retentionPolicies) as (keyof RetentionSummary)[]
                  ).map((key) => (
                    <div key={key}>
                      <dt>{retentionPolicies[key]}</dt>
                      <dd>
                        {data.retention
                          ? `${data.retention[key]} nesta limpeza`
                          : "—"}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p>
                  Pedidos, resumos de atribuição e entregas ainda em
                  processamento são preservados.
                </p>
              </CollapsibleContent>
            </Collapsible>
          </div>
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
