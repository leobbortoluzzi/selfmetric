import { useLayoutEffect, useRef } from "react"
import {
  Webhook,
  ScanLine,
  Footprints,
  X,
  LayoutDashboard,
  Megaphone,
  Filter,
  ShoppingBag,
  ShieldCheck,
  Plus,
  MoreHorizontal,
  Settings2,
  Plug,
  LogOut,
  UserRound,
} from "lucide-react"
import { Popover } from "@/components/dashboard/popover"

import type { Page } from "@/lib/dashboard-types"
import type { DashboardController } from "@/hooks/use-dashboard-controller"

const navigation: Array<{
  label: string
  links: Array<{ page: Page; label: string; Icon: typeof LayoutDashboard }>
}> = [
  {
    label: "Desempenho",
    links: [
      { page: "overview", label: "Visão geral", Icon: LayoutDashboard },
      { page: "campaigns", label: "Campanhas", Icon: Megaphone },
      { page: "funnel", label: "Funil", Icon: Filter },
      { page: "sales", label: "Vendas", Icon: ShoppingBag },
    ],
  },
  {
    label: "Rastreamento",
    links: [
      { page: "pixels", label: "Pixels", Icon: ScanLine },
      { page: "visits", label: "Visitas", Icon: Footprints },
    ],
  },
  {
    label: "Configurações",
    links: [
      { page: "meta-ads", label: "Meta Ads", Icon: Plug },
      { page: "webhooks", label: "Webhooks", Icon: Webhook },
      { page: "security", label: "Segurança", Icon: ShieldCheck },
    ],
  },
]

export function DashboardSidebar({
  mobileNavOpen,
  setMobileNavOpen,
  page,
  pageUrl,
  navigate,
  connectAccount,
  adAccountList,
  accountsError,
  accountsLoading,
  retryData,
  accountFilter,
  updateAccountFilter,
  authState,
  logOut,
}: Pick<
  DashboardController,
  | "mobileNavOpen"
  | "setMobileNavOpen"
  | "page"
  | "pageUrl"
  | "navigate"
  | "connectAccount"
  | "adAccountList"
  | "accountsError"
  | "accountsLoading"
  | "retryData"
  | "accountFilter"
  | "updateAccountFilter"
  | "authState"
  | "logOut"
>) {
  const sidebarRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!mobileNavOpen) return
    const sidebar = sidebarRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const returnFocus = document.getElementById("mobile-menu-trigger")
    const focusFrame = window.requestAnimationFrame(() => {
      sidebar?.querySelector<HTMLButtonElement>(".sidebar-close")?.focus()
    })
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (event.defaultPrevented) return
        event.preventDefault()
        setMobileNavOpen(false)
      }
      if (event.key === "Tab") {
        const controls = Array.from(
          sidebar?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), a[href], input:not(:disabled)"
          ) ?? []
        ).filter((element) => element.getClientRects().length)
        const first = controls[0],
          last = controls.at(-1)
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    const desktop = window.matchMedia("(width > 833px)")
    function handleViewportChange(event: MediaQueryListEvent) {
      if (event.matches) setMobileNavOpen(false)
    }
    desktop.addEventListener("change", handleViewportChange)
    window.addEventListener("keydown", handleKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.cancelAnimationFrame(focusFrame)
      desktop.removeEventListener("change", handleViewportChange)
      window.removeEventListener("keydown", handleKey)
      window.requestAnimationFrame(() => {
        const active = document.activeElement
        if (active === document.body || sidebar?.contains(active))
          returnFocus?.focus({ preventScroll: true })
      })
    }
  }, [mobileNavOpen, setMobileNavOpen])
  return (
    <aside
      ref={sidebarRef}
      id="dashboard-sidebar"
      role={mobileNavOpen ? "dialog" : undefined}
      aria-modal={mobileNavOpen || undefined}
      aria-label={mobileNavOpen ? "Menu do workspace" : undefined}
      className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}
    >
      <div className="brand-lockup">
        <div className="brand-mark">
          <img src="/selfmetric.svg" alt="" width="32" height="32" />
        </div>
        <span>
          selfmetric<span className="brand-period">.</span>
        </span>
        <button
          className="icon-button sidebar-close"
          aria-label="Fechar menu"
          onClick={() => setMobileNavOpen(false)}
        >
          <X size={18} />
        </button>
      </div>

      <div className="sidebar-scroll">
        <nav className="main-nav" aria-label="Navegação principal">
          {navigation.map(({ label, links }) => (
            <div className="nav-group" key={label}>
              <p className="nav-caption">{label}</p>
              {links.map(({ page: destination, label, Icon }) => (
                <a
                  key={destination}
                  href={pageUrl(destination)}
                  className="nav-item"
                  aria-current={page === destination ? "page" : undefined}
                  onClick={(event) => {
                    if (
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return
                    event.preventDefault()
                    navigate(destination)
                  }}
                >
                  <Icon size={17} strokeWidth={1.65} aria-hidden="true" />
                  <span>{label}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="nav-caption accounts-caption">
          Contas de anúncio
          <button
            aria-label="Adicionar conta"
            onClick={connectAccount}
            title="Conectar uma conta Meta"
            type="button"
          >
            <Plus size={15} />
          </button>
        </div>
        <div className="account-list">
          {adAccountList.length > 0 && (
            <button
              className={`account-nav-item ${accountFilter === "all" ? "selected" : ""}`}
              onClick={() => updateAccountFilter("all")}
              aria-pressed={accountFilter === "all"}
            >
              Todas as contas
            </button>
          )}
          {adAccountList.map((account) => (
            <button
              className={`account-nav-item ${accountFilter === account.id ? "selected" : ""}`}
              key={account.id}
              aria-pressed={accountFilter === account.id}
              onClick={() => {
                updateAccountFilter(account.id)
              }}
            >
              <span className="account-avatar">{account.initials}</span>
              <span>{account.name}</span>
            </button>
          ))}
          {authState === "authenticated" && !adAccountList.length && (
            <div className="account-list-empty">
              <span role="status">
                {accountsError
                  ? "Não foi possível consultar as contas."
                  : accountsLoading
                    ? "Consultando contas…"
                    : "Nenhuma conta conectada"}
              </span>
              {accountsError && (
                <button
                  type="button"
                  className="account-retry"
                  onClick={retryData}
                >
                  Tentar novamente
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="sidebar-bottom">
        <Popover
          label="Administrador, menu da conta"
          trigger={
            <>
              <span className="profile-avatar" aria-hidden="true">
                <UserRound size={15} />
              </span>
              <span className="profile-copy">
                <strong>Administrador</strong>
              </span>
              <MoreHorizontal size={19} />
            </>
          }
          triggerClassName="profile-button"
          panelClassName="profile-menu"
        >
          {(close) => (
            <div className="popover-actions">
              <strong>Conta administrativa</strong>
              <button
                onClick={() => {
                  close()
                  navigate("security")
                }}
                type="button"
              >
                <Settings2 size={15} /> Alterar senha
              </button>
              <button
                onClick={() => {
                  close()
                  void logOut()
                }}
                type="button"
              >
                <LogOut size={15} /> Sair do dashboard
              </button>
            </div>
          )}
        </Popover>
      </div>
    </aside>
  )
}
