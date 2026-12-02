import { visitPeriod } from "../visit-period"
import type { WorkerBindings } from "../types"
import { Hono } from "hono"
import { parseLevel, readReportScope } from "../http"
import { boundAccountIds } from "../repositories/sales-scope"
import {
  campaignRowLimit,
  loadMetricRows,
  loadMetricTotals,
  loadAttributedSales,
  metricKey,
  loadSalesSummary,
  loadDailyData,
} from "../repositories/dashboard"
import { calculateNetPerformance } from "../../src/lib/metrics"

const app = new Hono<WorkerBindings>()
app.get("/api/meta/accounts", async (context) => {
  const result = await context.env.DB.prepare(
    "SELECT id, name, account_status, currency, timezone_name, business_name, updated_at FROM ad_accounts ORDER BY name"
  ).all()
  return context.json({ accounts: result.results })
})

app.get("/api/products", async (context) => {
  const result = await context.env.DB.prepare(
    "SELECT DISTINCT product_name FROM sales WHERE product_name != '' ORDER BY product_name"
  ).all<{ product_name: string }>()
  return context.json({
    products: result.results.map((row) => row.product_name),
  })
})

app.get("/api/funnel", async (context) => {
  const scope = readReportScope(context, "O funil")
  if ("error" in scope) return context.json({ error: scope.error }, 400)
  const { from, to, accountIds } = scope

  const mode = context.req.query("mode") ?? "meta"
  if (!["meta", "all"].includes(mode))
    return context.json({ error: "Visão de funil inválida." }, 400)
  const pixel = context.req.query("pixelId")
  const metricClauses = ["m.date BETWEEN ? AND ?"],
    metricValues: string[] = [from, to]
  if (accountIds.length && mode === "meta") {
    metricClauses.push(`m.account_id IN (${boundAccountIds})`)
    metricValues.push(JSON.stringify(accountIds))
  }
  const coverageWhere = metricClauses.join(" AND ")
  const coverageValues = [...metricValues]
  if (pixel) {
    metricClauses.push("m.pixel_id=?")
    metricValues.push(pixel)
  }
  const [start, end] = visitPeriod(from, to)
  const ownClauses = ["e.occurred_at BETWEEN ? AND ?"],
    ownValues: string[] = [start, end]
  if (pixel) {
    ownClauses.push("e.pixel_id=?")
    ownValues.push(pixel)
  }
  if (mode === "meta") {
    ownClauses.push(
      `EXISTS(SELECT 1 FROM ad_metrics am WHERE (json_extract(e.utms_json,'$.utm_campaign')=am.campaign_id OR json_extract(e.utms_json,'$.utm_campaign') LIKE '%|' || am.campaign_id) ${accountIds.length ? `AND am.account_id IN (${boundAccountIds})` : ""})`
    )
    if (accountIds.length) ownValues.push(JSON.stringify(accountIds))
  }
  const saleClauses = ["s.occurred_at BETWEEN ? AND ?", "s.status='approved'"],
    saleValues: string[] = [start, end]
  if (pixel) {
    saleClauses.push("s.pixel_id=?")
    saleValues.push(pixel)
  }
  if (mode === "meta") {
    saleClauses.push("s.account_id IS NOT NULL")
    if (accountIds.length) {
      saleClauses.push(`s.account_id IN (${boundAccountIds})`)
      saleValues.push(JSON.stringify(accountIds))
    }
  }
  const [metrics, own, purchases, coverage] = await Promise.all([
    context.env.DB.prepare(
      `SELECT SUM(impressions) AS impressions,SUM(COALESCE(link_clicks,clicks)) AS clicks,COUNT(*) AS rows FROM ad_metrics m WHERE ${metricClauses.join(" AND ")}`
    )
      .bind(...metricValues)
      .first<{
        impressions: number | null
        clicks: number | null
        rows: number
      }>(),
    context.env.DB.prepare(
      `SELECT COUNT(DISTINCT CASE WHEN type='page_view' THEN visitor_id END) AS visits,COUNT(DISTINCT CASE WHEN type='initiate_checkout' THEN visitor_id END) AS checkouts FROM tracking_events e WHERE ${ownClauses.join(" AND ")}`
    )
      .bind(...ownValues)
      .first<{ visits: number; checkouts: number }>(),
    context.env.DB.prepare(
      `SELECT COUNT(*) AS orders,COUNT(DISTINCT CASE WHEN attributed_visit_id IS NOT NULL THEN visitor_id END) AS buyers,SUM(attributed_visit_id IS NULL) AS unlinked, COUNT(DISTINCT CASE WHEN EXISTS(SELECT 1 FROM tracking_events e WHERE ${ownClauses.join(" AND ")} AND e.type='page_view' AND e.visitor_id=s.visitor_id AND (s.pixel_id IS NULL OR e.pixel_id=s.pixel_id)) THEN s.visitor_id END) AS visit_buyers, COUNT(DISTINCT CASE WHEN EXISTS(SELECT 1 FROM tracking_events e WHERE ${ownClauses.join(" AND ")} AND e.type='initiate_checkout' AND e.visitor_id=s.visitor_id AND (s.pixel_id IS NULL OR e.pixel_id=s.pixel_id)) THEN s.visitor_id END) AS checkout_buyers FROM sales s WHERE ${saleClauses.join(" AND ")}`
    )
      .bind(...ownValues, ...ownValues, ...saleValues)
      .first<{
        orders: number
        buyers: number
        unlinked: number
        visit_buyers: number
        checkout_buyers: number
      }>(),
    context.env.DB.prepare(
      `SELECT COUNT(DISTINCT CASE WHEN m.pixel_id IS NULL THEN m.account_id || '/' || m.adset_id END) AS unknown FROM ad_metrics m WHERE ${coverageWhere}`
    )
      .bind(...coverageValues)
      .first<{ unknown: number }>(),
  ])
  return context.json({
    source: "live",
    funnel: {
      impressions:
        mode === "all"
          ? null
          : pixel && !metrics?.rows
            ? null
            : (metrics?.impressions ?? 0),
      clicks:
        mode === "all"
          ? null
          : pixel && !metrics?.rows
            ? null
            : (metrics?.clicks ?? 0),
      landingPageViews: own?.visits ?? 0,
      checkouts: own?.checkouts ?? 0,
      purchases: purchases?.orders ?? 0,
      identifiedBuyers: purchases?.buyers ?? 0,
      visitBuyers: purchases?.visit_buyers ?? 0,
      checkoutBuyers: purchases?.checkout_buyers ?? 0,
      unlinkedPurchases: purchases?.unlinked ?? 0,
      coverage: pixel && coverage?.unknown ? "partial" : "complete",
      mode,
    },
  })
})

app.get("/api/dashboard", async (context) => {
  const scope = readReportScope(context, "O dashboard")
  if ("error" in scope) return context.json({ error: scope.error }, 400)
  const { from, to, accountIds, gateway, product } = scope
  const level = parseLevel(context.req.query("level"))
  const db = context.env.DB
  const [metrics, totals, attributedSales, summarySales, daily] =
    await Promise.all([
      loadMetricRows(db, from, to, accountIds, level),
      loadMetricTotals(db, from, to, accountIds, level),
      loadAttributedSales(db, from, to, accountIds, level, gateway, product),
      loadSalesSummary(db, from, to, accountIds, gateway, product),
      loadDailyData(db, from, to, accountIds, gateway, product),
    ])
  const salesByKey = new Map(
    attributedSales.map((sale) => [metricKey(sale, level), sale])
  )
  const rows = metrics.slice(0, campaignRowLimit).map((metric) => {
    const sale = salesByKey.get(metricKey(metric, level))
    const spend = metric.spend
    const revenue = sale?.revenue ?? 0
    const performance = calculateNetPerformance(spend, revenue)
    return {
      id:
        level === "campaign"
          ? metric.campaign_id
          : level === "adset"
            ? metric.adset_id
            : metric.ad_id,
      name:
        level === "campaign"
          ? metric.campaign_name
          : level === "adset"
            ? metric.adset_name
            : metric.ad_name,
      accountId: metric.account_id,
      accountName: metric.account_name,
      spend,
      revenue,
      sales: sale?.orders ?? 0,
      impressions: metric.impressions,
      clicks: metric.clicks,
      roas: performance.roas,
      roi: performance.roi,
      fxMissing: metric.fx_missing > 0,
    }
  })

  const totalSpend = totals?.spend ?? 0
  const attributedRevenue = attributedSales.reduce(
    (sum, sale) => sum + sale.revenue,
    0
  )
  const attributedPerformance = calculateNetPerformance(
    totalSpend,
    attributedRevenue
  )
  const headlinePerformance = calculateNetPerformance(
    totalSpend,
    summarySales.netRevenue
  )
  return context.json({
    source: "live",
    level,
    from,
    to,
    rowsLimited: metrics.length > campaignRowLimit,
    summary: {
      ...attributedPerformance,
      revenue: attributedRevenue,
      allNetRevenue: summarySales.netRevenue,
      allNetProfit: headlinePerformance.profit,
      allNetRoas: headlinePerformance.roas,
      allNetRoi: headlinePerformance.roi,
      adTax: headlinePerformance.adTax,
      productTax: headlinePerformance.productTax,
      approvedRevenue: summarySales.approvedRevenue,
      refundedRevenue: summarySales.refundedRevenue,
      chargebackRevenue: summarySales.chargebackRevenue,
      sales: summarySales.approvedOrders,
      refundedOrders: summarySales.refundedOrders,
      chargebackOrders: summarySales.chargebackOrders,
      refundRate: summarySales.refundRate,
      arpu: summarySales.arpu,
      impressions: totals?.impressions ?? 0,
      clicks: totals?.clicks ?? 0,
      hasPendingCurrency: Boolean(totals?.fx_pending || summarySales.fxPending),
      attributedSales: attributedSales.reduce(
        (sum, sale) => sum + sale.orders,
        0
      ),
      unmatchedSales: summarySales.unmatchedOrders,
    },
    daily,
    rows,
  })
})
export { app as analyticsRoutes }
