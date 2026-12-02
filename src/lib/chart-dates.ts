import {
  type DateRange,
  daysBetween,
  dateRangeForDays,
} from "@/lib/dashboard-dates"

export function chartBoundary(
  range: DateRange,
  position: "start" | "middle" | "end"
) {
  const date = new Date(`${range.from}T00:00:00Z`)
  if (position === "end") date.setTime(Date.parse(`${range.to}T00:00:00Z`))
  if (position === "middle")
    date.setUTCDate(
      date.getUTCDate() + Math.floor((daysBetween(range) - 1) / 2)
    )
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(date)
}

export function isPeriodSelected(range: DateRange, days: number) {
  const preset = dateRangeForDays(days)
  return preset.from === range.from && preset.to === range.to
}
