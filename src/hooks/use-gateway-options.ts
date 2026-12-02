import { useEffect, useState } from "react"
import { apiRequest } from "@/lib/api-client"
const defaults = [
  "Todos os gateways",
  "Hotmart",
  "Kiwify",
  "Kirvano",
  "Cakto",
  "Cartpanda",
  "Mundpay",
  "Genérico",
]
export function useGatewayOptions(demo: boolean) {
  const [options, setOptions] = useState(defaults)
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    void apiRequest<{ platforms: string[] }>("/api/gateway-options", {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted)
          setOptions([...new Set([...defaults, ...result.platforms])])
      })
      .catch(() => {
        /* Core platform options remain usable while offline. */
      })
    return () => controller.abort()
  }, [demo])
  return options.map((value) => ({ value, label: value }))
}
