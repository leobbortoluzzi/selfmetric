import { describe, expect, it } from "vitest"
import { chartScale } from "@/lib/chart-scale"
import { demoCampaigns, demoFunnelMetrics } from "@/lib/demo-reports"

describe("performance chart", () => {
  const points = [
    { label: "01/10", spend: 300, revenue: -42 },
    { label: "02/10", spend: 900, revenue: 50 },
  ]

  it("uses the same axis for both series and includes zero and negative revenue", () => {
    const { getY, ticks, series } = chartScale(points, "Comparar")
    expect(series.map((item) => item.key)).toEqual(["revenue", "spend"])
    expect(ticks).toContain(0)
    expect(getY(900)).toBeGreaterThanOrEqual(0)
    expect(getY(-42)).toBeLessThanOrEqual(1)
    expect(getY(-42)).toBeGreaterThan(getY(0))
    expect(getY(900)).toBeLessThan(getY(50))
  })

  it("rescales the plot when either series is hidden", () => {
    const revenue = chartScale(points, "Receita")
    expect(revenue.series.map((item) => item.key)).toEqual(["revenue"])
    expect(revenue.ticks[0]).toBeLessThan(900)
    expect(chartScale(points, "Investimento").ticks.at(-1)).toBe(0)
  })

  it("produces a finite scale for one day with no spend or revenue", () => {
    const { getY, ticks } = chartScale(
      [{ label: "01/10", spend: 0, revenue: 0 }],
      "Comparar"
    )
    expect(ticks.every(Number.isFinite)).toBe(true)
    expect(getY(0)).toBe(1)
  })
})

describe("demo reports", () => {
  it.each([1, 7, 14, 30, 120])(
    "preserves totals across levels for %i days",
    (days) => {
      const parents = demoCampaigns(days)
      for (const level of ["Conjuntos", "Anúncios"] as const) {
        const children = demoCampaigns(days, level)
        for (const parent of parents) {
          const rows = children.filter(
            (row) => row.demoCampaignName === parent.name
          )
          expect(rows).toHaveLength(parent.adsets?.length ?? 1)
          expect(rows.every((row) => Number.isInteger(row.sales))).toBe(true)
          for (const key of [
            "spend",
            "sales",
            "revenue",
            "clicks",
            "impressions",
          ] as const) {
            expect(rows.reduce((sum, row) => sum + row[key], 0)).toBeCloseTo(
              parent[key]
            )
          }
        }
      }
    }
  )

  it("narrows the funnel to the selected account and period", () => {
    const rows = demoCampaigns(7)
    const selected = rows.filter((row) => row.accountId === rows[0].accountId)
    const funnel = demoFunnelMetrics(7, rows[0].accountId)
    expect(funnel.purchases).toBe(
      selected.reduce((sum, row) => sum + row.sales, 0)
    )
    expect(funnel.clicks).toBe(
      Math.round(selected.reduce((sum, row) => sum + row.clicks, 0))
    )
    expect(funnel.purchases).toBeLessThan(demoFunnelMetrics(7, "all").purchases)
    expect(funnel.checkoutBuyers).toBeGreaterThan(0)
    expect(funnel.checkoutBuyers).toBeLessThanOrEqual(funnel.purchases)
    expect(demoFunnelMetrics(14, "other").purchases).toBe(0)
  })
})
