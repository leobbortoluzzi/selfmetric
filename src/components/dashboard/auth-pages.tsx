import { Alert, AlertDescription } from "@/components/ui/alert"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { apiRequest } from "@/lib/api-client"
import { useRef, useState, type FormEvent } from "react"
import { ArrowRight, BadgeCheck } from "lucide-react"

function AuthBrand() {
  return (
    <div className="login-brand">
      <img src="/selfmetric.svg" alt="" width="32" height="32" />
      <span>
        selfmetric<span className="brand-period">.</span>
      </span>
    </div>
  )
}

export function SetupPage({
  available,
  onAccountCreated,
}: {
  available: boolean
  onAccountCreated: () => void
}) {
  const confirmation = useRef<HTMLInputElement>(null)
  const [setupKey, setSetupKey] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    if (password !== confirmPassword) {
      setError("As senhas não coincidem.")
      confirmation.current?.focus()
      return
    }
    setSubmitting(true)
    try {
      await apiRequest<{
        error?: string
      }>(
        "/api/auth/setup",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ setupKey, password, confirmPassword }),
        },
        "Não foi possível criar a conta."
      )
      setPassword("")
      setConfirmPassword("")
      setSetupKey("")
      onAccountCreated()
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível criar a conta."
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (!available)
    return (
      <main className="auth-screen">
        <section className="login-card">
          <AuthBrand />
          <h1>Ative seu workspace</h1>
          <p>
            Defina o segredo <code>WORKSPACE_SETUP_KEY</code> no Worker (ou no
            arquivo <code>.dev.vars</code> no ambiente local). Depois,
            recarregue a página para criar a conta administrativa.
          </p>
          <Button
            variant="outline"
            type="button"
            onClick={() => window.location.reload()}
          >
            Verificar configuração
          </Button>
        </section>
      </main>
    )

  return (
    <main className="auth-screen">
      <form
        className="login-card"
        onSubmit={submit}
        onChange={() => setError("")}
      >
        <AuthBrand />
        <h1>Configure seu acesso</h1>
        <p>
          Use a chave da instalação para criar a senha de administrador do
          painel.
        </p>
        <Field>
          <FieldLabel htmlFor="setup-key">Chave de instalação</FieldLabel>
          <Input
            id="setup-key"
            type="password"
            name="setupKey"
            aria-describedby="setup-key-hint"
            autoComplete="off"
            minLength={64}
            maxLength={64}
            value={setupKey}
            onChange={(event) => {
              setSetupKey(event.target.value.trim())
            }}
            required
          />
          <FieldDescription className="login-field-hint" id="setup-key-hint">
            Use os 64 caracteres do segredo configurado na instalação.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="setup-password">Senha</FieldLabel>
          <Input
            id="setup-password"
            aria-describedby="setup-password-hint"
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <FieldDescription
            className="login-field-hint"
            id="setup-password-hint"
          >
            Use pelo menos 12 caracteres.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="confirm-password">Confirmar senha</FieldLabel>
          <Input
            id="confirm-password"
            type="password"
            name="confirmPassword"
            ref={confirmation}
            aria-invalid={Boolean(error) && password !== confirmPassword}
            aria-describedby={error ? "auth-error" : undefined}
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </Field>
        {error && (
          <Alert id="auth-error" variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Criando acesso…" : "Criar conta e continuar"}
          <ArrowRight size={15} />
        </Button>
        <span className="login-security">
          <BadgeCheck size={13} /> Acesso exclusivo do administrador
        </span>
      </form>
    </main>
  )
}

export function LoginPage({
  onLoggedIn,
  sessionExpired,
}: {
  onLoggedIn: () => void
  sessionExpired: boolean
}) {
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError("")
    try {
      await apiRequest<{
        error?: string
      }>(
        "/api/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        },
        "Não foi possível entrar."
      )
      setPassword("")
      onLoggedIn()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível entrar."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-screen">
      <form
        className="login-card"
        onSubmit={submit}
        onChange={() => setError("")}
      >
        <AuthBrand />
        <h1>Entre no painel</h1>
        <p>Digite sua senha para acessar os dados de campanhas e vendas.</p>
        {sessionExpired && (
          <p role="status">
            Sua sessão expirou. Entre novamente para continuar.
          </p>
        )}
        <Field>
          <FieldLabel htmlFor="password">Senha do painel</FieldLabel>
          <Input
            id="password"
            type="password"
            name="password"
            autoComplete="current-password"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "auth-error" : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </Field>
        {error && (
          <Alert id="auth-error" variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Verificando…" : "Entrar"}
          <ArrowRight size={15} />
        </Button>
        <span className="login-security">
          <BadgeCheck size={13} /> Acesso protegido por sessão privada
        </span>
      </form>
    </main>
  )
}
