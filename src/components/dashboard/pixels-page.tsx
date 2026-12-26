import { Label } from "@/components/ui/label"
import { useConfirmation } from "@/hooks/use-confirmation"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import type { Notify } from "@/hooks/use-feedback"
import { apiRequest as request, jsonRequest as json } from "@/lib/api-client"
import { Checkbox } from "@/components/ui/checkbox"
import { pixelDraftSnapshot } from "@/lib/integration-drafts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
import { Badge } from "@/components/ui/badge"
import { Plus, ArrowLeft } from "lucide-react"
import { SiteCollection } from "./site-collection"
import { TrackingSelect } from "./tracking-controls"

type Pixel = {
  id: string
  name: string
  pixel_id: string
  enabled: number
  value_type: string
  ip_rule: string
  events_json: string
  last_received_at?: string | null
  test_code: string | null
}
type PageLink = {
  url: string
  match_type: "exact" | "prefix"
  pixel_id?: string
}
type ProductLink = {
  provider: string
  source_id: string
  product_id: string
  pixel_id?: string
  product_name?: string
}
type AdsetLink = {
  account_id: string
  adset_id: string
  pixel_id?: string
  adset_name?: string
  origin?: string
}
type Delivery = {
  id: string
  pixel_id: string
  name: string
  event_name: string
  status: string
  attempts: number
  last_error: string | null
  sent_at: string | null
}
type Registry = {
  pixels: Pixel[]
  deliveries: Delivery[]
  pages: PageLink[]
  products: ProductLink[]
  adsets: AdsetLink[]
  catalog: ProductLink[]
  adsetOptions: AdsetLink[]
}
const eventOptions = [
  "Purchase",
  "PageView",
  "ViewContent",
  "InitiateCheckout",
  "Lead",
  "AddToCart",
]
const emptyPixel = {
  id: "",
  name: "",
  pixelId: "",
  token: "",
  enabled: true,
  valueType: "net",
  ipRule: "fallback",
  events: ["Purchase", "PageView", "InitiateCheckout"],
  testCode: "",
  pages: [] as PageLink[],
  products: [] as ProductLink[],
  adsets: [] as AdsetLink[],
}
export function PixelsPage({
  demo,
  onToast,
}: {
  demo: boolean
  onToast: Notify
}) {
  const [pixelHistory, setPixelHistory] = useState<{
    received: {
      event_id: string
      type: string
      occurred_at: string
      url: string
    }[]
    deliveries: Delivery[]
  } | null>(null)
  const confirm = useConfirmation()
  const [data, setData] = useState<Registry | null>(null)
  const [pixel, setPixel] = useState(emptyPixel)
  const [open, setOpen] = useState(false)
  const [baseline, setBaseline] = useState(() => pixelDraftSnapshot(emptyPixel))
  const [refresh, setRefresh] = useState(0)
  const [collectionDirty, setCollectionDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [registryError, setRegistryError] = useState("")
  const [originsError, setOriginsError] = useState("")
  const [historyError, setHistoryError] = useState("")
  const [pixelError, setPixelError] = useState("")
  const [query, setQuery] = useState("")
  const [origins, setOrigins] = useState<
    { id: string; provider: string; name: string }[]
  >([])
  const pixelForm = useRef<HTMLFormElement>(null)
  const dirty = baseline !== pixelDraftSnapshot(pixel)
  useUnsavedChanges(open && dirty)
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    void request<Registry>("/api/pixels", { signal: controller.signal })
      .then((result) => {
        setData(result)
        setRegistryError("")
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setRegistryError(error.message)
      })
    void request<{ origins: typeof origins }>("/api/webhook-connections", {
      signal: controller.signal,
    })
      .then(({ origins }) => {
        setOrigins(origins)
        setOriginsError("")
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setOriginsError(error.message)
      })
    return () => controller.abort()
  }, [demo, refresh])
  useEffect(() => {
    if (open)
      pixelForm.current?.querySelector<HTMLInputElement>("#pixel-name")?.focus()
  }, [open])
  useEffect(() => {
    if (!open || !pixel.id) return
    const controller = new AbortController()
    void request<{
      received: {
        event_id: string
        type: string
        occurred_at: string
        url: string
      }[]
      deliveries: Delivery[]
    }>(`/api/pixels/${pixel.id}/events`, { signal: controller.signal })
      .then((history) => {
        setPixelHistory(history)
        setHistoryError("")
      })
      .catch((e) => {
        if (!controller.signal.aborted) setHistoryError(e.message)
      })
    return () => controller.abort()
  }, [open, pixel.id, refresh])
  function edit(p?: Pixel) {
    const draft = p
      ? {
          ...emptyPixel,
          id: p.id,
          name: p.name,
          pixelId: p.pixel_id,
          enabled: !!p.enabled,
          valueType: p.value_type,
          ipRule: p.ip_rule,
          events: JSON.parse(p.events_json) as string[],
          testCode: p.test_code ?? "",
          pages: data!.pages.filter((b) => b.pixel_id === p.id),
          products: data!.products.filter((b) => b.pixel_id === p.id),
          adsets: data!.adsets.filter((b) => b.pixel_id === p.id),
        }
      : emptyPixel
    setPixelHistory(null)
    setHistoryError("")
    setPixel(draft)
    setBaseline(pixelDraftSnapshot(draft))
    setPixelError("")
    setOpen(true)
  }
  async function close() {
    if (
      (dirty || collectionDirty) &&
      !(await confirm({
        title: "Descartar alterações do pixel?",
        description:
          "As edições do pixel e da coleta que você ainda não salvou serão perdidas.",
        action: "Descartar",
      }))
    )
      return
    setOpen(false)
    setPixel(emptyPixel)
  }
  async function mutate(path: string, options: RequestInit, message: string) {
    setBusy(true)
    setError("")
    try {
      await request(path, options)
      onToast(message, "success")
      setRefresh((v) => v + 1)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.")
      return false
    } finally {
      setBusy(false)
    }
  }
  async function savePixel(e: FormEvent) {
    e.preventDefault()
    if (!pixel.events.length) {
      setPixelError("Selecione pelo menos um evento.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const result = await request<{ id: string }>(
        "/api/pixels",
        json("PUT", { ...pixel, id: pixel.id || undefined })
      )
      const saved = { ...pixel, id: result.id, token: "" }
      setPixel(saved)
      setBaseline(pixelDraftSnapshot(saved))
      setRefresh((v) => v + 1)
      onToast("Pixel salvo.", "success")
      if (pixel.pages.length)
        requestAnimationFrame(() =>
          document
            .querySelector(".pixel-collection")
            ?.scrollIntoView({ block: "start", behavior: "smooth" })
        )
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível salvar o pixel."
      )
    } finally {
      setBusy(false)
    }
  }
  const deliveries = (
    pixelHistory?.deliveries ??
    data?.deliveries ??
    []
  ).filter((d) => d.pixel_id === pixel.id)
  const visiblePixels = (data?.pixels ?? []).filter((p) =>
    (p.name + " " + p.pixel_id).toLowerCase().includes(query.toLowerCase())
  )
  return (
    <div className="tracking-page">
      <div className="page-heading">
        <div>
          <h1>Pixels</h1>
          <p>Organize eventos e compras por produto ou nicho.</p>
        </div>
        {(open || !!data?.pixels.length) && (
          <div className="heading-actions">
            {open ? (
              <Button variant="outline" onClick={close} disabled={busy}>
                <ArrowLeft data-icon="inline-start" />
                Voltar à lista
              </Button>
            ) : (
              <Button onClick={() => edit()} disabled={busy}>
                <Plus data-icon="inline-start" />
                Adicionar pixel
              </Button>
            )}
          </div>
        )}
      </div>
      {(error || registryError) && (
        <Alert variant="destructive">
          <AlertDescription>{error || registryError}</AlertDescription>
          {!error && registryError && (
            <Button
              variant="outline"
              onClick={() => setRefresh((v) => v + 1)}
              disabled={busy}
            >
              Tentar novamente
            </Button>
          )}
        </Alert>
      )}
      {demo ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Pixels do seu workspace</EmptyTitle>
            <EmptyDescription>
              Entre para configurar pixels e acompanhar seus eventos.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : !data ? (
        <p role="status">
          {registryError
            ? "Pixels indisponíveis. Tente consultar novamente."
            : "Carregando pixels…"}
        </p>
      ) : !open ? (
        <>
          {data.pixels.length > 0 && (
            <Input
              aria-label="Buscar pixels"
              placeholder="Buscar por nome ou ID Meta"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {visiblePixels.length ? (
            <Table className="data-table" containerLabel="Lista de pixels">
              <TableHeader>
                <TableRow>
                  {[
                    "Pixel",
                    "Status",
                    "Páginas / produtos",
                    "Último envio",
                    "Ações",
                  ].map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiblePixels.map((p) => {
                  const count =
                    data.pages.filter((b) => b.pixel_id === p.id).length +
                    data.products.filter((b) => b.pixel_id === p.id).length
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <strong>{p.name}</strong>
                        <div className="muted">{p.pixel_id}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {!p.enabled
                            ? "Pausado"
                            : count
                              ? "Ativo"
                              : "Sem vínculos"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {count}
                        <div className="muted">
                          {p.enabled &&
                          data.products.some((b) => b.pixel_id === p.id)
                            ? "Compras via webhook configuradas"
                            : "Sem produto vinculado"}
                        </div>
                        <div className="muted">
                          {!p.enabled
                            ? "Pixel pausado"
                            : p.last_received_at
                              ? "Eventos do site recebidos"
                              : data.pages.some((b) => b.pixel_id === p.id)
                                ? "Verificar coleta do site"
                                : "Sem coleta do site"}
                        </div>
                      </TableCell>
                      <TableCell>
                        {data.deliveries.find((d) => d.pixel_id === p.id)
                          ?.status === "failed"
                          ? "Falha no envio"
                          : data.deliveries.find((d) => d.pixel_id === p.id)
                                ?.sent_at
                            ? new Date(
                                data.deliveries.find(
                                  (d) => d.pixel_id === p.id
                                )!.sent_at!
                              ).toLocaleString("pt-BR")
                            : "Sem envios"}
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" onClick={() => edit(p)}>
                          Abrir
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={async () => {
                            if (
                              await confirm({
                                title: `Arquivar ${p.name}?`,
                                description:
                                  "Os novos envios serão interrompidos. O histórico será preservado.",
                                action: "Arquivar",
                              })
                            )
                              void mutate(
                                `/api/pixels/${p.id}`,
                                { method: "DELETE" },
                                "Pixel arquivado."
                              )
                          }}
                        >
                          Arquivar
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {data.pixels.length
                    ? "Nenhum pixel encontrado"
                    : "Adicione seu primeiro pixel"}
                </EmptyTitle>
                <EmptyDescription>
                  {data.pixels.length
                    ? "Confira o nome ou o ID informado."
                    : "Vincule páginas e produtos para enviar cada evento ao pixel correto."}
                </EmptyDescription>
              </EmptyHeader>
              {data.pixels.length ? (
                <Button variant="outline" onClick={() => setQuery("")}>
                  Limpar busca
                </Button>
              ) : (
                <Button onClick={() => edit()}>Adicionar pixel</Button>
              )}
            </Empty>
          )}
        </>
      ) : (
        <form
          ref={pixelForm}
          onSubmit={savePixel}
          className="tracking-form"
          aria-busy={busy}
        >
          <fieldset disabled={busy} className="tracking-form-fields">
            <Tabs defaultValue="configuration" className="integration-tabs">
              <TabsList
                className="integration-tab-list"
                aria-label="Detalhes do pixel"
              >
                <TabsTrigger value="configuration">Configuração</TabsTrigger>
                <TabsTrigger value="bindings">Vínculos</TabsTrigger>
                <TabsTrigger value="events" disabled={!pixel.id}>
                  Eventos
                </TabsTrigger>
              </TabsList>
              <TabsContent value="configuration">
                <FieldGroup>
                  <div className="tracking-fields">
                    <Field>
                      <FieldLabel htmlFor="pixel-name">Nome</FieldLabel>
                      <Input
                        id="pixel-name"
                        value={pixel.name}
                        onChange={(e) =>
                          setPixel({ ...pixel, name: e.target.value })
                        }
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pixel-id">ID do pixel</FieldLabel>
                      <Input
                        id="pixel-id"
                        inputMode="numeric"
                        pattern="[0-9]{5,30}"
                        readOnly={Boolean(pixel.id)}
                        aria-describedby="pixel-id-hint"
                        value={pixel.pixelId}
                        onChange={(e) =>
                          setPixel({ ...pixel, pixelId: e.target.value })
                        }
                        required
                      />
                    </Field>
                  </div>
                  {pixel.id && (
                    <p id="pixel-id-hint" className="muted">
                      Para trocar o ID, adicione outro pixel. As entregas
                      existentes permanecem vinculadas ao pixel original.
                    </p>
                  )}
                  <Field>
                    <FieldLabel htmlFor="pixel-token">
                      Token de acesso CAPI{" "}
                      {pixel.id ? "(vazio mantém o atual)" : ""}
                    </FieldLabel>
                    <Input
                      id="pixel-token"
                      type="password"
                      autoComplete="new-password"
                      value={pixel.token}
                      onChange={(e) =>
                        setPixel({ ...pixel, token: e.target.value })
                      }
                      required={!pixel.id}
                    />
                  </Field>
                  <div className="tracking-fields">
                    <Field>
                      <FieldLabel htmlFor="pixel-value">
                        Valor da compra
                      </FieldLabel>
                      <TrackingSelect
                        id="pixel-value"
                        value={pixel.valueType}
                        onChange={(value) =>
                          setPixel({ ...pixel, valueType: value })
                        }
                        options={[
                          {
                            value: "net",
                            label: "Receita líquida/comissão",
                          },
                          { value: "gross", label: "Valor bruto" },
                          { value: "none", label: "Sem valor" },
                        ]}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="pixel-ip">
                        IP do visitante
                      </FieldLabel>
                      <TrackingSelect
                        id="pixel-ip"
                        value={pixel.ipRule}
                        onChange={(value) =>
                          setPixel({ ...pixel, ipRule: value })
                        }
                        options={[
                          { value: "fallback", label: "IPv6 ou IPv4" },
                          { value: "ipv6", label: "Somente IPv6" },
                          { value: "none", label: "Não enviar IP" },
                        ]}
                      />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="pixel-test">
                      Código de teste (opcional)
                    </FieldLabel>
                    <Input
                      id="pixel-test"
                      value={pixel.testCode}
                      onChange={(e) =>
                        setPixel({ ...pixel, testCode: e.target.value })
                      }
                    />
                  </Field>
                  <fieldset
                    className="tracking-events"
                    tabIndex={-1}
                    aria-describedby={
                      pixelError ? "pixel-events-error" : undefined
                    }
                  >
                    <legend>Eventos enviados</legend>
                    {eventOptions.map((event) => (
                      <Label key={event}>
                        <Checkbox
                          disabled={busy}
                          checked={pixel.events.includes(event)}
                          onCheckedChange={(checked) =>
                            setPixel({
                              ...pixel,
                              events: checked
                                ? [...pixel.events, event]
                                : pixel.events.filter((v) => v !== event),
                            })
                          }
                        />
                        {
                          (
                            {
                              Purchase: "Compra",
                              PageView: "Visualização de página",
                              ViewContent: "Visualização de conteúdo",
                              InitiateCheckout: "Início de checkout",
                              Lead: "Lead",
                              AddToCart: "Adição ao carrinho",
                            } as Record<string, string>
                          )[event]
                        }
                      </Label>
                    ))}
                  </fieldset>
                  {pixelError && (
                    <Alert id="pixel-events-error" variant="destructive">
                      <AlertDescription>{pixelError}</AlertDescription>
                    </Alert>
                  )}
                  <Label>
                    <Checkbox
                      disabled={busy}
                      checked={pixel.enabled}
                      onCheckedChange={(checked) =>
                        setPixel({ ...pixel, enabled: checked })
                      }
                    />{" "}
                    Pixel ativo
                  </Label>
                </FieldGroup>
                <p className="tracking-hint">
                  O script Selfmetric instala este pixel nas páginas vinculadas.
                  Remova instalações paralelas do mesmo ID para evitar disparos
                  duplicados.
                </p>
              </TabsContent>
              <TabsContent value="bindings">
                <FieldGroup>
                  <section className="tracking-setting-section">
                    <h3>Páginas</h3>
                    <p>
                      Informe a URL para autorizar o domínio automaticamente.
                      Cada página pertence a um pixel; a instalação aparece após
                      salvar.
                    </p>
                    {pixel.pages.map((b, i) => (
                      <div className="binding-row" key={i}>
                        <Field>
                          <FieldLabel htmlFor={`page-${i}`}>
                            URL da página
                          </FieldLabel>
                          <Input
                            id={`page-${i}`}
                            type="url"
                            required
                            value={b.url}
                            onChange={(e) =>
                              setPixel({
                                ...pixel,
                                pages: pixel.pages.map((v, j) =>
                                  j === i ? { ...v, url: e.target.value } : v
                                ),
                              })
                            }
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`match-${i}`}>
                            Abrangência
                          </FieldLabel>
                          <TrackingSelect
                            id={`match-${i}`}
                            value={b.match_type}
                            onChange={(v) =>
                              setPixel({
                                ...pixel,
                                pages: pixel.pages.map((b, j) =>
                                  i === j
                                    ? {
                                        ...b,
                                        match_type: v as "exact" | "prefix",
                                      }
                                    : b
                                ),
                              })
                            }
                            options={[
                              { value: "exact", label: "Só esta página" },
                              { value: "prefix", label: "Inclui subpáginas" },
                            ]}
                          />
                        </Field>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() =>
                            setPixel({
                              ...pixel,
                              pages: pixel.pages.filter((_, j) => j !== i),
                            })
                          }
                        >
                          Remover
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setPixel({
                          ...pixel,
                          pages: [
                            ...pixel.pages,
                            { url: "", match_type: "exact" },
                          ],
                        })
                      }
                    >
                      Vincular página
                    </Button>
                  </section>
                  <section className="tracking-setting-section">
                    <h3>Produtos</h3>
                    <p>
                      Selecione a origem do webhook e informe o ID do produto
                      fornecido pelo gateway.
                    </p>
                    {pixel.products.map((b, i) => (
                      <div className="binding-row" key={i}>
                        <Field>
                          <FieldLabel htmlFor={`origin-${i}`}>
                            Origem do webhook
                          </FieldLabel>
                          <TrackingSelect
                            id={`origin-${i}`}
                            value={b.source_id}
                            options={[
                              { value: "", label: "Selecione a origem" },
                              ...origins.map((o) => ({
                                value: o.id,
                                label: o.name,
                              })),
                            ]}
                            onChange={(v) =>
                              setPixel({
                                ...pixel,
                                products: pixel.products.map((b, j) =>
                                  i === j
                                    ? {
                                        ...b,
                                        source_id: v,
                                        provider:
                                          origins.find((o) => o.id === v)
                                            ?.provider ?? "generic",
                                      }
                                    : b
                                ),
                              })
                            }
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`product-${i}`}>
                            ID do produto
                          </FieldLabel>
                          <Input
                            id={`product-${i}`}
                            list="known-products"
                            required
                            value={b.product_id}
                            onChange={(e) =>
                              setPixel({
                                ...pixel,
                                products: pixel.products.map((b, j) =>
                                  j === i
                                    ? { ...b, product_id: e.target.value }
                                    : b
                                ),
                              })
                            }
                          />
                        </Field>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() =>
                            setPixel({
                              ...pixel,
                              products: pixel.products.filter(
                                (_, j) => j !== i
                              ),
                            })
                          }
                        >
                          Remover
                        </Button>
                      </div>
                    ))}
                    <datalist id="known-products">
                      {data.catalog.map((p, i) => (
                        <option key={i} value={p.product_id}>
                          {p.product_name}
                        </option>
                      ))}
                    </datalist>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!origins.length}
                      onClick={() =>
                        setPixel({
                          ...pixel,
                          products: [
                            ...pixel.products,
                            {
                              source_id: origins[0].id,
                              provider: origins[0].provider,
                              product_id: "",
                            },
                          ],
                        })
                      }
                    >
                      Vincular produto
                    </Button>
                    {originsError && (
                      <div className="report-notice" role="status">
                        <p>Não foi possível consultar as origens de venda.</p>
                        <Button
                          variant="outline"
                          type="button"
                          onClick={() => setRefresh((value) => value + 1)}
                        >
                          Tentar novamente
                        </Button>
                      </div>
                    )}
                    {!origins.length && !originsError && (
                      <p>Crie um webhook antes de vincular produtos.</p>
                    )}
                  </section>
                  <section className="tracking-setting-section">
                    <h3>Conjuntos de anúncios</h3>
                    <p>
                      Associações explícitas da Meta são detectadas na
                      sincronização. Vínculos manuais também classificam
                      métricas anteriores sem pixel, preservando os vínculos já
                      identificados.
                    </p>
                    {data.adsetOptions.map((a) => {
                      const key = a.account_id + "/" + a.adset_id
                      return (
                        <Label key={key} className="binding-checkbox">
                          <Checkbox
                            disabled={busy}
                            checked={pixel.adsets.some(
                              (b) =>
                                b.account_id === a.account_id &&
                                b.adset_id === a.adset_id
                            )}
                            onCheckedChange={(checked) =>
                              setPixel({
                                ...pixel,
                                adsets: checked
                                  ? [...pixel.adsets, a]
                                  : pixel.adsets.filter(
                                      (b) =>
                                        !(
                                          b.account_id === a.account_id &&
                                          b.adset_id === a.adset_id
                                        )
                                    ),
                              })
                            }
                          />
                          {a.adset_name || a.adset_id} · {a.account_id}
                        </Label>
                      )
                    })}
                    {!data.adsetOptions.length && (
                      <p>Os conjuntos aparecerão após atualizar os anúncios.</p>
                    )}
                  </section>
                </FieldGroup>
              </TabsContent>
              <TabsContent value="events">
                <h2>Eventos recebidos na página</h2>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRefresh((v) => v + 1)}
                >
                  Consultar eventos
                </Button>
                {historyError && (
                  <Alert variant="destructive" className="inline-error">
                    <AlertDescription>{historyError}</AlertDescription>
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => setRefresh((value) => value + 1)}
                    >
                      Tentar novamente
                    </Button>
                  </Alert>
                )}
                {pixelHistory?.received.length ? (
                  <Table className="data-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Evento</TableHead>
                        <TableHead>Recebido em</TableHead>
                        <TableHead>Página</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pixelHistory.received.map((e) => (
                        <TableRow key={e.event_id}>
                          <TableCell>
                            {(
                              {
                                page_view: "Visualização de página",
                                view_content: "Conteúdo",
                                initiate_checkout: "Início de checkout",
                                lead: "Lead",
                                add_to_cart: "Carrinho",
                              } as Record<string, string>
                            )[e.type] ?? e.type}
                          </TableCell>
                          <TableCell>
                            {new Date(e.occurred_at).toLocaleString("pt-BR")}
                          </TableCell>
                          <TableCell>{e.url}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <p>Nenhum evento de página recebido por este pixel.</p>
                )}
                <h2>Entregas CAPI</h2>
                <p>
                  Eventos deste pixel. Compras são enviadas somente após
                  aprovação.
                </p>
                {deliveries.length ? (
                  <Table className="data-table">
                    <TableHeader>
                      <TableRow>
                        {[
                          "Evento",
                          "Status",
                          "Tentativas",
                          "Detalhe",
                          "Ação",
                        ].map((h) => (
                          <TableHead key={h}>{h}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {deliveries.map((d) => (
                        <TableRow key={d.id}>
                          <TableCell>{d.event_name}</TableCell>
                          <TableCell>
                            {(
                              {
                                sent: "Enviado",
                                pending: "Na fila",
                                failed: "Falhou",
                              } as Record<string, string>
                            )[d.status] ?? d.status}
                          </TableCell>
                          <TableCell>{d.attempts}</TableCell>
                          <TableCell>{d.last_error ?? "—"}</TableCell>
                          <TableCell>
                            {d.status === "failed" && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={busy || !pixel.enabled}
                                onClick={() =>
                                  void mutate(
                                    "/api/pixels/retry",
                                    json("POST", {
                                      id: d.id,
                                      pixelId: pixel.id,
                                    }),
                                    "Evento reenfileirado."
                                  )
                                }
                              >
                                Reenviar
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>Nenhum evento recebido</EmptyTitle>
                      <EmptyDescription>
                        Salve os vínculos, instale o script e visite uma página
                        autorizada.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </TabsContent>
            </Tabs>
            <div className="heading-actions">
              <Button type="submit" disabled={busy || collectionDirty}>
                {busy ? "Salvando…" : "Salvar pixel"}
              </Button>
              <Button type="button" variant="outline" onClick={close}>
                Cancelar
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      {open && pixel.id && (
        <SiteCollection
          key={pixel.id}
          pixelId={pixel.id}
          demo={demo}
          onToast={onToast}
          revision={refresh}
          onDirtyChange={setCollectionDirty}
          hasUnsavedPixel={dirty}
        />
      )}
    </div>
  )
}
