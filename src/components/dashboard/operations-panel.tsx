import { RefreshCw } from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"

export function OperationsPanel({
  id,
  title,
  description,
  refreshing,
  onRefresh,
  children,
}: {
  id: string
  title: string
  description: string
  refreshing: boolean
  onRefresh?: () => void
  children: ReactNode
}) {
  return (
    <section
      id={id}
      className="operations-panel"
      aria-labelledby={`${id}-title`}
    >
      <header className="operations-header">
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          <p>{description}</p>
        </div>
        {onRefresh && (
          <Button
            type="button"
            variant="outline"
            aria-disabled={refreshing}
            onClick={() => !refreshing && onRefresh()}
          >
            <RefreshCw size={16} aria-hidden="true" /> Atualizar
          </Button>
        )}
      </header>
      {children}
    </section>
  )
}
