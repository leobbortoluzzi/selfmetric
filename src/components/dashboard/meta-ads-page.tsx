import { Label } from "@/components/ui/label"
import { useConfirmation } from "@/hooks/use-confirmation"
import { useEffect, useState, type FormEvent } from "react"
import { Plus, ArrowLeft } from "lucide-react"
import type { Notify } from "@/hooks/use-feedback"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { metaDraftSnapshot } from "@/lib/integration-drafts"
import { apiRequest, jsonRequest, ApiError } from "@/lib/api-client"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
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
import { Badge } from "@/components/ui/badge"
type Account = { id: string; name: string }
type Connection = {
  id: string
  name: string
  status: string
  checked_at: string
  last_error: string | null
  accounts_json: string
}
type Registry = {
  connections: Connection[]
  accounts: (Account & { meta_connection_id: string })[]
}
const empty = { id: "", name: "", token: "", accountIds: [] as string[] }
export function MetaAdsPage({
  onToast,
  demo,
}: {
  onToast: Notify
  demo: boolean
}) {
  const confirm = useConfirmation()
  const [data, setData] = useState<Registry | null>(null),
    [form, setForm] = useState(empty),
    [available, setAvailable] = useState<Account[]>([]),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [registryError, setRegistryError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [baseline, setBaseline] = useState(() => metaDraftSnapshot(empty)),
    [validatedToken, setValidatedToken] = useState("")
  const dirty = baseline !== metaDraftSnapshot(form)
  useUnsavedChanges(open && dirty)
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    void apiRequest<Registry>("/api/meta-connections", {
      signal: controller.signal,
    })
      .then((result) => {
        setData(result)
        setRegistryError("")
      })
      .catch((e) => {
        if (!controller.signal.aborted) setRegistryError(e.message)
      })
    return () => controller.abort()
  }, [demo, refresh])
  function edit(c?: Connection) {
    const draft = c
      ? {
          id: c.id,
          name: c.name,
          token: "",
          accountIds: data!.accounts
            .filter((a) => a.meta_connection_id === c.id)
            .map((a) => a.id),
        }
      : empty
    setForm(draft)
    setAvailable(c ? JSON.parse(c.accounts_json) : [])
    setBaseline(metaDraftSnapshot(draft))
    setValidatedToken("")
    setOpen(true)
    setError("")
  }
  async function close() {
    if (
      dirty &&
      !(await confirm({
        title: "Descartar alterações da conexão?",
        description:
          "As edições feitas desde o último salvamento serão perdidas.",
        action: "Descartar",
      }))
    )
      return
    setOpen(false)
    setForm(empty)
    setError("")
  }
  async function validate() {
    setBusy(true)
    setError("")
    try {
      const result = await apiRequest<{ accounts: Account[] }>(
        "/api/meta-connections/validate",
        jsonRequest("POST", { token: form.token })
      )
      setAvailable(result.accounts)
      setValidatedToken(form.token)
      setForm({
        ...form,
        accountIds: form.accountIds.filter((id) =>
          result.accounts.some((a) => a.id === id)
        ),
      })
      onToast(
        "Token validado. Selecione as contas para sincronizar.",
        "success"
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao validar.")
    } finally {
      setBusy(false)
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError("")
    const body = { ...form, id: form.id || undefined }
    try {
      try {
        await apiRequest("/api/meta-connections", jsonRequest("PUT", body))
      } catch (e) {
        if (
          e instanceof ApiError &&
          e.status === 409 &&
          (await confirm({
            title: "Transferir contas?",
            description:
              "Uma das contas está em outra conexão. As contas selecionadas passarão a usar este token.",
            action: "Transferir",
          }))
        )
          await apiRequest(
            "/api/meta-connections",
            jsonRequest("PUT", { ...body, transfer: true })
          )
        else throw e
      }
      setForm(empty)
      setValidatedToken("")
      setOpen(false)
      setRefresh((v) => v + 1)
      window.dispatchEvent(new Event("meta-connections-changed"))
      onToast("Conexão Meta salva.", "success")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.")
    } finally {
      setBusy(false)
    }
  }
  async function remove(c: Connection) {
    if (
      !(await confirm({
        title: `Remover ${c.name}?`,
        description:
          "As contas deixarão de sincronizar. As métricas e vendas serão preservadas.",
        action: "Remover",
      }))
    )
      return
    setBusy(true)
    try {
      await apiRequest(`/api/meta-connections/${c.id}`, { method: "DELETE" })
      setRefresh((v) => v + 1)
      window.dispatchEvent(new Event("meta-connections-changed"))
      onToast("Conexão removida.", "success")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível remover.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="tracking-page">
      <div className="page-heading">
        <div>
          <h1>Meta Ads</h1>
          <p>
            Conecte contas de anúncios usando tokens com permissão de leitura.
          </p>
        </div>
        {(open || !!data?.connections.length) && (
          <div className="heading-actions">
            {open ? (
              <Button variant="outline" onClick={close} disabled={busy}>
                <ArrowLeft data-icon="inline-start" />
                Voltar à lista
              </Button>
            ) : (
              <Button onClick={() => edit()} disabled={busy}>
                <Plus data-icon="inline-start" />
                Adicionar conexão
              </Button>
            )}
          </div>
        )}
      </div>
      {(error || registryError) && (
        <Alert variant="destructive">
          <AlertDescription>{error || registryError}</AlertDescription>
          {!error && registryError && (
            <Button variant="outline" onClick={() => setRefresh((v) => v + 1)}>
              Tentar novamente
            </Button>
          )}
        </Alert>
      )}
      {demo ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Conecte suas contas Meta</EmptyTitle>
            <EmptyDescription>
              Entre no workspace para configurar um token e selecionar suas
              contas.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : !data ? (
        <p role="status">
          {registryError
            ? "Conexões indisponíveis. Tente consultar novamente."
            : "Carregando conexões…"}
        </p>
      ) : open ? (
        <form
          onChange={() => setError("")}
          onSubmit={save}
          className="tracking-form"
        >
          <fieldset disabled={busy} className="tracking-form-fields">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="meta-name">Nome da conexão</FieldLabel>
                <Input
                  id="meta-name"
                  autoFocus
                  required
                  maxLength={100}
                  value={form.name}
                  placeholder="Negócio principal"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="meta-token">
                  Token de acesso {form.id ? "(vazio mantém o atual)" : ""}
                </FieldLabel>
                <Input
                  id="meta-token"
                  type="password"
                  autoComplete="new-password"
                  required={!form.id}
                  maxLength={2000}
                  value={form.token}
                  onChange={(e) => setForm({ ...form, token: e.target.value })}
                />
                <p className="tracking-hint">
                  Use um token de usuário ou usuário de sistema com ads_read e
                  acesso às contas desejadas. O token CAPI é configurado
                  separadamente em Pixels.
                </p>
              </Field>
              <Button
                type="button"
                variant="outline"
                disabled={!form.token || busy}
                onClick={() => void validate()}
              >
                {busy ? "Validando…" : "Validar token e buscar contas"}
              </Button>
              <fieldset className="tracking-events">
                <legend>Contas para sincronizar</legend>
                {available.map((a) => (
                  <Label key={a.id}>
                    <Checkbox
                      disabled={busy}
                      checked={form.accountIds.includes(a.id)}
                      onCheckedChange={(checked) =>
                        setForm({
                          ...form,
                          accountIds: checked
                            ? [...form.accountIds, a.id]
                            : form.accountIds.filter((id) => id !== a.id),
                        })
                      }
                    />
                    {a.name} · {a.id}
                  </Label>
                ))}
                {!available.length && (
                  <p>Valide o token para consultar as contas disponíveis.</p>
                )}
              </fieldset>
              <div className="heading-actions">
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    (!form.id &&
                      (!validatedToken || validatedToken !== form.token))
                  }
                >
                  {busy ? "Salvando…" : "Salvar conexão"}
                </Button>
                <Button type="button" variant="outline" onClick={close}>
                  Cancelar
                </Button>
              </div>
            </FieldGroup>
          </fieldset>
        </form>
      ) : data.connections.length ? (
        <Table className="data-table">
          <TableHeader>
            <TableRow>
              {["Conexão", "Contas", "Status", "Última validação", "Ações"].map(
                (h) => (
                  <TableHead key={h}>{h}</TableHead>
                )
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.connections.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <strong>{c.name}</strong>
                  {c.last_error && <p>{c.last_error}</p>}
                </TableCell>
                <TableCell>
                  {
                    data.accounts.filter((a) => a.meta_connection_id === c.id)
                      .length
                  }
                </TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {c.status === "active" ? "Validado" : "Requer atenção"}
                  </Badge>
                </TableCell>
                <TableCell>
                  {new Date(c.checked_at).toLocaleString("pt-BR")}
                </TableCell>
                <TableCell>
                  <Button variant="outline" onClick={() => edit(c)}>
                    Abrir
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void remove(c)}
                  >
                    Remover
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Adicione sua primeira conexão</EmptyTitle>
            <EmptyDescription>
              Dê um nome ao token e escolha as contas que ele sincronizará.
            </EmptyDescription>
          </EmptyHeader>
          <Button onClick={() => edit()}>Adicionar conexão</Button>
        </Empty>
      )}
    </div>
  )
}
