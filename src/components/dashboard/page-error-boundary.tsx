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
      <section className="report-notice" role="alert">
        <p>Não foi possível abrir esta página.</p>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => window.location.reload()}
        >
          Recarregar página
        </button>
      </section>
    )
  }
}
