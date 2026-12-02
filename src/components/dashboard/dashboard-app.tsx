import { useAuthSession } from "@/hooks/use-auth-session"
import { RefreshCw, X, Check, CircleAlert, Info } from "lucide-react"
import { LoginPage, SetupPage } from "@/components/dashboard/auth-pages"
import { HelpGuide } from "@/components/dashboard/help-guide"
import { SaleDetails } from "@/components/dashboard/sale-details"
import { useDashboardController } from "@/hooks/use-dashboard-controller"
import { DashboardContent } from "./dashboard-content"
import { DashboardTopbar } from "./dashboard-topbar"
import { DashboardSidebar } from "./dashboard-sidebar"

export function DashboardApp() {
  const { authState, sessionExpired, enterWorkspace, logOut } = useAuthSession()
  if (authState === "checking")
    return (
      <div className="auth-screen">
        <div className="auth-loading" role="status">
          <span className="brand-mark">
            <img src="/selfmetric.svg" alt="" width="32" height="32" />
          </span>
          <span>Carregando seu workspace…</span>
        </div>
      </div>
    )

  if (authState === "required")
    return (
      <LoginPage onLoggedIn={enterWorkspace} sessionExpired={sessionExpired} />
    )

  if (authState === "setup" || authState === "setup-locked")
    return (
      <SetupPage
        available={authState === "setup"}
        onAccountCreated={enterWorkspace}
      />
    )

  if (authState === "error")
    return (
      <main className="auth-screen">
        <section className="login-card" role="alert">
          <div className="login-brand">
            <span className="brand-mark">
              <img src="/selfmetric.svg" alt="" width="32" height="32" />
            </span>
            <span>
              selfmetric<span className="brand-period">.</span>
            </span>
          </div>
          <h1>Não foi possível verificar seu acesso.</h1>
          <p>
            Tente novamente em instantes. Se o problema continuar, peça ao
            responsável pelo workspace para verificar a configuração do acesso.
          </p>
          <button
            className="button button-primary"
            onClick={() => window.location.reload()}
            type="button"
          >
            Tentar novamente
            <RefreshCw size={15} />
          </button>
        </section>
      </main>
    )

  return <Workspace authState={authState} onLogOut={logOut} />
}

function Workspace({
  authState,
  onLogOut,
}: {
  authState: "authenticated" | "demo"
  onLogOut: () => void
}) {
  const controller = useDashboardController(authState, onLogOut)
  const {
    mobileNavOpen,
    setMobileNavOpen,
    toast,
    toastKind,
    setToast,
    helpOpen,
    setHelpOpen,
    openIntegrations,
    selectedSale,
    setSelectedSale,
  } = controller
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main-content"
        inert={mobileNavOpen || undefined}
      >
        Ir para o conteúdo
      </a>
      <DashboardSidebar {...controller} />

      {mobileNavOpen && (
        <button
          className="sidebar-scrim"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <div className="main-column" inert={mobileNavOpen || undefined}>
        <DashboardTopbar {...controller} />

        <DashboardContent {...controller} />
      </div>

      {toast && (
        <div
          className={`toast-message toast-${toastKind}`}
          role={toastKind === "error" ? "alert" : "status"}
        >
          <span>
            {toastKind === "success" ? (
              <Check size={16} />
            ) : toastKind === "error" ? (
              <CircleAlert size={16} />
            ) : (
              <Info size={16} />
            )}
          </span>
          {toast}
          <button aria-label="Fechar aviso" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {helpOpen && (
        <HelpGuide
          onClose={() => setHelpOpen(false)}
          onOpenIntegrations={openIntegrations}
        />
      )}
      {selectedSale && (
        <SaleDetails
          sale={selectedSale}
          onClose={() => setSelectedSale(null)}
          onToast={setToast}
        />
      )}
    </div>
  )
}
