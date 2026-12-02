CREATE TABLE sales_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL CHECK (provider IN ('hotmart', 'kiwify', 'cakto', 'kirvano', 'generic')),
  external_id TEXT NOT NULL,
  status TEXT NOT NULL,
  product_id TEXT,
  product_name TEXT NOT NULL DEFAULT 'Produto não identificado',
  currency TEXT NOT NULL DEFAULT 'BRL',
  amount_minor INTEGER NOT NULL DEFAULT 0,
  amount_brl REAL,
  occurred_at TEXT NOT NULL,
  attribution_date TEXT NOT NULL,
  account_id TEXT,
  campaign_id TEXT,
  adset_id TEXT,
  ad_id TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_event_at TEXT,
  net_explicit INTEGER NOT NULL DEFAULT 0,
  gross_minor INTEGER,
  gross_currency TEXT,
  gross_brl REAL,
  payment_method TEXT,
  installments INTEGER,
  is_recurring INTEGER NOT NULL DEFAULT 0,
  sale_type TEXT NOT NULL DEFAULT 'producer',
  visitor_id TEXT,
  src TEXT,
  UNIQUE(provider, external_id)
);

INSERT INTO sales_new (id, provider, external_id, status, product_id, product_name, currency, amount_minor, amount_brl, occurred_at, attribution_date, account_id, campaign_id, adset_id, ad_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, updated_at, last_event_at) SELECT id, provider, external_id, status, product_id, product_name, currency, amount_minor, amount_brl, occurred_at, attribution_date, account_id, campaign_id, adset_id, ad_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, updated_at, last_event_at FROM sales;
DROP TABLE sales;
ALTER TABLE sales_new RENAME TO sales;
CREATE INDEX IF NOT EXISTS sales_date_idx ON sales(attribution_date, status);
CREATE INDEX IF NOT EXISTS sales_campaign_idx ON sales(campaign_id, attribution_date);
CREATE INDEX IF NOT EXISTS sales_adset_idx ON sales(adset_id, attribution_date);
CREATE INDEX IF NOT EXISTS sales_ad_idx ON sales(ad_id, attribution_date);
CREATE INDEX IF NOT EXISTS sales_account_idx ON sales(account_id, attribution_date);


CREATE TABLE tracking_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  domains_json TEXT NOT NULL DEFAULT '[]',
  checkout_domains_json TEXT NOT NULL DEFAULT '[]',
  window_days INTEGER NOT NULL DEFAULT 30,
  model TEXT NOT NULL DEFAULT 'last',
  rules_json TEXT NOT NULL DEFAULT '{}',
  auto_sync INTEGER NOT NULL DEFAULT 0
);
INSERT INTO tracking_settings (id) VALUES (1);
CREATE TABLE tracking_visits (
  event_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  url TEXT NOT NULL,
  utms_json TEXT NOT NULL,
  attributed_at TEXT,
  fbp TEXT,
  fbc TEXT,
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX tracking_visits_visitor_idx ON tracking_visits(visitor_id, occurred_at);
CREATE TABLE tracking_events (
  event_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  type TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  url TEXT NOT NULL,
  utms_json TEXT NOT NULL
);
CREATE INDEX tracking_events_date_idx ON tracking_events(occurred_at, type);
CREATE TABLE capi_pixels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pixel_id TEXT NOT NULL,
  token_ciphertext TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  value_type TEXT NOT NULL DEFAULT 'net',
  ip_rule TEXT NOT NULL DEFAULT 'fallback',
  events_json TEXT NOT NULL DEFAULT '["Purchase"]',
  test_code TEXT
);
CREATE TABLE capi_deliveries (
  id TEXT PRIMARY KEY,
  pixel_id TEXT NOT NULL REFERENCES capi_pixels(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  payload_ciphertext TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  lease_until TEXT,
  last_error TEXT,
  sent_at TEXT,
  UNIQUE(pixel_id, event_id, event_name)
);
CREATE INDEX capi_deliveries_pending_idx ON capi_deliveries(status, next_attempt_at);
