import { describe, expect, it } from "vitest"
import {
  dashboardLocationUrl,
  readDashboardLocation,
} from "../src/lib/dashboard-location"
import { campaigns } from "../src/lib/dashboard-data"
import {
  campaignSortValue,
  compareCampaignValues,
} from "../src/lib/campaign-sort"

describe("analysis navigation", () => {
  it("restores a shared analysis, including queries with accents and delimiters", () => {
    const state = readDashboardLocation(
      "?view=sales&from=2026-09-20&to=2026-10-01&account=act_42&product=Curso+%26+mentoria&salesq=lan%C3%A7amento%7C42&status=approved&attribution=matched&spage=3"
    )
    const url = dashboardLocationUrl(state, "/")
    expect(readDashboardLocation(url.slice(url.indexOf("?")))).toEqual(state)
    expect(state).toMatchObject({
      page: "sales",
      salesQuery: "lançamento|42",
      productFilter: "Curso & mentoria",
      saleStatusFilter: "approved",
      salesPage: 3,
    })
  })
  it("keeps the sales origin tab in shared URLs and routes old views to their new home", () => {
    const state = readDashboardLocation(
      "?view=sales&salestab=origins&account=act_42"
    )
    expect(
      readDashboardLocation(dashboardLocationUrl(state, "/").slice(1))
    ).toMatchObject({
      page: "sales",
      salesTab: "origins",
      accountFilter: "act_42",
    })
    expect(readDashboardLocation("?view=attribution")).toMatchObject({
      page: "sales",
      salesTab: "origins",
    })
    expect(readDashboardLocation("?view=tracking").page).toBe("pixels")
    expect(readDashboardLocation("?view=sales&salestab=invalid").salesTab).toBe(
      "orders"
    )
  })
  it("rejects invalid enums while preserving custom platform names", () => {
    const state = readDashboardLocation(
      "?view=unknown&from=2026-02-30&to=2026-03-01&gateway=other&status=other&level=other&spage=-9&cpage=NaN"
    )
    expect(state).toMatchObject({
      page: "overview",
      gatewayFilter: "other",
      saleStatusFilter: "all",
      level: "Campanhas",
      salesPage: 1,
      campaignPage: 1,
    })
    expect(state.dateRange.from).not.toBe("2026-02-30")
  })
  it("does not carry transient OAuth feedback or secrets into a shared URL", () => {
    const url = dashboardLocationUrl(
      readDashboardLocation(
        "?view=integrations&integration_error=failure&access=secret&token=secret"
      ),
      "/"
    )
    expect(url).not.toMatch(/access|token|integration_error/)
  })
})

describe("campaign comparisons", () => {
  it("places undefined ratios last in either direction", () => {
    for (const direction of ["ascending", "descending"] as const) {
      expect(
        [null, 2, 0, 5]
          .toSorted((a, b) => compareCampaignValues(a, b, direction))
          .at(-1)
      ).toBeNull()
    }
    expect(
      [5, 2, 0].toSorted((a, b) => compareCampaignValues(a, b, "ascending"))
    ).toEqual([0, 2, 5])
  })
  it("compares profit after the same deductions used in the report", () => {
    const campaign = {
      ...campaigns[0],
      spend: 100,
      revenue: 200,
      sales: 2,
      clicks: 0,
    }
    expect(campaignSortValue(campaign, "profit")).toBeCloseTo(75.5)
    expect(campaignSortValue(campaign, "cpc")).toBeNull()
    expect(campaignSortValue(campaign, "cpa", 2)).toBe(50)
  })
})
