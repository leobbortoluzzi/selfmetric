import { campaigns, sales, type Campaign } from "@/lib/dashboard-data"
import type { FunnelMetrics, Level } from "@/lib/dashboard-types"

export function demoCampaigns(
  days: number,
  level: Level = "Campanhas"
): Campaign[] {
  const scale = days / 14
  return campaigns.flatMap((campaign) => {
    const reversed = sales.reduce((sum, sale) => {
      const refunded =
        sale.status === "Reembolsada" || sale.status === "Chargeback"
      return refunded &&
        sale.matched &&
        sale.accountId === campaign.accountId &&
        campaign.name.endsWith(sale.campaign)
        ? sum + sale.amount
        : sum
    }, 0)
    const parent = level === "Campanhas"
    const names = parent
      ? [campaign.name]
      : (campaign.adsets ?? [campaign.name])
    const orders = Math.round(campaign.sales * scale)
    return names.map((name, index) => ({
      ...campaign,
      id: parent ? campaign.id : `${campaign.id}-${index}`,
      name: level === "Anúncios" ? `${name} · Criativo ${index + 1}` : name,
      demoCampaignName: campaign.name,
      spend: (campaign.spend * scale) / names.length,
      revenue: ((campaign.revenue - reversed) * scale) / names.length,
      clicks: (campaign.clicks * scale) / names.length,
      impressions: (campaign.impressions * scale) / names.length,
      // Distribute whole orders without rounding the same sale up twice.
      sales:
        Math.floor(orders / names.length) +
        Number(index < orders % names.length),
    }))
  })
}

export function demoFunnelMetrics(
  days: number,
  accountId: string
): FunnelMetrics {
  const rows = demoCampaigns(days).filter(
    (row) => accountId === "all" || row.accountId === accountId
  )
  const sum = (key: "clicks" | "impressions" | "sales") =>
    Math.round(rows.reduce((total, row) => total + row[key], 0))
  const clicks = sum("clicks")
  const purchases = sum("sales")
  const identifiedBuyers = Math.round(purchases * 0.92)
  return {
    impressions: sum("impressions"),
    clicks,
    landingPageViews: Math.round(clicks * 0.85),
    checkouts: Math.round(clicks * 0.16),
    purchases,
    identifiedBuyers,
    visitBuyers: identifiedBuyers,
    checkoutBuyers: Math.round(identifiedBuyers * 0.95),
    unlinkedPurchases: purchases - identifiedBuyers,
  }
}
