export function readToastFromUrl() {
  if (typeof window === "undefined") return ""
  const params = new URLSearchParams(window.location.search)
  const integrationError = params.get("integration_error")
  if (integrationError) return integrationError
  if (params.get("integration") === "meta") {
    return `Meta conectada • ${params.get("accounts") ?? "0"} contas importadas.`
  }
  return ""
}
