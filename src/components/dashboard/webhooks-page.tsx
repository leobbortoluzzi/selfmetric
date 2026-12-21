import { QueueHealthPanel } from "./queue-health-panel"
import { useReportQuery } from "@/hooks/use-report-query"
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react"
import { ArrowLeft, Copy, Plus, Radio, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiRequest, jsonRequest } from "@/lib/api-client"
import {
  confirmPageLeave,
  useUnsavedChanges,
} from "@/hooks/use-unsaved-changes"
import type { Notify } from "@/hooks/use-feedback"
import {
  defaultWebhookConfig,
  mapWebhook,
  mappingFields,
  webhookPlatforms,
  type EventAction,
  type MappingField,
  type WebhookConfig,
  type WebhookProvider,
  type Selector,
} from "@/lib/webhook-config"

type Connection = {
  id: string
  name: string
  provider: WebhookProvider
  platform_name: string
  source_id: string
  status: "draft" | "active" | "paused"
  url: string
  config: WebhookConfig
  active_version: string | null
  auth_mode: string
  has_secret: boolean
  last_received_at: string | null
}
type Origin = {
  id: string
  provider: WebhookProvider
  name: string
  platform_name: string
}
type Sample = { id: string; received_at: string; payload: unknown }
type Delivery = {
  id: string
  status: string
  error: string | null
  received_at: string
  can_retry: number
  cursor: number
  version_id: string
}
const statuses: Record<string, string> = {
  draft: "Rascunho",
  active: "Ativo",
  paused: "Pausado",
  pending: "Na fila",
  processing: "Processando",
  processed: "Processado",
  failed: "Falhou",
  unsupported: "Não suportado",
}
const actions: Record<EventAction, string> = {
  approved: "Compra aprovada",
  pending: "Aguardando pagamento",
  refused: "Recusada",
  canceled: "Cancelada",
  refunded: "Reembolso integral",
  chargeback: "Chargeback",
  ignored: "Ignorar",
  unsupported: "Não suportado",
}
const when = (value: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR") : "Nenhum evento recebido"
function mappingPath(path: string, collection: string) {
  if (!collection || !path.startsWith(`${collection}.`)) return path
  const tail = path.slice(collection.length + 1).split(".")
  if (/^\d+$/.test(tail[0])) tail.shift()
  return `${collection}.${tail.join(".")}`
}
function JsonTree({
  value,
  path = "",
  onPick,
}: {
  value: unknown
  path?: string
  onPick: (path: string) => void
}) {
  if (value !== null && typeof value === "object")
    return (
      <div className="json-tree">
        {Object.entries(value).map(([key, item]) => {
          const next = path ? `${path}.${key}` : key
          return (
            <div key={key}>
              {item !== null && typeof item === "object" ? (
                <details open={path.split(".").length < 3}>
                  <summary>
                    {key} {Array.isArray(item) ? `[${item.length}]` : "{…}"}
                  </summary>
                  <JsonTree value={item} path={next} onPick={onPick} />
                </details>
              ) : (
                <button
                  type="button"
                  onClick={() => onPick(next)}
                  title={`Mapear ${next}`}
                >
                  <span>{key}</span>
                  <code>{JSON.stringify(item)}</code>
                </button>
              )}
            </div>
          )
        })}
      </div>
    )
  return <code>{JSON.stringify(value)}</code>
}
function readRegistry(result: {
  connections: Connection[]
  origins: Origin[]
}) {
  return result
}

export function WebhooksPage({
  demo,
  onToast,
}: {
  demo: boolean
  onToast: Notify
}) {
  const [registryRevision, setRegistryRevision] = useState(0)
  const [selected, setSelected] = useState<Connection | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState("")
  const [provider, setProvider] = useState<WebhookProvider>("hotmart")
  const [customName, setCustomName] = useState("")
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("all")
  const [error, setError] = useState("")
  const [detailsError, setDetailsError] = useState("")
  const [detailsRevision, setDetailsRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState("configuration")
  const [config, setConfig] = useState<WebhookConfig>(
    defaultWebhookConfig("hotmart")
  )
  const [secret, setSecret] = useState("")
  const [authMode, setAuthMode] = useState("url")
  const [sourceId, setSourceId] = useState("")
  const [saved, setSaved] = useState("")
  const [samples, setSamples] = useState<Sample[]>([])
  const [sampleId, setSampleId] = useState("")
  const [events, setEvents] = useState<Delivery[]>([])
  const [listener, setListener] = useState<{
    url: string
    expires_at: string
  } | null>(null)
  const [listening, setListening] = useState(false)
  const [target, setTarget] = useState<MappingField>("orderId")
  const [override, setOverride] = useState("")
  const snapshot = JSON.stringify({ name, sourceId, authMode, config })
  useUnsavedChanges(
    (creating && name.trim() !== "") ||
      (!!selected && (!!secret || snapshot !== saved))
  )
  const registry = useReportQuery(
    demo ? null : "/api/webhook-connections",
    registryRevision,
    "Não foi possível carregar os webhooks.",
    readRegistry
  )
  const loading = registry.status === "loading"
  const registryError = registry.status === "error" ? registry.error : ""
  const connections =
    registry.status === "ready" ? registry.data.connections : []
  const origins = registry.status === "ready" ? registry.data.origins : []
  function refreshRegistry() {
    setRegistryRevision((revision) => revision + 1)
  }

  const loadDetails = useCallback(async (id: string, signal?: AbortSignal) => {
    const [capture, deliveries] = await Promise.all([
      apiRequest<{ samples: Sample[] }>(
        `/api/webhook-connections/${id}/samples`,
        { signal }
      ),
      apiRequest<{ events: Delivery[] }>(
        `/api/webhook-connections/${id}/events`,
        { signal }
      ),
    ])
    if (signal?.aborted) return
    setSamples(capture.samples)
    setEvents(deliveries.events)
    setSampleId((current) =>
      capture.samples.some((s) => s.id === current)
        ? current
        : (capture.samples[0]?.id ?? "")
    )
  }, [])
  const selectedId = selected?.id
  useEffect(() => {
    if (!selectedId) return
    const id = selectedId
    const controller = new AbortController()
    let timer: number | undefined
    let pending = false
    async function poll() {
      if (pending || document.visibilityState !== "visible") return
      window.clearTimeout(timer)
      pending = true
      const expired = listener && Date.now() >= Date.parse(listener.expires_at)
      if (expired) setListening(false)
      try {
        await loadDetails(id, controller.signal)
        if (!controller.signal.aborted) setDetailsError("")
      } catch (e) {
        if (!controller.signal.aborted)
          setDetailsError(
            e instanceof Error ? e.message : "Falha ao consultar eventos."
          )
      } finally {
        pending = false
        if (listening && !expired && !controller.signal.aborted)
          timer = window.setTimeout(() => void poll(), 2000)
      }
    }
    const resume = () => void poll()
    resume()
    document.addEventListener("visibilitychange", resume)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", resume)
    }
  }, [selectedId, listener, listening, loadDetails, detailsRevision])

  function open(connection: Connection) {
    setSelected(connection)
    setCreating(false)
    setTab("configuration")
    setDetailsError("")
    setTarget("orderId")
    setOverride("")
    setError("")
    setSamples([])
    setSampleId("")
    setEvents([])
    setListener(null)
    setListening(false)
    setName(connection.name)
    setConfig(connection.config)
    setAuthMode(connection.auth_mode)
    setSourceId(connection.source_id)
    setSecret("")
    setSaved(
      JSON.stringify({
        name: connection.name,
        sourceId: connection.source_id,
        authMode: connection.auth_mode,
        config: connection.config,
      })
    )
  }
  async function perform(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      await operation()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.")
    } finally {
      setBusy(false)
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault()
    await perform(async () => {
      const connection = await apiRequest<Connection>(
        "/api/webhook-connections",
        jsonRequest("POST", { name, provider, platform_name: customName })
      )
      refreshRegistry()
      open(connection)
      onToast("Webhook criado como rascunho.", "success")
    })
  }
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      onToast("URL copiada.", "success")
    } catch {
      setError("Não foi possível copiar. Selecione a URL e copie manualmente.")
    }
  }
  async function save(activate: boolean) {
    if (!selected) return
    await perform(async () => {
      const connection = await apiRequest<Connection>(
        `/api/webhook-connections/${selected.id}`,
        jsonRequest("PUT", {
          name,
          source_id: sourceId,
          auth_mode: authMode,
          secret,
          config,
          activate,
          sample_id: activate ? sampleId || undefined : undefined,
        })
      )
      setSelected(connection)
      setSaved(snapshot)
      setSecret("")
      refreshRegistry()
      onToast(
        activate
          ? "Webhook ativo. Cadastre a URL de produção no gateway."
          : "Rascunho salvo. A configuração ativa permanece em uso.",
        "success"
      )
    })
  }
  function updateField(key: MappingField, field: Selector) {
    setConfig((current) =>
      override
        ? {
            ...current,
            rules: current.rules.map((rule) =>
              rule.value === override
                ? { ...rule, fields: { ...rule.fields, [key]: field } }
                : rule
            ),
          }
        : { ...current, fields: { ...current.fields, [key]: field } }
    )
  }
  const selectedSample = samples.find((s) => s.id === sampleId)
  const preview = useMemo(() => {
    if (!selectedSample) return []
    try {
      return mapWebhook(config, selectedSample.payload)
    } catch (e) {
      return [
        {
          action: "unsupported" as const,
          event: "",
          errors: [e instanceof Error ? e.message : "Mapeamento inválido."],
        },
      ]
    }
  }, [selectedSample, config])
  const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR")
  const visibleConnections = connections.filter(
    (connection) =>
      (status === "all" || connection.status === status) &&
      `${connection.name} ${connection.platform_name}`
        .toLocaleLowerCase("pt-BR")
        .includes(normalizedQuery)
  )
  const activeFields = override
    ? {
        ...config.fields,
        ...config.rules.find((r) => r.value === override)?.fields,
      }
    : config.fields
  const supplementalFields = new Set([
    "payment",
    "installments",
    "recurring",
    "saleType",
    "email",
    "phone",
    "visitorId",
    "campaignId",
    "adsetId",
    "adId",
    "utmSource",
    "utmMedium",
    "utmCampaign",
    "utmContent",
    "utmTerm",
    "src",
    "fbp",
    "fbc",
  ])
  const renderMappingField = ([key, label]: [string, string]) => {
    const field = key as MappingField,
      selector = activeFields[field] ?? { path: "" }
    return (
      <div className="wh-field" key={field}>
        <label htmlFor={`wh-field-${field}`}>{label}</label>
        <Input
          id={`wh-field-${field}`}
          value={
            selector.constant !== undefined ? selector.constant : selector.path
          }
          onFocus={() => setTarget(field)}
          onChange={(e) =>
            updateField(field, {
              ...selector,
              ...(selector.constant !== undefined
                ? { constant: e.target.value }
                : { path: e.target.value }),
            })
          }
          placeholder="Caminho no JSON"
        />
        <select
          aria-label={`Origem de ${label}`}
          value={selector.constant !== undefined ? "constant" : "path"}
          onChange={(e) =>
            updateField(
              field,
              e.target.value === "constant"
                ? {
                    ...selector,
                    constant: selector.path,
                    path: "",
                  }
                : {
                    ...selector,
                    path: selector.constant ?? "",
                    constant: undefined,
                  }
            )
          }
        >
          <option value="path">Atributo</option>
          <option value="constant">Constante</option>
        </select>
        {["amount", "gross"].includes(field) && (
          <select
            aria-label={`Unidade de ${label}`}
            value={selector.unit ?? "decimal"}
            onChange={(e) =>
              updateField(field, {
                ...selector,
                unit: e.target.value as "decimal" | "minor",
              })
            }
          >
            <option value="decimal">Decimal (197,00)</option>
            <option value="minor">Centavos (19700)</option>
          </select>
        )}
        {["purchaseDate", "eventDate"].includes(field) && (
          <select
            aria-label={`Formato de ${label}`}
            value={selector.dateFormat ?? "iso"}
            onChange={(e) =>
              updateField(field, {
                ...selector,
                dateFormat: e.target.value as Selector["dateFormat"],
              })
            }
          >
            <option value="iso">ISO com fuso</option>
            <option value="local">Data local</option>
            <option value="seconds">Unix segundos</option>
            <option value="milliseconds">Unix milissegundos</option>
          </select>
        )}
      </div>
    )
  }
  return (
    <div className="webhooks-page">
      <div className="page-heading">
        <div>
          <h1>{selected ? name : "Webhooks"}</h1>
          <p>
            {selected
              ? `${selected.platform_name} · ${statuses[selected.status]}`
              : "Conecte suas plataformas e defina como os eventos viram pedidos."}
          </p>
        </div>
        {!demo && !selected && !creating && (
          <Button
            disabled={registry.status !== "ready"}
            onClick={() => {
              setName("")
              setCreating(true)
            }}
          >
            <Plus size={16} />
            Criar webhook
          </Button>
        )}
      </div>
      {demo && (
        <p className="wh-note">
          Entre na sua conta para criar e configurar webhooks reais.
        </p>
      )}
      {(error || registryError) && (
        <div role="alert" className="wh-error">
          {error || registryError}
          {registryError && (
            <Button variant="outline" onClick={refreshRegistry}>
              Tentar novamente
            </Button>
          )}
        </div>
      )}
      {!selected && !creating && <QueueHealthPanel demo={demo} />}
      {loading && !selected && <p role="status">Carregando webhooks…</p>}
      {creating && (
        <form className="wh-create" onSubmit={create}>
          <h2>Novo webhook</h2>
          <label>
            Nome
            <Input
              autoFocus
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Loja principal"
            />
          </label>
          <label>
            Plataforma
            <select
              aria-label="Plataforma"
              value={provider}
              onChange={(e) => setProvider(e.target.value as WebhookProvider)}
            >
              {Object.entries(webhookPlatforms).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          {provider === "generic" && (
            <label>
              Nome da plataforma
              <Input
                required
                maxLength={80}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </label>
          )}
          <div className="wh-actions">
            <Button disabled={busy} type="submit">
              {busy ? "Criando…" : "Criar webhook"}
            </Button>
            <Button
              disabled={busy}
              variant="outline"
              type="button"
              onClick={() => setCreating(false)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {!selected && !creating && registry.status === "ready" && (
        <>
          {connections.length > 0 && (
            <div className="wh-filters">
              <label>
                Buscar webhook
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Nome ou plataforma"
                />
              </label>
              <label>
                Estado
                <select
                  aria-label="Estado"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="all">Todos os estados</option>
                  {["draft", "active", "paused"].map((value) => (
                    <option key={value} value={value}>
                      {statuses[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="wh-list">
            {visibleConnections.map((c) => (
              <div className="wh-row" key={c.id}>
                <button className="wh-open" onClick={() => open(c)}>
                  <strong>{c.name}</strong>
                  <span>
                    {c.platform_name} · {statuses[c.status]}
                  </span>
                </button>
                <span className="wh-received">{when(c.last_received_at)}</span>
                <Button
                  variant="outline"
                  onClick={() => void copy(c.url)}
                  aria-label={`Copiar URL de ${c.name}`}
                >
                  <Copy size={14} />
                  Copiar URL
                </Button>
                <Button variant="ghost" onClick={() => open(c)}>
                  Configurar
                </Button>
              </div>
            ))}
            {!connections.length && (
              <div className="wh-empty">
                <h2>Nenhum webhook criado</h2>
                <p>
                  Crie uma conexão, capture um evento de teste e confira o
                  mapeamento antes de ativar.
                </p>
              </div>
            )}
            {connections.length > 0 && !visibleConnections.length && (
              <div className="wh-empty">
                <p>Nenhum webhook corresponde aos filtros.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery("")
                    setStatus("all")
                  }}
                >
                  Limpar filtros
                </Button>
              </div>
            )}
          </div>
        </>
      )}
      {selected && (
        <>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (confirmPageLeave()) {
                setSelected(null)
                setSaved("")
              }
            }}
          >
            <ArrowLeft size={16} />
            Todos os webhooks
          </Button>
          {detailsError && (tab === "mapping" || tab === "events") && (
            <div className="report-notice" role="alert">
              <p>{detailsError}</p>
              <Button
                variant="outline"
                onClick={() => setDetailsRevision((value) => value + 1)}
              >
                Tentar novamente
              </Button>
            </div>
          )}
          <div
            className="wh-tabs"
            role="tablist"
            aria-label="Configuração do webhook"
          >
            {[
              ["configuration", "Configuração"],
              ["mapping", "Mapeamento"],
              ["events", "Eventos"],
            ].map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                aria-controls={`wh-panel-${key}`}
                id={`wh-tab-${key}`}
                onKeyDown={(event) => {
                  const keys = ["configuration", "mapping", "events"]
                  const offset =
                    event.key === "ArrowRight"
                      ? 1
                      : event.key === "ArrowLeft"
                        ? -1
                        : 0
                  if (offset || event.key === "Home" || event.key === "End") {
                    event.preventDefault()
                    const next =
                      event.key === "Home"
                        ? keys[0]
                        : event.key === "End"
                          ? keys[2]
                          : keys[(keys.indexOf(key) + offset + 3) % 3]
                    setTab(next)
                    document.getElementById(`wh-tab-${next}`)?.focus()
                  }
                }}
                tabIndex={tab === key ? 0 : -1}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`wh-panel-${tab}`}
            aria-labelledby={`wh-tab-${tab}`}
          >
            {tab === "configuration" && (
              <div className="wh-config">
                <section>
                  <h2>Identificação e origem</h2>
                  <label>
                    Nome
                    <Input
                      value={name}
                      maxLength={100}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    Conta ou loja de origem
                    <select
                      disabled={!!selected.active_version}
                      value={sourceId}
                      onChange={(e) => setSourceId(e.target.value)}
                    >
                      {origins
                        .filter(
                          (o) =>
                            o.provider === selected.provider &&
                            o.platform_name === selected.platform_name
                        )
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p>
                    Use a mesma origem em conexões da mesma conta para
                    reconhecer um pedido recebido mais de uma vez. Contas
                    diferentes precisam de origens diferentes.
                  </p>
                  <label>
                    Autenticação
                    <select
                      aria-label="Autenticação"
                      value={authMode}
                      onChange={(e) => setAuthMode(e.target.value)}
                    >
                      <option value="url">URL secreta</option>
                      {["hotmart", "kiwify", "cakto"].includes(
                        selected.provider
                      ) && (
                        <option value={selected.provider}>
                          {selected.provider === "hotmart"
                            ? "HOTTOK (header)"
                            : selected.provider === "cakto"
                              ? "Assinatura Cakto / secret"
                              : "Assinatura Kiwify (query signature)"}
                        </option>
                      )}
                    </select>
                  </label>
                  {authMode !== "url" && (
                    <label>
                      Token / segredo
                      <Input
                        type="password"
                        autoComplete="new-password"
                        value={secret}
                        onChange={(e) => setSecret(e.target.value)}
                        placeholder={
                          selected.has_secret
                            ? "Salvo; preencha para substituir"
                            : "Segredo configurado no gateway"
                        }
                      />
                    </label>
                  )}
                </section>
                <section>
                  <h2>URL de produção</h2>
                  <p>
                    Cadastre esta URL no gateway depois de ativar. Ela recebe
                    somente eventos de produção.
                  </p>
                  <Input
                    readOnly
                    value={selected.url}
                    aria-label="URL de produção"
                  />
                  <Button
                    variant="outline"
                    onClick={() => void copy(selected.url)}
                  >
                    <Copy size={14} />
                    Copiar URL de produção
                  </Button>
                  <p className="wh-note">
                    A URL funciona como uma credencial. Não compartilhe
                    publicamente.
                  </p>
                  {selected.provider === "cartpanda" && (
                    <p>
                      A documentação disponível descreve os eventos, mas não
                      define o payload completo. Capture um evento real para
                      mapear os campos. Chargeback exige uma regra confirmada
                      pela plataforma.
                    </p>
                  )}
                  {selected.provider === "mundpay" && (
                    <p>
                      A documentação pública não especifica o formato completo
                      da assinatura. Esta conexão usa uma URL secreta exclusiva.
                    </p>
                  )}
                  <div className="wh-actions">
                    <Button
                      variant="outline"
                      disabled={busy || selected.status !== "active"}
                      onClick={() =>
                        void perform(async () => {
                          const connection = await apiRequest<Connection>(
                            `/api/webhook-connections/${selected.id}`,
                            jsonRequest("PUT", { status: "paused" })
                          )
                          setSelected(connection)
                          refreshRegistry()
                          onToast("Recebimento pausado.", "success")
                        })
                      }
                    >
                      Pausar recebimento
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Excluir ${selected.name}? O recebimento será encerrado. As vendas existentes serão preservadas.`
                          )
                        )
                          void perform(async () => {
                            await apiRequest(
                              `/api/webhook-connections/${selected.id}`,
                              { method: "DELETE" }
                            )
                            setSelected(null)
                            setSaved("")
                            refreshRegistry()
                            onToast("Webhook excluído.", "success")
                          })
                      }}
                    >
                      <Trash2 size={14} />
                      Excluir
                    </Button>
                  </div>
                </section>
              </div>
            )}
            {tab === "mapping" && (
              <>
                <section className="wh-listen">
                  <div>
                    <h2>Ouvir um evento</h2>
                    <p>
                      Envie um teste pelo gateway. A captura dura 5 minutos,
                      recebe até 10 amostras e não altera vendas.
                    </p>
                  </div>
                  <Button
                    disabled={busy}
                    variant={listening ? "outline" : "default"}
                    onClick={() =>
                      void perform(async () => {
                        if (listening) {
                          await apiRequest(
                            `/api/webhook-connections/${selected.id}/listen`,
                            { method: "DELETE" }
                          )
                          setListening(false)
                        } else {
                          const session = await apiRequest<{
                            url: string
                            expires_at: string
                          }>(`/api/webhook-connections/${selected.id}/listen`, {
                            method: "POST",
                          })
                          setListener(session)
                          setListening(true)
                        }
                      })
                    }
                  >
                    <Radio size={16} />
                    {listening ? "Parar de ouvir" : "Ouvir evento"}
                  </Button>
                  {listener && (
                    <div className="wh-test-url">
                      <label>
                        URL temporária de teste
                        <Input readOnly value={listener.url} />
                      </label>
                      <Button
                        variant="outline"
                        disabled={!listening}
                        onClick={() => void copy(listener.url)}
                      >
                        Copiar URL de teste
                      </Button>
                      <p role="status">
                        {listening
                          ? `Aguardando eventos até ${new Date(listener.expires_at).toLocaleTimeString("pt-BR")}`
                          : "Escuta encerrada. Inicie novamente para gerar outra URL."}
                      </p>
                    </div>
                  )}
                </section>
                <div className="wh-mapping">
                  <section className="wh-payload">
                    <h2>Evento recebido</h2>
                    {samples.length ? (
                      <>
                        <label>
                          Amostra
                          <select
                            aria-label="Amostra"
                            value={sampleId}
                            onChange={(e) => setSampleId(e.target.value)}
                          >
                            {samples.map((s) => (
                              <option key={s.id} value={s.id}>
                                {when(s.received_at)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <p>
                          Clique em um atributo para preencher o campo
                          selecionado. Amostras expiram em 24 horas.
                        </p>
                        <label>
                          Mapear atributo como
                          <select
                            aria-label="Mapear atributo como"
                            value={target}
                            onChange={(e) =>
                              setTarget(e.target.value as MappingField)
                            }
                          >
                            {Object.entries(mappingFields).map(
                              ([key, label]) => (
                                <option value={key} key={key}>
                                  {label}
                                </option>
                              )
                            )}
                          </select>
                        </label>
                        {selectedSample && (
                          <JsonTree
                            value={selectedSample.payload}
                            onPick={(path) => {
                              if (supplementalFields.has(target)) {
                                const details = document.getElementById(
                                  "wh-optional-fields"
                                ) as HTMLDetailsElement | null
                                if (details) details.open = true
                              }
                              updateField(target, {
                                ...activeFields[target],
                                path: mappingPath(path, config.collectionPath),
                                constant: undefined,
                              })
                            }}
                          />
                        )}
                      </>
                    ) : (
                      <p className="wh-empty">
                        Nenhuma amostra. Inicie a escuta e dispare um teste no
                        gateway.
                      </p>
                    )}
                  </section>
                  <section className="wh-fields">
                    <div className="wh-section-heading">
                      <h2>Campos do pedido</h2>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Restaurar os campos e regras originais? O rascunho atual será substituído."
                            )
                          )
                            setConfig(defaultWebhookConfig(selected.provider))
                        }}
                      >
                        Restaurar padrão
                      </Button>
                    </div>
                    <label>
                      Aplicar campos a
                      <select
                        aria-label="Aplicar campos a"
                        value={override}
                        onChange={(e) => setOverride(e.target.value)}
                      >
                        <option value="">Todos os eventos</option>
                        {config.rules.map((rule) => (
                          <option key={rule.value} value={rule.value}>
                            {rule.value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Lista de pedidos (opcional)
                      <Input
                        value={config.collectionPath}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            collectionPath: e.target.value,
                          })
                        }
                        placeholder="Ex.: data (Cakto V2)"
                      />
                    </label>
                    <label>
                      Fuso de datas locais
                      <Input
                        value={config.timezone}
                        onChange={(e) =>
                          setConfig({ ...config, timezone: e.target.value })
                        }
                        placeholder="America/Sao_Paulo"
                      />
                    </label>
                    <div className="wh-field-list">
                      {Object.entries(mappingFields)
                        .filter(([key]) => !supplementalFields.has(key))
                        .map(renderMappingField)}
                      <details
                        id="wh-optional-fields"
                        className="wh-optional-fields"
                      >
                        <summary>
                          Pagamento, comprador e atribuição (opcional)
                        </summary>
                        {Object.entries(mappingFields)
                          .filter(([key]) => supplementalFields.has(key))
                          .map(renderMappingField)}
                      </details>
                    </div>
                  </section>
                </div>
                <section className="wh-rules">
                  <h2>Regras de eventos</h2>
                  <p>
                    Declare cada evento recebido e seu efeito. Solicitações de
                    reembolso e cancelamentos de assinatura devem ser ignorados.
                    Reembolsos parciais não são processados.
                  </p>
                  {config.rules.map((rule, index) => (
                    <div className="wh-rule" key={index}>
                      <Input
                        aria-label={`Evento ${index + 1}`}
                        value={rule.value}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            rules: config.rules.map((r, i) =>
                              i === index ? { ...r, value: e.target.value } : r
                            ),
                          })
                        }
                        placeholder="Evento original, ex.: order_approved"
                      />
                      <select
                        aria-label={`Ação do evento ${index + 1}`}
                        value={rule.action}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            rules: config.rules.map((r, i) =>
                              i === index
                                ? {
                                    ...r,
                                    action: e.target.value as EventAction,
                                  }
                                : r
                            ),
                          })
                        }
                      >
                        {Object.entries(actions).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="ghost"
                        aria-label={`Remover regra ${index + 1}`}
                        onClick={() => {
                          setOverride("")
                          setConfig({
                            ...config,
                            rules: config.rules.filter((_, i) => i !== index),
                          })
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    onClick={() =>
                      setConfig({
                        ...config,
                        rules: [
                          ...config.rules,
                          { value: "", action: "unsupported" },
                        ],
                      })
                    }
                  >
                    <Plus size={14} />
                    Adicionar regra
                  </Button>
                </section>
                <section className="wh-preview">
                  <h2>Prévia do pedido</h2>
                  {!selectedSample ? (
                    <p>
                      Capture uma amostra para conferir valores, datas e regras
                      antes de ativar.
                    </p>
                  ) : (
                    preview.map((item, index) => (
                      <div key={index}>
                        <strong>
                          {item.event || "Evento sem identificação"} ·{" "}
                          {actions[item.action]}
                        </strong>
                        {item.errors.length ? (
                          <p role="alert">{item.errors.join(" ")}</p>
                        ) : "body" in item && item.body ? (
                          <pre>{JSON.stringify(item.body, null, 2)}</pre>
                        ) : (
                          <p>Este evento não altera vendas.</p>
                        )}
                      </div>
                    ))
                  )}
                </section>
              </>
            )}
            {tab === "events" && (
              <section className="wh-events">
                <div className="wh-section-heading">
                  <h2>Eventos de produção</h2>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void perform(() => loadDetails(selected.id))}
                  >
                    Atualizar histórico
                  </Button>
                </div>
                <p>
                  Os eventos usam a versão ativa no recebimento. Reprocessar
                  aplica a configuração ativa atual.
                </p>
                {!events.length && (
                  <p className="wh-empty">
                    Nenhum evento de produção recebido.
                  </p>
                )}
                {events.map((event) => (
                  <div className="wh-event" key={event.id}>
                    <div>
                      <strong>{statuses[event.status] ?? event.status}</strong>
                      <span>
                        {when(event.received_at)} · {event.cursor} pedido(s)
                      </span>
                      {event.error && <p>{event.error}</p>}
                      <small>Versão {event.version_id.slice(0, 8)}</small>
                    </div>
                    {["failed", "unsupported"].includes(event.status) && (
                      <Button
                        variant="outline"
                        disabled={
                          busy || !event.can_retry || !selected.active_version
                        }
                        onClick={() =>
                          void perform(async () => {
                            await apiRequest(
                              `/api/webhook-connections/${selected.id}/events/${event.id}/retry`,
                              { method: "POST" }
                            )
                            await loadDetails(selected.id)
                            onToast(
                              "Entrega enviada para reprocessamento.",
                              "success"
                            )
                          })
                        }
                      >
                        Reprocessar
                      </Button>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
          {tab !== "events" && (
            <div className="wh-save">
              <span>
                {snapshot !== saved || secret
                  ? "Alterações não salvas"
                  : "Rascunho salvo"}
              </span>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => void save(false)}
              >
                Salvar rascunho
              </Button>
              <Button
                disabled={
                  busy ||
                  ((selected.provider === "generic" ||
                    selected.provider === "cartpanda") &&
                    !selectedSample)
                }
                onClick={() => void save(true)}
              >
                {busy ? "Salvando…" : "Salvar e ativar"}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
