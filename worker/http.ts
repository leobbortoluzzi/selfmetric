import type { WorkerContext } from "./types"
import { type Level } from "./types"
import {
  isIsoDate,
  isDateRangeWithinLimit,
  MAX_DATE_RANGE_DAYS,
} from "../src/lib/date-range"

export function hasSameOrigin(context: WorkerContext) {
  const origin = context.req.header("Origin")
  return !origin || origin === new URL(context.req.url).origin
}

export function parseLevel(value: string | undefined): Level {
  if (value === "adset" || value === "ad") return value
  return "campaign"
}

export function parseGateway(value: string | undefined) {
  return value?.trim().slice(0, 80) || null
}

export { isIsoDate as isDate }

export function readReportScope(context: WorkerContext, report: string) {
  const from = context.req.query("from") ?? ""
  const to = context.req.query("to") ?? ""
  if (!isIsoDate(from) || !isIsoDate(to) || from > to)
    return { error: "Informe datas válidas em from e to." }
  if (!isDateRangeWithinLimit(from, to))
    return {
      error: `${report} aceita intervalos de até ${MAX_DATE_RANGE_DAYS} dias.`,
    }

  const accountIds = (context.req.queries("accountIds") ?? [])
    .flatMap((entry) => entry.split(","))
    .filter(Boolean)
  if (accountIds.length > 100)
    return { error: "O filtro aceita até 100 contas." }

  return {
    from,
    to,
    accountIds: [...new Set(accountIds)],
    gateway: parseGateway(context.req.query("gateway")),
    product: context.req.query("product")?.slice(0, 150) ?? "",
  }
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Erro desconhecido."
}
