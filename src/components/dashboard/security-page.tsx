import { InstallationHealthPanel } from "./installation-health-panel"
import type { Notify } from "@/hooks/use-feedback"
import { apiRequest } from "@/lib/api-client"
import { useState, useRef, type FormEvent } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function SecurityPage({
  demo,
  onToast,
}: {
  demo: boolean
  onToast: Notify
}) {
  const confirmPasswordRef = useRef<HTMLInputElement>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || demo) return
    setError("")
    if (newPassword !== confirmPassword) {
      setError("As novas senhas não coincidem.")
      confirmPasswordRef.current?.focus()
      return
    }
    setSaving(true)
    try {
      await apiRequest<{
        error?: string
      }>(
        "/api/auth/password",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword,
            newPassword,
            confirmPassword,
          }),
        },
        "Não foi possível alterar a senha."
      )
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      onToast("Senha alterada. Sua sessão atual foi mantida.", "success")
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Não foi possível alterar a senha."
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Segurança</h1>
          <p>Gerencie sua senha de acesso e confira a instalação.</p>
        </div>
      </div>
      <InstallationHealthPanel demo={demo} />
      <Card className="settings-panel security-settings" id="account-security">
        <CardHeader>
          <CardTitle>Alterar senha</CardTitle>
          <CardDescription>
            {demo
              ? "Entre no workspace para alterar sua senha."
              : "Confirme sua senha atual para escolher uma nova senha."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!demo && (
            <form onSubmit={changePassword} onChange={() => setError("")}>
              <FieldGroup>
                <Field data-disabled={saving}>
                  <FieldLabel htmlFor="current-password">
                    Senha atual
                  </FieldLabel>
                  <Input
                    id="current-password"
                    name="currentPassword"
                    autoComplete="current-password"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    required
                    disabled={saving}
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </Field>
                <Field data-disabled={saving}>
                  <FieldLabel htmlFor="new-password">Nova senha</FieldLabel>
                  <Input
                    id="new-password"
                    name="newPassword"
                    autoComplete="new-password"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    required
                    aria-describedby="new-password-help"
                    disabled={saving}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  <FieldDescription id="new-password-help">
                    Use de 12 a 128 caracteres.
                  </FieldDescription>
                </Field>
                <Field data-disabled={saving}>
                  <FieldLabel htmlFor="confirm-password">
                    Confirmar nova senha
                  </FieldLabel>
                  <Input
                    id="confirm-password"
                    name="confirmPassword"
                    ref={confirmPasswordRef}
                    aria-invalid={
                      Boolean(error) && newPassword !== confirmPassword
                    }
                    aria-describedby={error ? "security-error" : undefined}
                    autoComplete="new-password"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    required
                    disabled={saving}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </Field>
                {error && (
                  <Alert id="security-error" variant="destructive" role="alert">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                <div className="settings-actions">
                  <Button type="submit" disabled={saving} size="lg">
                    {saving ? "Alterando…" : "Alterar senha"}
                  </Button>
                </div>
              </FieldGroup>
            </form>
          )}
        </CardContent>
      </Card>
    </>
  )
}
