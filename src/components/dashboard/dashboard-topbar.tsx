import { SheetTrigger } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { pageContext } from "@/lib/navigation"
import {
  Menu,
  Bell,
  RefreshCw,
  ChevronRight,
  CircleHelp,
  LogOut,
} from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  PopoverTitle,
} from "@/components/ui/popover"
import { syncStatusLabel, formatActivityDate } from "@/lib/formatters"

import type { DashboardController } from "@/hooks/use-dashboard-controller"

export function DashboardTopbar({
  page,
  setHelpOpen,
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
  | "page"
  | "setHelpOpen"
  | "authState"
  | "recentActivity"
  | "dashboardLoading"
  | "dashboardError"
  | "accountsError"
  | "dataReady"
  | "requestSync"
  | "syncing"
>) {
  const context = pageContext(page)
  const latestRun = recentActivity[0]
  const lastCompleted = recentActivity.find((run) => run.status === "completed")
  return (
    <header className="topbar">
      <div className="topbar-start">
        <SheetTrigger
          aria-label="Abrir menu"
          id="mobile-menu-trigger"
          render={
            <Button
              variant="ghost"
              size="icon"
              className="icon-button mobile-menu"
            />
          }
        >
          <Menu size={19} />
        </SheetTrigger>
        <span className="topbar-context">
          {context.section} <ChevronRight size={14} aria-hidden="true" />{" "}
          <strong>{context.title}</strong>
        </span>
        <span className="topbar-brand" aria-hidden="true">
          selfmetric.
        </span>
      </div>
      <div className="topbar-actions">
        {authState === "demo" ? (
          <a
            className="demo-link"
            href={window.location.pathname}
            title="Sair da demonstração e abrir o workspace"
            aria-label="Sair da demonstração e abrir o workspace"
          >
            Demonstração <LogOut size={14} aria-hidden="true" />
          </a>
        ) : (
          <div className="live-status" role="status">
            <span />
            {dashboardLoading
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
        )}
        {authState === "authenticated" && (
          <Button
            variant="ghost"
            size="icon"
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
          </Button>
        )}
        {authState === "authenticated" && (
          <Popover>
            <PopoverTrigger
              aria-label="Atividade recente"
              className="icon-button notification-button"
            >
              <Bell size={18} />
              {recentActivity.some((run) =>
                ["queued", "running", "partial", "failed"].includes(run.status)
              ) && <i />}
            </PopoverTrigger>
            <PopoverContent align="end" className="activity-menu">
              <div className="popover-heading">
                <PopoverTitle>Atividade recente</PopoverTitle>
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
            </PopoverContent>
          </Popover>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="icon-button"
          type="button"
          title="Guia de configuração"
          aria-label="Guia de configuração"
          aria-haspopup="dialog"
          onClick={() => setHelpOpen(true)}
        >
          <CircleHelp size={19} aria-hidden="true" />
        </Button>
      </div>
    </header>
  )
}
