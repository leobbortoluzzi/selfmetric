import type { FunnelMetrics } from "@/lib/dashboard-types"
import type { DateRange } from "@/lib/dashboard-dates"
import { reportParams } from "@/lib/report-params"
import { useReportQuery } from "@/hooks/use-report-query"

function readFunnel(result: { funnel?: FunnelMetrics }) {
  if (!result.funnel)
    throw new Error("O servidor não retornou os dados do funil.")
  return result.funnel
}

export function useFunnelData({
  enabled,
  pixelFilter,
  mode,
  dateRange,
  accountFilter,
  dataRefresh,
}: {
  enabled: boolean
  pixelFilter: string
  mode: "meta" | "all"
  dateRange: DateRange
  accountFilter: string
  dataRefresh: number
}) {
  const params = reportParams(
    dateRange,
    mode === "meta" ? accountFilter : "all"
  )
  params.set("mode", mode)
  if (pixelFilter !== "all") params.set("pixelId", pixelFilter)

  const result = useReportQuery(
    enabled ? `/api/funnel?${params}` : null,
    dataRefresh,
    "Não foi possível carregar o funil.",
    readFunnel
  )
  return {
    liveFunnel: result.status === "ready" ? result.data : null,
    funnelLoading: result.status === "loading",
    funnelError: result.status === "error" ? result.error : "",
  }
}
