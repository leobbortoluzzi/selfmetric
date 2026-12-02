import type { DateRange } from "@/lib/dashboard-dates"
import type { Gateway } from "@/lib/dashboard-types"

export function reportParams(
  { from, to }: DateRange,
  accountId: string,
  gateway?: Gateway,
  product?: string
) {
  const params = new URLSearchParams({ from, to })
  if (accountId !== "all") params.set("accountIds", accountId)
  if (gateway && gateway !== "Todos os gateways")
    params.set(
      "gateway",
      gateway === "Genérico" ? "generic" : gateway.toLowerCase()
    )
  if (product && product !== "Todos os produtos") params.set("product", product)
  return params
}
