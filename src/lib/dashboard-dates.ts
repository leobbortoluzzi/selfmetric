export type DateRange = { from: string; to: string }

export function daysBetween(range: DateRange) {
  const from = Date.parse(`${range.from}T00:00:00Z`)
  const to = Date.parse(`${range.to}T00:00:00Z`)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 1
  return Math.floor((to - from) / 86_400_000) + 1
}

export function formatRange(range: DateRange) {
  return `${formatDate(range.from)} – ${formatDate(range.to)}`
}

export function dateRangeForDays(days: number): DateRange {
  const parts = workspaceDate.formatToParts()
  const year = parts.find(({ type }) => type === "year")?.value
  const month = parts.find(({ type }) => type === "month")?.value
  const day = parts.find(({ type }) => type === "day")?.value
  const to = `${year}-${month}-${day}`
  const start = new Date(`${to}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - days + 1)
  return { from: start.toISOString().slice(0, 10), to }
}

const workspaceDate = new Intl.DateTimeFormat("pt-BR", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "America/Sao_Paulo",
})

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) return "—"
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(date)
}
