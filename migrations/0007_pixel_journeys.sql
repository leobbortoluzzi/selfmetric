ALTER TABLE capi_pixels ADD COLUMN archived_at TEXT;
CREATE TABLE pixel_pages (
  id TEXT PRIMARY KEY,
  pixel_id TEXT NOT NULL REFERENCES capi_pixels(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  match_type TEXT NOT NULL CHECK(match_type IN ('exact','prefix')),
  UNIQUE(url, match_type)
);
CREATE TABLE pixel_products (
  provider TEXT NOT NULL,
  source_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  pixel_id TEXT NOT NULL REFERENCES capi_pixels(id) ON DELETE CASCADE,
  PRIMARY KEY(provider, source_id, product_id)
);
CREATE TABLE pixel_adsets (
  account_id TEXT NOT NULL,
  adset_id TEXT NOT NULL,
  pixel_id TEXT NOT NULL REFERENCES capi_pixels(id) ON DELETE CASCADE,
  origin TEXT NOT NULL DEFAULT 'manual',
  PRIMARY KEY(account_id, adset_id)
);
ALTER TABLE tracking_events ADD COLUMN pixel_id TEXT;
ALTER TABLE tracking_visits ADD COLUMN pixel_id TEXT;
ALTER TABLE tracking_visits ADD COLUMN incoming_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tracking_visits ADD COLUMN referrer TEXT;
ALTER TABLE sales ADD COLUMN pixel_id TEXT;
ALTER TABLE sales ADD COLUMN attributed_visit_id TEXT;
ALTER TABLE sales ADD COLUMN visit_snapshot_json TEXT;
CREATE TABLE visit_profiles (
  visitor_id TEXT PRIMARY KEY,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  first_url TEXT NOT NULL,
  last_url TEXT NOT NULL,
  first_params_json TEXT NOT NULL,
  first_referrer TEXT,
  first_user_agent TEXT,
  country TEXT,
  sessions INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE visit_sessions (
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  PRIMARY KEY(visitor_id, session_id)
);
CREATE TABLE visit_pixel_profiles (
  visitor_id TEXT NOT NULL,
  pixel_id TEXT NOT NULL,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  PRIMARY KEY(visitor_id, pixel_id)
);
CREATE INDEX tracking_events_pixel_date_idx ON tracking_events(pixel_id, occurred_at, visitor_id);
CREATE INDEX tracking_visits_pixel_date_idx ON tracking_visits(pixel_id, occurred_at);
CREATE INDEX visits_last_idx ON visit_profiles(last_at DESC, visitor_id);
CREATE INDEX sales_visitor_idx ON sales(visitor_id, occurred_at);
CREATE INDEX sales_pixel_idx ON sales(pixel_id, attribution_date);
CREATE TABLE meta_connections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_ciphertext TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  checked_at TEXT NOT NULL,
  last_error TEXT,
  accounts_json TEXT NOT NULL DEFAULT '[]'
);
ALTER TABLE ad_accounts ADD COLUMN meta_connection_id TEXT REFERENCES meta_connections(id);
ALTER TABLE tracking_visits ADD COLUMN summary_recorded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracking_visits ADD COLUMN country TEXT;
ALTER TABLE sales ADD COLUMN pixel_resolved INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sales ADD COLUMN visit_link_checked_at TEXT;
ALTER TABLE ad_metrics ADD COLUMN pixel_id TEXT;
CREATE INDEX metrics_pixel_date_idx ON ad_metrics(pixel_id,date,account_id);
CREATE TABLE sale_journey_events (
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(sale_id,status,occurred_at)
);
