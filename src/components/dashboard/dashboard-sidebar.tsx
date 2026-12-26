import { m } from "framer-motion"
import { navigation } from "@/lib/navigation"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import {
  X,
  Plus,
  MoreHorizontal,
  Settings2,
  LogOut,
  UserRound,
} from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  PopoverTitle,
  PopoverClose,
} from "@/components/ui/popover"

import type { DashboardController } from "@/hooks/use-dashboard-controller"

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
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 833px)").matches
  )
  useEffect(() => {
    const media = window.matchMedia("(max-width: 833px)")
    function resize() {
      setMobile(media.matches)
      if (!media.matches) setMobileNavOpen(false)
    }
    media.addEventListener("change", resize)
    return () => media.removeEventListener("change", resize)
  }, [setMobileNavOpen])

  function selectAccount(id: string) {
    updateAccountFilter(id)
    setMobileNavOpen(false)
  }
  const content = (
    <>
      <div className="brand-lockup">
        <div className="brand-mark">
          <img src="/selfmetric.svg" alt="" width="32" height="32" />
        </div>
        <span>
          selfmetric<span className="brand-period">.</span>
        </span>
        {mobile && (
          <SheetClose
            aria-label="Fechar menu"
            render={
              <Button
                size="icon"
                variant="ghost"
                className="icon-button sidebar-close"
              />
            }
          >
            <X size={18} />
          </SheetClose>
        )}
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
                  {page === destination && (
                    <m.span
                      className="nav-marker"
                      aria-hidden="true"
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                    />
                  )}
                </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="nav-caption accounts-caption">
          Contas de anúncio
          <Button
            variant="ghost"
            size="icon"
            aria-label="Adicionar conta"
            onClick={connectAccount}
            title="Conectar uma conta Meta"
            type="button"
          >
            <Plus size={15} />
          </Button>
        </div>
        <div className="account-list">
          {adAccountList.length > 0 && (
            <Button
              variant="ghost"
              size="plain"
              className={`account-nav-item ${accountFilter === "all" ? "selected" : ""}`}
              onClick={() => selectAccount("all")}
              aria-pressed={accountFilter === "all"}
            >
              Todas as contas
            </Button>
          )}
          {adAccountList.map((account) => (
            <Button
              variant="ghost"
              size="plain"
              className={`account-nav-item ${accountFilter === account.id ? "selected" : ""}`}
              key={account.id}
              aria-pressed={accountFilter === account.id}
              onClick={() => selectAccount(account.id)}
            >
              <span className="account-avatar">{account.initials}</span>
              <span>{account.name}</span>
            </Button>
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
                <Button
                  variant="link"
                  size="plain"
                  type="button"
                  className="account-retry"
                  onClick={retryData}
                >
                  Tentar novamente
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="sidebar-bottom">
        {authState === "demo" ? (
          <a className="demo-exit" href={window.location.pathname}>
            <LogOut size={17} aria-hidden="true" /> Sair da demonstração
          </a>
        ) : (
          <Popover modal={mobileNavOpen ? "trap-focus" : false}>
            <PopoverTrigger
              className="profile-button"
              aria-label="Administrador, menu da conta"
            >
              <span className="profile-avatar" aria-hidden="true">
                <UserRound size={15} />
              </span>
              <span className="profile-copy">
                <strong>Administrador</strong>
              </span>
              <MoreHorizontal size={19} />
            </PopoverTrigger>
            <PopoverContent align="start" side="top" className="profile-menu">
              <PopoverTitle>Conta administrativa</PopoverTitle>
              <PopoverClose onClick={() => navigate("security")}>
                <Settings2 size={15} /> Alterar senha
              </PopoverClose>
              <PopoverClose onClick={() => void logOut()}>
                <LogOut size={15} /> Sair do dashboard
              </PopoverClose>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </>
  )
  if (!mobile)
    return (
      <aside className="sidebar" id="dashboard-sidebar">
        {content}
      </aside>
    )

  return (
    <SheetContent
      side="left"
      className="sidebar sidebar-open"
      showCloseButton={false}
    >
      <SheetTitle className="sr-only">Menu do workspace</SheetTitle>
      {content}
    </SheetContent>
  )
}
