import { boundAccountIds, salesScope } from "./sales-scope"
import { type Level } from "../types"

export type MetricRow = {
  account_id: string
  account_name: string
  campaign_id: string
  campaign_name: string
  adset_id: string
  adset_name: string
  ad_id: string
  ad_name: string
  spend: number
  fx_missing: number
  impressions: number
  clicks: number
}

export type SalesAggregate = {
  account_id: string | null
  campaign_id: string | null
  adset_id: string | null
  ad_id: string | null
  revenue: number
  orders: number
  refunded_revenue: number
  refunded_orders: number
  chargeback_revenue: number
  chargeback_orders: number
}

export const campaignRowLimit = 500

function metricScope(
  from: string,
  to: string,
  accountIds: string[],
  level?: Level
) {
  const clauses = ["m.date BETWEEN ? AND ?"]
  const values: Array<string | number> = [from, to]
  if (accountIds.length) {
    clauses.push(`m.account_id IN (${boundAccountIds})`)
    values.push(JSON.stringify(accountIds))
  }
  if (level) clauses.push("m.campaign_id IS NOT NULL")
  if (level === "adset" || level === "ad")
    clauses.push("m.adset_id IS NOT NULL")
  if (level === "ad") clauses.push("m.ad_id IS NOT NULL")
  return { where: clauses.join(" AND "), values }
}

export async function loadMetricTotals(
  db: D1Database,
  from: string,
  to: string,
  accountIds: string[],
  level: Level
) {
  const { where, values } = metricScope(from, to, accountIds, level)
  return db
    .prepare(
      `SELECT COALESCE(SUM(m.spend_brl), 0) AS spend,
            COALESCE(SUM(m.impressions), 0) AS impressions,
            COALESCE(SUM(m.clicks), 0) AS clicks,
            COUNT(CASE WHEN m.spend_brl IS NULL AND m.spend > 0 THEN 1 END) AS fx_pending
      FROM ad_metrics m JOIN ad_accounts a ON a.id = m.account_id
      WHERE ${where}`
    )
    .bind(...values)
    .first<{
      spend: number
      impressions: number
      clicks: number
      fx_pending: number
    }>()
}

export async function loadMetricRows(
  db: D1Database,
  from: string,
  to: string,
  accountIds: string[],
  level: Level
) {
  const { where, values } = metricScope(from, to, accountIds, level)
  const selectedIds =
    level === "campaign"
      ? "m.account_id, m.campaign_id"
      : level === "adset"
        ? "m.account_id, m.campaign_id, m.adset_id"
        : "m.account_id, m.campaign_id, m.adset_id, m.ad_id"
  const sql = `SELECT ${selectedIds},
    a.name AS account_name,
    MAX(m.campaign_name) AS campaign_name,
    MAX(m.adset_name) AS adset_name,
    MAX(m.ad_name) AS ad_name,
    SUM(COALESCE(m.spend_brl, 0)) AS spend,
    SUM(CASE WHEN m.spend_brl IS NULL AND m.spend > 0 THEN 1 ELSE 0 END) AS fx_missing,
    SUM(m.impressions) AS impressions,
    SUM(m.clicks) AS clicks
    FROM ad_metrics m JOIN ad_accounts a ON a.id = m.account_id
    WHERE ${where}
    GROUP BY ${selectedIds}, a.name ORDER BY spend DESC, ${selectedIds} LIMIT ?`
  const result = await db
    .prepare(sql)
    .bind(...values, campaignRowLimit + 1)
    .all<MetricRow>()
  return result.results
}

export async function loadAttributedSales(
  db: D1Database,
  from: string,
  to: string,
  accountIds: string[],
  level: Level,
  gateway: string | null,
  product: string
) {
  const { clauses, values } = salesScope(from, to, accountIds, gateway, product)
  clauses.push("campaign_id IS NOT NULL")
  const keys =
    level === "campaign"
      ? "account_id, campaign_id"
      : level === "adset"
        ? "account_id, campaign_id, adset_id"
        : "account_id, campaign_id, adset_id, ad_id"
  const result = await db
    .prepare(
      `SELECT ${keys},
        SUM(CASE WHEN status = 'approved' THEN COALESCE(amount_brl, 0) ELSE 0 END) AS revenue,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS orders,
        SUM(CASE WHEN status = 'refunded' THEN amount_brl ELSE 0 END) AS refunded_revenue,
        SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) AS refunded_orders,
        SUM(CASE WHEN status = 'chargeback' THEN amount_brl ELSE 0 END) AS chargeback_revenue,
        SUM(CASE WHEN status = 'chargeback' THEN 1 ELSE 0 END) AS chargeback_orders
      FROM sales WHERE ${clauses.join(" AND ")} GROUP BY ${keys}`
    )
    .bind(...values)
    .all<SalesAggregate>()
  return result.results
}

export async function loadSalesSummary(
  db: D1Database,
  from: string,
  to: string,
  accountIds: string[],
  gateway: string | null,
  product: string
) {
  const { clauses, values } = salesScope(from, to, accountIds, gateway, product)
  const result = await db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'approved' AND amount_brl IS NOT NULL THEN amount_brl ELSE 0 END), 0) AS approved_revenue,
        COALESCE(SUM(CASE WHEN status = 'refunded' AND amount_brl IS NOT NULL THEN amount_brl ELSE 0 END), 0) AS refunded_revenue,
        COALESCE(SUM(CASE WHEN status = 'chargeback' AND amount_brl IS NOT NULL THEN amount_brl ELSE 0 END), 0) AS chargeback_revenue,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_orders,
        SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) AS refunded_orders,
        SUM(CASE WHEN status = 'chargeback' THEN 1 ELSE 0 END) AS chargeback_orders,
        SUM(CASE WHEN status = 'approved' AND amount_brl IS NOT NULL THEN 1 ELSE 0 END) AS approved_amount_count,
        COUNT(CASE WHEN status IN ('approved','refunded','chargeback') AND amount_brl IS NULL THEN 1 END) AS fx_pending,
        COUNT(CASE WHEN status = 'approved' AND campaign_id IS NULL AND adset_id IS NULL AND ad_id IS NULL THEN 1 END) AS unmatched_orders
      FROM sales WHERE ${clauses.join(" AND ")}`
    )
    .bind(...values)
    .first<{
      approved_revenue: number
      refunded_revenue: number
      chargeback_revenue: number
      approved_orders: number | null
      refunded_orders: number | null
      chargeback_orders: number | null
      approved_amount_count: number | null
      fx_pending: number
      unmatched_orders: number
    }>()
  const approvedRevenue = result?.approved_revenue ?? 0
  const refundedRevenue = result?.refunded_revenue ?? 0
  const chargebackRevenue = result?.chargeback_revenue ?? 0
  const approvedOrders = result?.approved_orders ?? 0
  const refundedOrders = result?.refunded_orders ?? 0
  const chargebackOrders = result?.chargeback_orders ?? 0
  const settledOrders = approvedOrders + refundedOrders + chargebackOrders
  const approvedAmountCount = result?.approved_amount_count ?? 0
  const netRevenue = approvedRevenue
  return {
    approvedRevenue,
    refundedRevenue,
    chargebackRevenue,
    approvedOrders,
    refundedOrders,
    chargebackOrders,
    netRevenue,
    fxPending: result?.fx_pending ?? 0,
    unmatchedOrders: result?.unmatched_orders ?? 0,
    refundRate: settledOrders ? (refundedOrders / settledOrders) * 100 : 0,
    arpu: approvedAmountCount > 0 ? netRevenue / approvedAmountCount : null,
  }
}

export async function loadDailyData(
  db: D1Database,
  from: string,
  to: string,
  accountIds: string[],
  gateway: string | null,
  product: string
) {
  const metrics = metricScope(from, to, accountIds)
  const sales = salesScope(from, to, accountIds, gateway, product)
  const [spendResult, revenueResult] = await db.batch<{
    date: string
    spend?: number
    revenue?: number
  }>([
    db
      .prepare(
        `SELECT m.date, COALESCE(SUM(m.spend_brl), 0) AS spend
       FROM ad_metrics m WHERE ${metrics.where} GROUP BY m.date`
      )
      .bind(...metrics.values),
    db
      .prepare(
        `SELECT attribution_date AS date, COALESCE(SUM(amount_brl), 0) AS revenue
       FROM sales WHERE ${sales.clauses.join(" AND ")} AND status = 'approved'
       GROUP BY attribution_date`
      )
      .bind(...sales.values),
  ])

  const points = new Map<string, { spend: number; revenue: number }>()
  for (const row of spendResult.results)
    points.set(row.date, { spend: row.spend ?? 0, revenue: 0 })
  for (const row of revenueResult.results) {
    const point = points.get(row.date) ?? { spend: 0, revenue: 0 }
    point.revenue = row.revenue ?? 0
    points.set(row.date, point)
  }
  const days: string[] = []
  const date = new Date(`${from}T00:00:00.000Z`)
  const last = new Date(`${to}T00:00:00.000Z`)
  while (date <= last) {
    days.push(date.toISOString().slice(0, 10))
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return days.map((day) => ({
    date: day,
    ...(points.get(day) ?? { spend: 0, revenue: 0 }),
  }))
}

export function metricKey(
  row:
    | Pick<MetricRow, "account_id" | "campaign_id" | "adset_id" | "ad_id">
    | SalesAggregate,
  level: Level
) {
  const parts = [row.account_id ?? "", row.campaign_id ?? ""]
  if (level !== "campaign") parts.push(row.adset_id ?? "")
  if (level === "ad") parts.push(row.ad_id ?? "")
  return parts.join("|")
}
