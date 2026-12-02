import { salesScope } from "./repositories/sales-scope"
export type SalesStatusFilter =
  | "all"
  | "approved"
  | "refunded"
  | "chargeback"
  | "pending"
  | "refused"
  | "canceled"

export type SalesAttributionFilter = "all" | "matched" | "unmatched"

export type SalesQuery = {
  from: string
  to: string
  accountIds: string[]
  provider: string | null
  product: string
  status: SalesStatusFilter
  attribution: SalesAttributionFilter
  query: string
  limit: number
  offset: number
}

export type SalesQueryResult = {
  sales: Record<string, unknown>[]
  total: number
  limit: number
  offset: number
  summary: {
    total: number
    approved: number
    refunded: number
    chargebacks: number
    approvedRevenue: number
    refundedRevenue: number
    chargebackRevenue: number
    netRevenue: number
    refundRate: number
    arpu: number | null
    averageTicket: number | null
    approvedAmountCount: number
    matched: number
  }
}

export async function querySales(
  database: D1Database,
  query: SalesQuery
): Promise<SalesQueryResult> {
  const { clauses, values } = salesScope(
    query.from,
    query.to,
    query.accountIds,
    query.provider,
    query.product
  )
  if (query.status === "pending") {
    clauses.push(
      "status NOT IN ('approved', 'refunded', 'chargeback', 'refused', 'canceled')"
    )
  } else if (query.status !== "all") {
    clauses.push("status = ?")
    values.push(query.status)
  }
  if (query.attribution === "matched")
    clauses.push(
      "(campaign_id IS NOT NULL OR adset_id IS NOT NULL OR ad_id IS NOT NULL)"
    )
  if (query.attribution === "unmatched")
    clauses.push("campaign_id IS NULL AND adset_id IS NULL AND ad_id IS NULL")
  if (query.query) {
    const fields = [
      "external_id",
      "product_name",
      "campaign_id",
      "adset_id",
      "ad_id",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
    ]
    const substringMatch = fields.map(
      (field) => `instr(lower(${field}), lower(?)) > 0`
    )
    substringMatch.push(
      "EXISTS (SELECT 1 FROM ad_metrics m WHERE m.campaign_id = sales.campaign_id AND instr(lower(m.campaign_name), lower(?)) > 0)"
    )
    clauses.push(`(${substringMatch.join(" OR ")})`)
    values.push(...substringMatch.map(() => query.query))
  }

  const where = clauses.join(" AND ")
  const [sales, summary] = await Promise.all([
    database
      .prepare(
        `SELECT source_id, webhook_id, platform_name, gross_minor, gross_currency, gross_brl, payment_method, installments, is_recurring, sale_type, visitor_id, src, provider, external_id, status, product_id, product_name, currency, amount_minor, amount_brl, occurred_at, attribution_date, campaign_id, adset_id, ad_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, (SELECT campaign_name FROM ad_metrics m WHERE m.campaign_id = sales.campaign_id ORDER BY m.date DESC LIMIT 1) AS campaign_name FROM sales WHERE ${where} ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`
      )
      .bind(...values, query.limit, query.offset)
      .all<Record<string, unknown>>(),
    database
      .prepare(
        `SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count,
          SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) AS refunded_count,
          SUM(CASE WHEN status = 'chargeback' THEN 1 ELSE 0 END) AS chargeback_count,
          SUM(CASE WHEN status = 'approved' AND amount_brl IS NOT NULL THEN amount_brl ELSE 0 END) AS approved_revenue_brl,
          SUM(CASE WHEN status = 'refunded' AND amount_brl IS NOT NULL THEN amount_brl ELSE 0 END) AS refunded_revenue_brl,
          SUM(CASE WHEN status = 'chargeback' AND amount_brl IS NOT NULL THEN amount_brl ELSE 0 END) AS chargeback_revenue_brl,
          SUM(CASE WHEN status = 'approved' AND amount_brl IS NOT NULL THEN 1 ELSE 0 END) AS approved_amount_count,
          SUM(CASE WHEN campaign_id IS NOT NULL OR adset_id IS NOT NULL OR ad_id IS NOT NULL THEN 1 ELSE 0 END) AS matched_count
        FROM sales WHERE ${where}`
      )
      .bind(...values)
      .first<{
        total: number
        approved_count: number | null
        refunded_count: number | null
        chargeback_count: number | null
        approved_revenue_brl: number | null
        refunded_revenue_brl: number | null
        chargeback_revenue_brl: number | null
        approved_amount_count: number | null
        matched_count: number | null
      }>(),
  ])

  const total = summary?.total ?? 0
  const approvedRevenue = summary?.approved_revenue_brl ?? 0
  const refundedRevenue = summary?.refunded_revenue_brl ?? 0
  const chargebackRevenue = summary?.chargeback_revenue_brl ?? 0
  const approvedCount = summary?.approved_count ?? 0
  const refundedCount = summary?.refunded_count ?? 0
  const chargebackCount = summary?.chargeback_count ?? 0
  const approvedAmountCount = summary?.approved_amount_count ?? 0
  const netRevenue = approvedRevenue
  const settledCount = approvedCount + refundedCount + chargebackCount
  return {
    sales: sales.results,
    total,
    limit: query.limit,
    offset: query.offset,
    summary: {
      total,
      approved: approvedCount,
      refunded: refundedCount,
      chargebacks: chargebackCount,
      approvedRevenue,
      refundedRevenue,
      chargebackRevenue,
      netRevenue,
      refundRate: settledCount ? (refundedCount / settledCount) * 100 : 0,
      arpu: approvedAmountCount > 0 ? netRevenue / approvedAmountCount : null,
      averageTicket:
        approvedAmountCount > 0 ? approvedRevenue / approvedAmountCount : null,
      approvedAmountCount,
      matched: summary?.matched_count ?? 0,
    },
  }
}
