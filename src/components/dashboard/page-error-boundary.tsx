import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Component, type ReactNode } from "react"

export class PageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Alert variant="destructive" className="inline-error">
        <AlertDescription>Não foi possível abrir esta página.</AlertDescription>
        <Button
          type="button"
          variant="outline"
          onClick={() => window.location.reload()}
        >
          Recarregar página
        </Button>
      </Alert>
    )
  }
}
