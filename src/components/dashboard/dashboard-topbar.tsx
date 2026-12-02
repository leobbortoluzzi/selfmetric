import { Menu, Bell, RefreshCw } from "lucide-react"
import { Popover } from "@/components/dashboard/popover"
import { syncStatusLabel, formatActivityDate } from "@/lib/formatters"

import type { DashboardController } from "@/hooks/use-dashboard-controller"

export function DashboardTopbar({
  setMobileNavOpen,
  mobileNavOpen,
  dashboardLoading,
  dashboardError,
  accountsError,
  dataReady,
  recentActivity,
  authState,
  requestSync,
  syncing,
}: Pick<
  DashboardController,
  | "setMobileNavOpen"
  | "mobileNavOpen"
  | "authState"
  | "recentActivity"
  | "dashboardLoading"
  | "dashboardError"
  | "accountsError"
  | "dataReady"
  | "requestSync"
  | "syncing"
>) {
  const latestRun = recentActivity[0]
  const lastCompleted = recentActivity.find((run) => run.status === "completed")
  return (
    <header className="topbar">
      <div className="topbar-start">
        <button
          className="icon-button mobile-menu"
          id="mobile-menu-trigger"
          aria-label="Abrir menu"
          aria-controls="dashboard-sidebar"
          aria-expanded={mobileNavOpen}
          onClick={() => setMobileNavOpen(true)}
        >
          <Menu size={19} />
        </button>
        <span className="topbar-context">Painel de análise</span>
        <span className="topbar-brand" aria-hidden="true">
          selfmetric.
        </span>
      </div>
      <div className="topbar-actions">
        <div className="live-status">
          <span />{" "}
          {authState === "demo"
            ? "Demonstração"
            : dashboardLoading
              ? "Consultando dados…"
              : dashboardError || accountsError
                ? "Falha na consulta"
                : recentActivity.some((run) =>
                      ["queued", "running"].includes(run.status)
                    )
                  ? "Sincronização em andamento"
                  : latestRun &&
                      ["failed", "partial"].includes(latestRun.status)
                    ? "Fontes exigem atenção"
                    : lastCompleted?.completed_at
                      ? `Última sincronização: ${formatActivityDate(lastCompleted.completed_at)}`
                      : dataReady
                        ? "Consulta concluída · sincronização não verificada"
                        : "Fontes não verificadas"}
        </div>
        {authState === "authenticated" && (
          <button
            type="button"
            className="icon-button refresh-ads-button"
            disabled={syncing}
            onClick={requestSync}
            aria-label={syncing ? "Atualizando anúncios" : "Atualizar anúncios"}
            title={syncing ? "Atualizando anúncios" : "Atualizar anúncios"}
            aria-busy={syncing}
          >
            <RefreshCw
              size={18}
              className={syncing ? "spin" : ""}
              aria-hidden="true"
            />
          </button>
        )}
        <Popover
          label="Atividade recente"
          trigger={
            <>
              <Bell size={18} />
              {recentActivity.some((run) =>
                ["queued", "running", "partial", "failed"].includes(run.status)
              ) && <i />}
            </>
          }
          triggerClassName="icon-button notification-button"
          panelClassName="activity-menu"
        >
          {() => (
            <div className="activity-feed">
              <div className="popover-heading">
                <strong>Atividade recente</strong>
                <span>{recentActivity.length}</span>
              </div>
              {recentActivity.length ? (
                recentActivity.map((run) => (
                  <article className="activity-item" key={run.id}>
                    <span className={`activity-state ${run.status}`} />
                    <div>
                      <strong>Atualização de anúncios</strong>
                      <span>{syncStatusLabel(run.status)}</span>
                      <small>
                        {formatActivityDate(run.completed_at ?? run.created_at)}
                      </small>
                      {run.error_message && (
                        <small className="activity-error">
                          {run.error_message}
                        </small>
                      )}
                    </div>
                  </article>
                ))
              ) : (
                <p className="popover-empty">
                  Nenhuma sincronização registrada neste workspace.
                </p>
              )}
            </div>
          )}
        </Popover>
      </div>
    </header>
  )
}
