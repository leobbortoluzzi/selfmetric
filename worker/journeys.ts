import { visitPeriod } from "./visit-period"
import { Hono } from "hono"
import type { WorkerBindings } from "./types"
import { recoverAttribution } from "./tracking"
import { productPixel } from "./pixel-routing"
import { isDateRangeWithinLimit } from "../src/lib/date-range"

// The summary receipt and counters commit together: retries cannot inflate visits.
export async function recordVisit(db: D1Database, eventId: string) {
  const visit = await db
    .prepare(
      "SELECT event_id,visitor_id,session_id,occurred_at,url,incoming_json,referrer,user_agent,country,pixel_id FROM tracking_visits WHERE event_id=?"
    )
    .bind(eventId)
    .first<{
      event_id: string
      visitor_id: string
      session_id: string
      occurred_at: string
      url: string
      incoming_json: string
      referrer: string | null
      user_agent: string | null
      country: string | null
      pixel_id: string | null
    }>()
  if (!visit) return
  const gate =
    "EXISTS(SELECT 1 FROM tracking_visits WHERE event_id=? AND summary_recorded=0)"
  await db.batch([
    db
      .prepare(
        `INSERT INTO visit_profiles(visitor_id,first_at,last_at,first_url,last_url,first_params_json,first_referrer,first_user_agent,country,page_views) SELECT ?,?,?,?,?,?,?,?,?,1 WHERE ${gate} ON CONFLICT(visitor_id) DO UPDATE SET first_url=CASE WHEN excluded.first_at < first_at THEN excluded.first_url ELSE first_url END,first_params_json=CASE WHEN excluded.first_at < first_at THEN excluded.first_params_json ELSE first_params_json END,first_referrer=CASE WHEN excluded.first_at < first_at THEN excluded.first_referrer ELSE first_referrer END,first_user_agent=CASE WHEN excluded.first_at < first_at THEN excluded.first_user_agent ELSE first_user_agent END,first_at=MIN(first_at,excluded.first_at),last_at=MAX(last_at,excluded.last_at),last_url=CASE WHEN excluded.last_at >= last_at THEN excluded.last_url ELSE last_url END,page_views=page_views+1`
      )
      .bind(
        visit.visitor_id,
        visit.occurred_at,
        visit.occurred_at,
        visit.url,
        visit.url,
        visit.incoming_json,
        visit.referrer,
        visit.user_agent,
        visit.country,
        eventId
      ),
    db
      .prepare(
        `INSERT INTO visit_sessions(visitor_id,session_id,first_at,last_at) SELECT ?,?,?,? WHERE ${gate} ON CONFLICT(visitor_id,session_id) DO UPDATE SET first_at=MIN(first_at,excluded.first_at),last_at=MAX(last_at,excluded.last_at)`
      )
      .bind(
        visit.visitor_id,
        visit.session_id,
        visit.occurred_at,
        visit.occurred_at,
        eventId
      ),
    db
      .prepare(
        "UPDATE visit_profiles SET sessions=(SELECT COUNT(*) FROM visit_sessions WHERE visitor_id=?) WHERE visitor_id=?"
      )
      .bind(visit.visitor_id, visit.visitor_id),
    ...(visit.pixel_id
      ? [
          db
            .prepare(
              `INSERT INTO visit_pixel_profiles(visitor_id,pixel_id,first_at,last_at) SELECT ?,?,?,? WHERE ${gate} ON CONFLICT(visitor_id,pixel_id) DO UPDATE SET first_at=MIN(first_at,excluded.first_at),last_at=MAX(last_at,excluded.last_at)`
            )
            .bind(
              visit.visitor_id,
              visit.pixel_id,
              visit.occurred_at,
              visit.occurred_at,
              eventId
            ),
        ]
      : []),
    db
      .prepare("UPDATE tracking_visits SET summary_recorded=1 WHERE event_id=?")
      .bind(eventId),
  ])
}
export async function linkPurchase(
  db: D1Database,
  provider: string,
  externalId: string,
  source: string
) {
  const sale = await db
    .prepare(
      "SELECT id,status, product_id, visitor_id, occurred_at, pixel_id, pixel_resolved, attributed_visit_id FROM sales WHERE provider = ? AND external_id = ? AND source_id = ?"
    )
    .bind(provider, externalId, source)
    .first<{
      id: string
      status: string
      product_id: string | null
      visitor_id: string | null
      occurred_at: string
      pixel_id: string | null
      pixel_resolved: number
      attributed_visit_id: string | null
    }>()
  if (!sale || !["approved", "refunded", "chargeback"].includes(sale.status))
    return
  const pixel = sale.pixel_resolved
    ? sale.pixel_id
    : ((await productPixel(db, provider, source, sale.product_id))?.pixel_id ??
      null)
  const visit = sale.attributed_visit_id
    ? null
    : await recoverAttribution(db, sale.visitor_id, sale.occurred_at, pixel)
  await db
    .prepare(
      "UPDATE sales SET pixel_id = CASE WHEN pixel_resolved=0 THEN ? ELSE pixel_id END, pixel_resolved=1,visit_link_checked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), attributed_visit_id = COALESCE(attributed_visit_id, ?), visit_snapshot_json = COALESCE(visit_snapshot_json, ?) WHERE id = ?"
    )
    .bind(
      pixel,
      visit?.event_id ?? null,
      visit
        ? JSON.stringify({
            event_id: visit.event_id,
            url: visit.url,
            occurred_at: visit.occurred_at,
            pixel_id: visit.pixel_id,
            utms: JSON.parse(visit.utms_json),
          })
        : null,
      sale.id
    )
    .run()
}
export const visitRoutes = new Hono<WorkerBindings>()
visitRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store")
  await next()
})
visitRoutes.get("/", async (c) => {
  const from = c.req.query("from") ?? "",
    to = c.req.query("to") ?? ""
  if (!isDateRangeWithinLimit(from, to))
    return c.json({ error: "Informe um período válido de até 120 dias." }, 400)
  const [start, end] = visitPeriod(from, to)
  const page = Math.max(
    1,
    Math.min(10000, Math.floor(Number(c.req.query("page"))) || 1)
  )
  const clauses = [
      "EXISTS(SELECT 1 FROM visit_sessions vs WHERE vs.visitor_id=v.visitor_id AND vs.last_at >= ? AND vs.first_at <= ?)",
    ],
    values: (string | number)[] = [start, end]
  const pixel = c.req.query("pixelId"),
    query = c.req.query("query")?.slice(0, 100),
    converted = c.req.query("converted"),
    source = c.req.query("source")?.slice(0, 100)
  if (pixel) {
    clauses.push(
      "EXISTS(SELECT 1 FROM visit_pixel_profiles p WHERE p.visitor_id = v.visitor_id AND p.pixel_id = ? AND p.last_at >= ? AND p.first_at <= ?)"
    )
    values.push(pixel, start, end)
  }
  if (query) {
    clauses.push(
      "(instr(lower(v.visitor_id), lower(?)) > 0 OR instr(lower(v.first_url), lower(?)) > 0 OR instr(lower(v.first_params_json), lower(?)) > 0 OR EXISTS(SELECT 1 FROM tracking_events eq WHERE eq.visitor_id=v.visitor_id AND (instr(lower(eq.utms_json), lower(?)) > 0 OR instr(lower(eq.url), lower(?)) > 0)))"
    )
    values.push(query, query, query, query, query)
  }
  if (source) {
    clauses.push(
      "(json_extract(v.first_params_json, '$.utm_source') = ? OR EXISTS(SELECT 1 FROM tracking_visits sv WHERE sv.visitor_id=v.visitor_id AND json_extract(sv.incoming_json,'$.utm_source')=?))"
    )
    values.push(source, source)
  }
  if (converted === "yes" || converted === "no")
    clauses.push(
      `${converted === "no" ? "NOT " : ""}EXISTS(SELECT 1 FROM sales s WHERE s.visitor_id = v.visitor_id AND s.status IN ('approved','refunded','chargeback'))`
    )
  const where = clauses.join(" AND ")
  const [rows, total] = await Promise.all([
    c.env.DB.prepare(
      `SELECT v.*, (SELECT COUNT(*) FROM sales s WHERE s.visitor_id = v.visitor_id AND s.status = 'approved') AS purchases, (SELECT COUNT(*) FROM sales s WHERE s.visitor_id = v.visitor_id AND s.status IN ('refunded','chargeback')) AS reversed, (SELECT group_concat(p.name, ', ') FROM visit_pixel_profiles vp JOIN capi_pixels p ON p.id=vp.pixel_id WHERE vp.visitor_id=v.visitor_id) AS pixels FROM visit_profiles v WHERE ${where} ORDER BY last_at DESC, visitor_id LIMIT 30 OFFSET ?`
    )
      .bind(...values, (page - 1) * 30)
      .all(),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS total FROM visit_profiles v WHERE ${where}`
    )
      .bind(...values)
      .first<{ total: number }>(),
  ])
  return c.json({ rows: rows.results, total: total?.total ?? 0, page })
})
visitRoutes.get("/:id", async (c) => {
  const id = c.req.param("id")
  const profile = await c.env.DB.prepare(
    "SELECT * FROM visit_profiles WHERE visitor_id = ?"
  )
    .bind(id)
    .first()
  if (!profile) return c.json({ error: "Visitante não encontrado." }, 404)
  const [events, sales, visits, orderEvents] = await Promise.all([
    c.env.DB.prepare(
      "SELECT e.*,p.name AS pixel_name FROM tracking_events e LEFT JOIN capi_pixels p ON p.id=e.pixel_id WHERE visitor_id=? ORDER BY occurred_at DESC LIMIT 200"
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      "SELECT id, external_id, product_name, status, occurred_at, last_event_at, amount_brl, pixel_id, attributed_visit_id, visit_snapshot_json FROM sales WHERE visitor_id=? ORDER BY occurred_at DESC LIMIT 200"
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      "SELECT event_id,incoming_json,referrer,user_agent,pixel_id FROM tracking_visits WHERE visitor_id=? ORDER BY occurred_at DESC LIMIT 200"
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      "SELECT s.id,s.external_id,s.product_name,h.status,h.occurred_at,h.received_at,s.last_event_at,s.amount_brl,s.attributed_visit_id,s.visit_snapshot_json FROM sale_journey_events h JOIN sales s ON s.id=h.sale_id WHERE s.visitor_id=? ORDER BY h.occurred_at DESC LIMIT 200"
    )
      .bind(id)
      .all(),
  ])
  return c.json({
    orderEvents: orderEvents.results,
    profile,
    events: events.results,
    sales: sales.results,
    visits: visits.results,
    retentionDays: 90,
    limit: 200,
  })
})
