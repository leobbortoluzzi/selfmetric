export const MAX_DATE_RANGE_DAYS = 120

const DAY_IN_MS = 86_400_000

export function isDateRangeWithinLimit(
  from: string,
  to: string,
  maxDays = MAX_DATE_RANGE_DAYS
) {
  if (
    !isIsoDate(from) ||
    !isIsoDate(to) ||
    !Number.isInteger(maxDays) ||
    maxDays < 1
  )
    return false
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)

  return (
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    end >= start &&
    (end - start) / DAY_IN_MS < maxDays
  )
}

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  )
}
