import type { Campaign } from "@/lib/dashboard-data"
import type { CampaignColumn } from "@/lib/dashboard-types"
import { calculateNetPerformance } from "@/lib/metrics"

export type CampaignSortKey = CampaignColumn | "name"
export type SortDirection = "ascending" | "descending"
export function campaignSortValue(
  campaign: Campaign,
  key: CampaignSortKey,
  factor = 1,
  name = campaign.name
): string | number | null {
  const spend = campaign.spend * factor
  const revenue = campaign.revenue * factor
  const sales = Math.round(campaign.sales * factor)
  const clicks = campaign.clicks * factor
  const impressions = campaign.impressions * factor
  switch (key) {
    case "name":
      return name
    case "account":
      return campaign.accountName ?? campaign.accountId
    case "spend":
      return spend
    case "sales":
      return sales
    case "revenue":
      return revenue
    case "profit":
      return calculateNetPerformance(spend, revenue).profit
    case "roas":
      return spend > 0 ? revenue / spend : null
    case "cpa":
      return sales > 0 ? spend / sales : null
    case "cpc":
      return clicks > 0 ? spend / clicks : null
    case "cpm":
      return impressions > 0 ? (spend / impressions) * 1000 : null
    case "ctr":
      return impressions > 0 ? (clicks / impressions) * 100 : null
  }
}
export function compareCampaignValues(
  left: string | number | null,
  right: string | number | null,
  direction: SortDirection
) {
  if (left === null) return right === null ? 0 : 1
  if (right === null) return -1
  const difference =
    typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), "pt-BR", { numeric: true })
  return difference * (direction === "ascending" ? 1 : -1)
}
