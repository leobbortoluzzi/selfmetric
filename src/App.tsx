import { lazy, Suspense } from "react"
import { RefreshCw } from "lucide-react"
import { useAuthSession } from "@/hooks/use-auth-session"
import { LoginPage, SetupPage } from "@/components/dashboard/auth-pages"
import { PageErrorBoundary } from "@/components/dashboard/page-error-boundary"

const DashboardApp = lazy(() => import("@/components/dashboard/dashboard-app"))

function Loading() {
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
}

export default function App() {
  const { authState, sessionExpired, enterWorkspace, logOut } = useAuthSession()
  if (authState === "checking") return <Loading />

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

  return (
    <PageErrorBoundary>
      <Suspense fallback={<Loading />}>
        <DashboardApp authState={authState} onLogOut={logOut} />
      </Suspense>
    </PageErrorBoundary>
  )
}
