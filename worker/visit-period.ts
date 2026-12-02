// The workspace calendar follows Brasília; persisted timestamps stay in UTC.
export function visitPeriod(from: string, to: string) {
  return [
    new Date(`${from}T00:00:00-03:00`).toISOString(),
    new Date(`${to}T23:59:59.999-03:00`).toISOString(),
  ] as const
}
