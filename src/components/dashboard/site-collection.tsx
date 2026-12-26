import { Label } from "@/components/ui/label"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { useEffect, useState, type FormEvent } from "react"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import type { Notify } from "@/hooks/use-feedback"
import { apiRequest as request, jsonRequest as json } from "@/lib/api-client"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { TrackingSelect } from "./tracking-controls"
import { Copy } from "lucide-react"
type Rule = { type: string; value: string }
type Settings = {
  enabled: boolean
  domains: string[]
  checkoutDomains: string[]
  windowDays: number
  model: string
  rules: Record<string, Rule>
  autoSync: boolean
}
type Collection = {
  enabled: boolean
  pages: { url: string; authorized: boolean; last_received_at: string | null }[]
}
export function SiteCollection({
  pixelId,
  demo,
  onToast,
  revision,
  hasUnsavedPixel,
  onDirtyChange,
}: {
  pixelId: string
  demo: boolean
  onToast: Notify
  revision: number
  hasUnsavedPixel: boolean
  onDirtyChange: (dirty: boolean) => void
}) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [collection, setCollection] = useState<Collection | null>(null)
  const [domainText, setDomainText] = useState("")
  const [checkoutText, setCheckoutText] = useState("")
  const [savedSettings, setSavedSettings] = useState("")
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState("")
  const [feedback, setFeedback] = useState("")
  const snapshot = settings
    ? JSON.stringify({
        ...settings,
        domains: domainText
          .split(/[\n,]/)
          .map((v) => v.trim())
          .filter(Boolean),
        checkoutDomains: checkoutText
          .split(/[\n,]/)
          .map((v) => v.trim())
          .filter(Boolean),
      })
    : ""
  const dirty = Boolean(savedSettings && snapshot !== savedSettings)
  useUnsavedChanges(dirty)
  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    void Promise.all([
      request<Settings>("/api/tracking/settings", {
        signal: controller.signal,
      }),
      request<Collection>(`/api/pixels/${pixelId}/collection`, {
        signal: controller.signal,
      }),
    ])
      .then(([s, c]) => {
        if (controller.signal.aborted) return
        setSettings(s)
        setSavedSettings(JSON.stringify(s))
        setDomainText(s.domains.join("\n"))
        setCheckoutText(s.checkoutDomains.join("\n"))
        setCollection(c)
        setError("")
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [demo, pixelId, revision, reload])
  async function verify() {
    setChecking(true)
    setError("")
    try {
      const c = await request<Collection>(`/api/pixels/${pixelId}/collection`)
      setCollection(c)
      setFeedback(
        !c.enabled
          ? "A coleta ou o pixel está pausado. Ative a coleta nas configurações avançadas e confirme que o pixel está ativo."
          : c.pages.every((p) => p.authorized && p.last_received_at) &&
              c.pages.length
            ? "Recebimento confirmado nas páginas vinculadas nos últimos 7 dias."
            : "Ainda há páginas sem eventos recentes. Abra cada página com o script instalado e verifique novamente."
      )
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível verificar a instalação."
      )
    } finally {
      setChecking(false)
    }
  }
  async function saveSettings(e: FormEvent) {
    e.preventDefault()
    if (!settings) return
    setBusy(true)
    setError("")
    try {
      await request("/api/tracking/settings", json("PUT", JSON.parse(snapshot)))
      setSavedSettings(snapshot)
      onToast("Configurações de coleta salvas.", "success")
      await verify()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.")
    } finally {
      setBusy(false)
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      onToast("Copiado.", "success")
    } catch {
      setError("Não foi possível copiar.")
    }
  }
  const script = `<script src="${window.location.origin}/t.js" defer></script>`
  const utm =
    "utm_source={{site_source_name}}&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}"
  const active = Boolean(
    collection?.enabled &&
    collection.pages.length &&
    collection.pages.every((p) => p.authorized && p.last_received_at)
  )
  return (
    <section className="pixel-collection" aria-label="Coleta do site">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
          {!collection && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setReload((v) => v + 1)}
            >
              Tentar novamente
            </Button>
          )}
        </Alert>
      )}
      {!collection && !error && (
        <p role="status">Consultando coleta do site…</p>
      )}
      {hasUnsavedPixel && (
        <p className="tracking-hint">
          Salve as alterações do pixel para verificar as páginas atuais.
        </p>
      )}
      {collection && (
        <>
          {!collection.pages.length ? (
            <p className="tracking-hint">
              Para acompanhar visitas, vincule uma página e salve o pixel.
              Compras por webhook não exigem o script no site.
            </p>
          ) : (
            <>
              <Collapsible
                className="tracking-advanced collection-installation"
                key={String(active)}
                defaultOpen={!active}
              >
                <CollapsibleTrigger>
                  {active ? "Coleta ativa" : "Instale no seu site"}
                  <span>
                    {active
                      ? "Ver instalação"
                      : !collection.enabled
                        ? "Coleta pausada"
                        : "Instalação única"}
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <p className="tracking-hint">
                    Cole este script uma vez no site, antes de fechar a tag
                    head. Ele coleta as visitas e instala o pixel Meta nas
                    páginas vinculadas. Cadastrar a URL não instala o script.
                  </p>
                  <pre className="tracking-code">{script}</pre>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void copy(script)}
                  >
                    <Copy data-icon="inline-start" />
                    Copiar script
                  </Button>
                  <p className="tracking-hint">
                    Se já instalou o script Selfmetric neste site, apenas
                    vincule as novas páginas. Evite instalar o mesmo pixel Meta
                    duas vezes.
                  </p>
                </CollapsibleContent>
              </Collapsible>
              <ul className="collection-pages">
                {collection.pages.map((p) => (
                  <li key={p.url}>
                    <span>{p.url}</span>
                    <span>
                      {!p.authorized
                        ? "Domínio não autorizado"
                        : !collection.enabled
                          ? "Pausada"
                          : p.last_received_at
                            ? "Recebendo eventos"
                            : "Aguardando primeira visita"}
                      {p.last_received_at && (
                        <small>
                          Última visita:{" "}
                          {new Date(p.last_received_at).toLocaleString(
                            "pt-BR",
                            { timeZone: "America/Sao_Paulo" }
                          )}
                        </small>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                disabled={checking || busy || dirty || hasUnsavedPixel}
                onClick={() => void verify()}
              >
                {checking ? "Verificando…" : "Verificar instalação"}
              </Button>
              {feedback && (
                <p role="status" className="tracking-hint">
                  {feedback}
                </p>
              )}
            </>
          )}
        </>
      )}
      {settings && (
        <Collapsible className="tracking-advanced">
          <CollapsibleTrigger>
            Configurações avançadas<span>Todos os pixels</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="tracking-hint">
              Estas opções são compartilhadas pelo workspace. Domínios das
              páginas são autorizados ao salvar os vínculos. Ajuste os domínios
              de checkout para encaminhar o identificador da visita.
            </p>
            {dirty && (
              <p role="status" className="unsaved-note">
                Alterações de coleta não salvas. Salve este formulário antes de
                editar o pixel.
              </p>
            )}
            <form
              onSubmit={saveSettings}
              className="tracking-form"
              aria-busy={busy}
            >
              <fieldset
                disabled={busy || hasUnsavedPixel}
                className="tracking-form-fields"
              >
                <FieldGroup>
                  <Label>
                    <Checkbox
                      disabled={busy || hasUnsavedPixel}
                      checked={settings.enabled}
                      onCheckedChange={(checked) =>
                        setSettings({
                          ...settings,
                          enabled: checked,
                        })
                      }
                    />{" "}
                    Ativar coleta própria
                  </Label>
                  <section
                    className="tracking-setting-section"
                    aria-labelledby="tracking-domain-title"
                  >
                    <h3 id="tracking-domain-title">Páginas e checkout</h3>
                    <p className="tracking-hint">
                      Informe apenas os domínios, um por linha, sem caminhos ou
                      parâmetros.
                    </p>
                    <div className="tracking-fields">
                      <Field>
                        <FieldLabel htmlFor="tracking-domains">
                          Páginas de vendas
                        </FieldLabel>
                        <Textarea
                          id="tracking-domains"
                          value={domainText}
                          onChange={(e) => setDomainText(e.target.value)}
                          placeholder="vendas.exemplo.com"
                          name="domains"
                          spellCheck={false}
                          autoComplete="off"
                          rows={3}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="checkout-domains">
                          Checkout que recebe os parâmetros
                        </FieldLabel>
                        <Textarea
                          id="checkout-domains"
                          value={checkoutText}
                          onChange={(e) => setCheckoutText(e.target.value)}
                          placeholder="pay.exemplo.com"
                          name="checkoutDomains"
                          spellCheck={false}
                          autoComplete="off"
                          rows={3}
                        />
                      </Field>
                    </div>
                  </section>
                  <section
                    className="tracking-setting-section"
                    aria-labelledby="tracking-attribution-title"
                  >
                    <h3 id="tracking-attribution-title">
                      Recuperação da origem
                    </h3>
                    <p className="tracking-hint">
                      Escolha qual clique será associado à compra e por quanto
                      tempo ele será considerado.
                    </p>
                    <div className="tracking-fields">
                      <Field>
                        <FieldLabel htmlFor="tracking-window">
                          Janela de atribuição (dias)
                        </FieldLabel>
                        <Input
                          id="tracking-window"
                          required
                          type="number"
                          min={1}
                          max={90}
                          value={settings.windowDays}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              windowDays: Number(e.target.value),
                            })
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="tracking-model">Modelo</FieldLabel>
                        <TrackingSelect
                          id="tracking-model"
                          value={settings.model}
                          onChange={(value) =>
                            setSettings({ ...settings, model: value })
                          }
                          options={[
                            { value: "last", label: "Último clique" },
                            { value: "first", label: "Primeiro clique" },
                          ]}
                        />
                      </Field>
                    </div>
                  </section>
                  <Collapsible className="tracking-advanced">
                    <CollapsibleTrigger>
                      Detecção de eventos e sincronização automática
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <section
                        className="tracking-setting-section"
                        aria-labelledby="tracking-events-title"
                      >
                        <h3 id="tracking-events-title">Detecção de eventos</h3>
                        <p className="tracking-hint">
                          Deixe o valor vazio para desativar a detecção
                          automática daquele evento.
                        </p>
                        {[
                          ["initiate_checkout", "Início de checkout"],
                          ["lead", "Lead"],
                          ["add_to_cart", "Adicionar ao carrinho"],
                        ].map(([key, label]) => (
                          <div className="tracking-fields" key={key}>
                            <Field>
                              <FieldLabel htmlFor={`rule-type-${key}`}>
                                {label}: detectar por
                              </FieldLabel>
                              <TrackingSelect
                                id={`rule-type-${key}`}
                                value={settings.rules[key]?.type ?? "text"}
                                onChange={(value) =>
                                  setSettings({
                                    ...settings,
                                    rules: {
                                      ...settings.rules,
                                      [key]: {
                                        type: value,
                                        value: settings.rules[key]?.value ?? "",
                                      },
                                    },
                                  })
                                }
                                options={[
                                  { value: "text", label: "Texto do botão" },
                                  { value: "css", label: "Seletor CSS" },
                                  { value: "url", label: "Trecho da URL" },
                                ]}
                              />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`rule-${key}`}>
                                Texto, seletor ou URL
                              </FieldLabel>
                              <Input
                                id={`rule-${key}`}
                                value={settings.rules[key]?.value ?? ""}
                                onChange={(e) => {
                                  const rules = { ...settings.rules }
                                  if (e.target.value)
                                    rules[key] = {
                                      type: rules[key]?.type ?? "text",
                                      value: e.target.value,
                                    }
                                  else delete rules[key]
                                  setSettings({ ...settings, rules })
                                }}
                              />
                            </Field>
                          </div>
                        ))}
                      </section>
                      <section
                        className="tracking-setting-section"
                        aria-labelledby="tracking-sync-title"
                      >
                        <h3 id="tracking-sync-title">
                          Sincronização de anúncios
                        </h3>
                        <Label>
                          <Checkbox
                            disabled={busy || hasUnsavedPixel}
                            checked={settings.autoSync}
                            onCheckedChange={(checked) =>
                              setSettings({
                                ...settings,
                                autoSync: checked,
                              })
                            }
                          />{" "}
                          Atualizar Meta automaticamente a cada 15 minutos
                          (últimos 3 dias)
                        </Label>
                      </section>
                    </CollapsibleContent>
                  </Collapsible>
                  <div className="settings-actions">
                    <Button type="submit" disabled={busy}>
                      {busy ? "Salvando…" : "Salvar configurações"}
                    </Button>
                  </div>
                </FieldGroup>
              </fieldset>
            </form>
            <Collapsible className="tracking-advanced">
              <CollapsibleTrigger>
                Parâmetros dos anúncios Meta
              </CollapsibleTrigger>
              <CollapsibleContent>
                <p className="tracking-hint">
                  Cole nos parâmetros de URL dos anúncios para identificar
                  campanha, conjunto e anúncio.
                </p>
                <pre className="tracking-code">{utm}</pre>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copy(utm)}
                >
                  Copiar parâmetros
                </Button>
              </CollapsibleContent>
            </Collapsible>
            <p className="tracking-hint">
              Para vincular compras às visitas, o webhook precisa devolver o
              identificador rt_vid em um campo mapeado.
            </p>
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  )
}
