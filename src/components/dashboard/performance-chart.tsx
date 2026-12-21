import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react"
import { gsap } from "gsap"
import { compactCurrency, preciseCurrency } from "@/lib/formatters"
import type { ChartMode } from "@/lib/dashboard-types"
import { chartScale, type DailyPoint } from "@/lib/chart-scale"

const plotWidth = 1000
const plotHeight = 240

export function PerformanceChart({
  mode,
  data,
}: {
  mode: ChartMode
  data: DailyPoint[]
}) {
  const [pointerIndex, setPointerIndex] = useState<number | null>(null)
  const [keyboardIndex, setKeyboardIndex] = useState(0)
  const [focused, setFocused] = useState(false)
  const clipId = useId()
  const reveal = useRef<SVGRectElement>(null)

  useLayoutEffect(() => {
    const rect = reveal.current
    if (!rect) return
    // Reveal both series together without changing values or stretching the dashes.
    const media = gsap.matchMedia()
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(rect, { attr: { width: 0 }, duration: 0.4, ease: "power2.out" })
    })
    return () => media.revert()
  }, [data, mode])

  if (!data.length) {
    return (
      <p className="chart-empty" role="status">
        Não há dados diários para o período selecionado.
      </p>
    )
  }

  const { series, ticks, getY } = chartScale(data, mode)
  const last = data.length - 1
  const getX = (index: number) => (last ? index / last : 0.5)
  const baseline = getY(0) * plotHeight
  const selected = Math.min(keyboardIndex, last)
  const inspecting = focused || pointerIndex !== null
  const active = Math.min(pointerIndex ?? (focused ? selected : last), last)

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
              <defs>
                <clipPath id={clipId}>
                  <rect
                    ref={reveal}
                    x={-5}
                    y={-5}
                    width={plotWidth + 10}
                    height={plotHeight + 10}
                  />
                </clipPath>
              </defs>
              <g clipPath={`url(#${clipId})`}>
                {series.map(({ key }) => {
                  const line = data
                    .map(
                      (point, index) =>
                        `${index ? "L" : "M"}${(getX(index) * plotWidth).toFixed(2)},${(getY(point[key]) * plotHeight).toFixed(2)}`
                    )
                    .join(" ")
                  return (
                    <g key={key}>
                      <path
                        d={`${line} L${plotWidth},${baseline} L0,${baseline} Z`}
                        className={`chart-area-${key}`}
                        fillOpacity=".08"
                      />
                      <path
                        d={line}
                        fill="none"
                        className={`chart-line chart-line-${key}`}
                      />
                    </g>
                  )
                })}
              </g>
            </>
          )}
        </svg>
        <input
          className="chart-scrubber sr-only"
          type="range"
          min={0}
          max={last}
          value={selected}
          aria-label={`${series.map((item) => item.label).join(" e ")} por dia no gráfico`}
          aria-valuetext={`${data[selected].label}, ${series.map(({ key, label }) => label + " " + preciseCurrency.format(data[selected][key])).join(", ")}`}
          onChange={(event) => {
            setPointerIndex(null)
            setKeyboardIndex(event.target.valueAsNumber)
          }}
          onFocus={() => {
            setPointerIndex(null)
            setFocused(true)
          }}
          onBlur={() => setFocused(false)}
        />
        {(inspecting || !last) && (
          <div
            className="chart-cursor"
            aria-hidden="true"
            style={{ left: `${getX(active) * 100}%` }}
          >
            {series.map(({ key }) => (
              <span
                key={key}
                className={`chart-cursor-point ${key}`}
                style={{ top: `${getY(data[active][key]) * 100}%` }}
              />
            ))}
          </div>
        )}
        {inspecting && (
          <div
            className="chart-readout"
            aria-hidden="true"
            style={{
              left: `clamp(50% - var(--travel), ${getX(active) * 100}%, 50% + var(--travel))`,
            }}
          >
            <span>{data[active].label}</span>
            {series.map(({ key, label }) => (
              <div key={key}>
                <span className={`series-key ${key}`} />
                {label}
                <strong>{preciseCurrency.format(data[active][key])}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="chart-axis-dates" aria-hidden="true">
        {[...new Set([0, Math.floor(last / 2), last])].map((index) => (
          <span key={index} style={{ left: `${getX(index) * 100}%` }}>
            {data[index].label.slice(0, 5)}
          </span>
        ))}
      </div>
    </div>
  )
}
