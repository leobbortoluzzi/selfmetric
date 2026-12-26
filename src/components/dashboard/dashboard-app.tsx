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
import { ConfirmationProvider } from "./confirmation-provider"
import { Button } from "@/components/ui/button"
import { Sheet } from "@/components/ui/sheet"
import { DashboardSidebar } from "./dashboard-sidebar"

type DashboardProps = {
  authState: "authenticated" | "demo"
  onLogOut: () => void
}

export default function DashboardApp(props: DashboardProps) {
  return (
    <ConfirmationProvider>
      <DashboardWorkspace {...props} />
    </ConfirmationProvider>
  )
}

function DashboardWorkspace({ authState, onLogOut }: DashboardProps) {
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
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <a className="skip-link" href="#main-content">
              Ir para o conteúdo
            </a>
            <DashboardSidebar {...controller} />

            <div className="main-column">
              <DashboardTopbar {...controller} />

              <DashboardContent {...controller} />
            </div>
          </Sheet>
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
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Fechar aviso"
                  onClick={() => setToast("")}
                >
                  <X size={15} />
                </Button>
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
