import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
} from "framer-motion"
import { X, Check, CircleAlert, Info } from "lucide-react"
import { HelpGuide } from "@/components/dashboard/help-guide"
import { SaleDetails } from "@/components/dashboard/sale-details"
import { useDashboardController } from "@/hooks/use-dashboard-controller"
import { DashboardContent } from "./dashboard-content"
import { DashboardTopbar } from "./dashboard-topbar"
import { DashboardSidebar } from "./dashboard-sidebar"

export default function DashboardApp({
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
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      <LazyMotion features={domAnimation} strict>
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
            <m.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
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

          <AnimatePresence>
            {toast && (
              <m.div
                key={toast}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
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
              </m.div>
            )}
          </AnimatePresence>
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
      </LazyMotion>
    </MotionConfig>
  )
}
