import { useState, type PointerEvent } from "react"
import { compactCurrency, preciseCurrency } from "@/lib/formatters"

type DailyPoint = {
  label: string
  date?: string
  spend: number
  revenue: number
}

const plotWidth = 1000
const plotHeight = 240

export function PerformanceChart({
  mode,
  data,
}: {
  mode: "Receita" | "Investimento"
  data: DailyPoint[]
}) {
  const [pointerIndex, setPointerIndex] = useState<number | null>(null)
  const [keyboardIndex, setKeyboardIndex] = useState(0)
  const [focused, setFocused] = useState(false)

  if (!data.length) {
    return (
      <p className="chart-empty" role="status">
        Não há dados diários para o período selecionado.
      </p>
    )
  }

  const revenue = mode === "Receita"
  const label = revenue ? "Receita líquida" : mode
  const values = data.map((point) => (revenue ? point.revenue : point.spend))
  const last = values.length - 1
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
  const getX = (index: number) => (last ? index / last : 0.5)
  const getY = (value: number) =>
    (lastTick - value / step) / (lastTick - firstTick)
  const line = values
    .map(
      (value, index) =>
        `${index ? "L" : "M"}${(getX(index) * plotWidth).toFixed(2)},${(getY(value) * plotHeight).toFixed(2)}`
    )
    .join(" ")
  const baseline = getY(0) * plotHeight
  const activeIndex = pointerIndex ?? (focused ? keyboardIndex : null)
  const active =
    activeIndex === null ? (last === 0 ? 0 : null) : Math.min(activeIndex, last)
  const selected = Math.min(keyboardIndex, last)

  function inspectPoint(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const position = (event.clientX - rect.left) / rect.width
    setPointerIndex(Math.min(last, Math.max(0, Math.round(position * last))))
  }

  return (
    <div className="chart-frame">
      <div className="chart-axis-values" aria-hidden="true">
        {ticks.map((value) => (
          <span key={value} style={{ top: `${getY(value) * 100}%` }}>
            {compactCurrency.format(value)}
          </span>
        ))}
      </div>
      <div
        className="chart-plot"
        onPointerMove={inspectPoint}
        onPointerDown={inspectPoint}
        onPointerLeave={() => setPointerIndex(null)}
        onPointerCancel={() => setPointerIndex(null)}
      >
        <svg
          className="performance-chart"
          viewBox={`0 0 ${plotWidth} ${plotHeight}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {ticks.map((value) => {
            const y = getY(value) * plotHeight
            return (
              <line
                key={value}
                x1="0"
                x2={plotWidth}
                y1={y}
                y2={y}
                className="chart-gridline"
              />
            )
          })}
          {last > 0 && (
            <>
              <path
                d={`${line} L${plotWidth},${baseline} L0,${baseline} Z`}
                className={revenue ? "chart-area-revenue" : "chart-area-spend"}
                fillOpacity=".06"
              />
              <path
                d={line}
                fill="none"
                className={`chart-line ${revenue ? "chart-line-revenue" : "chart-line-spend"}`}
              />
            </>
          )}
        </svg>
        <input
          className="chart-scrubber sr-only"
          type="range"
          min={0}
          max={last}
          value={selected}
          aria-label={`${label} por dia no gráfico`}
          aria-valuetext={`${data[selected].label}: ${preciseCurrency.format(values[selected])}`}
          onChange={(event) => {
            setPointerIndex(null)
            setKeyboardIndex(event.target.valueAsNumber)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {active !== null && (
          <div
            className="chart-cursor"
            aria-hidden="true"
            style={{ left: `${getX(active) * 100}%` }}
          >
            <span
              className="chart-cursor-point"
              style={{ top: `${getY(values[active]) * 100}%` }}
            />
          </div>
        )}
        {active !== null && (focused || pointerIndex !== null) && (
          <div
            className="chart-readout"
            aria-hidden="true"
            style={{ left: `clamp(77px, ${getX(active) * 100}%, 100% - 77px)` }}
          >
            <span>{data[active].label}</span>
            <strong>{preciseCurrency.format(values[active])}</strong>
          </div>
        )}
      </div>
      <div className="chart-axis-dates" aria-hidden="true">
        {[...new Set([0, Math.floor(last / 2), last])].map((index) => (
          <span key={index}>{data[index].label.slice(0, 5)}</span>
        ))}
      </div>
    </div>
  )
}
