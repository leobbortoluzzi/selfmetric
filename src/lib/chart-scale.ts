import type { ChartMode } from "@/lib/dashboard-types"

export const chartSeries = [
  { key: "revenue", mode: "Receita", label: "Receita líquida" },
  { key: "spend", mode: "Investimento", label: "Investimento" },
] as const

export type DailyPoint = {
  label: string
  date?: string
  spend: number
  revenue: number
}

export function chartScale(data: DailyPoint[], mode: ChartMode) {
  const series = chartSeries.filter(
    (item) => mode === "Comparar" || item.mode === mode
  )
  const values = series.flatMap(({ key }) => data.map((point) => point[key]))
  const min = Math.min(...values, 0)
  const max = Math.max(...values, 1)
  const targetStep = (max - min) / 4
  const unit = 10 ** Math.floor(Math.log10(targetStep))
  const step =
    ([1, 2, 2.5, 5, 10].find((factor) => factor * unit >= targetStep) ?? 10) *
    unit
  const firstTick = Math.floor(min / step)
  const lastTick = Math.ceil(max / step)
  const ticks = Array.from(
    { length: lastTick - firstTick + 1 },
    (_, i) => (lastTick - i) * step
  )
  const getY = (value: number) =>
    (lastTick - value / step) / (lastTick - firstTick)
  return { series, ticks, getY }
}
