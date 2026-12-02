import {
  type Period,
  type FunnelMetrics,
  type CampaignColumn,
} from "@/lib/dashboard-types"
import { campaigns } from "@/lib/dashboard-data"

export const periodOptions: Period[] = [7, 14, 30, 90, 120]

export const demoFunnelMetrics: FunnelMetrics = {
  impressions: 184_230,
  clicks: 5_412,
  landingPageViews: 4_625,
  checkouts: 872,
  purchases: 149,
}

export const campaignColumnOptions: Array<[CampaignColumn, string]> = [
  ["account", "Conta de anúncio"],
  ["spend", "Investimento"],
  ["sales", "Vendas"],
  ["revenue", "Receita líquida"],
  ["profit", "Lucro estimado"],
  ["roas", "ROAS"],
  ["cpa", "CPA"],
  ["cpc", "CPC"],
  ["cpm", "CPM"],
  ["ctr", "CTR"],
]

export const uniqueProducts = [
  ...new Set(campaigns.map((campaign) => campaign.product)),
]

export function readCampaignColumns(): Record<CampaignColumn, boolean> {
  const defaults: Record<CampaignColumn, boolean> = {
    account: true,
    spend: true,
    sales: true,
    revenue: true,
    profit: true,
    roas: true,
    cpa: false,
    cpc: false,
    cpm: false,
    ctr: true,
  }
  if (typeof window === "undefined") return defaults
  try {
    const stored = JSON.parse(
      window.localStorage.getItem("pulso:campaign-columns") ?? "{}"
    ) as Partial<Record<CampaignColumn, unknown>>
    for (const [key] of campaignColumnOptions) {
      if (typeof stored[key] === "boolean") defaults[key] = stored[key]
    }
  } catch {
    return defaults
  }
  return defaults
}
