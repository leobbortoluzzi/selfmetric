CREATE TABLE sales_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL CHECK (provider IN ('hotmart', 'kiwify', 'cakto', 'kirvano', 'cartpanda', 'mundpay', 'generic')),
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
  source_id TEXT NOT NULL DEFAULT '',
  webhook_id TEXT,
  platform_name TEXT,
  UNIQUE(provider, source_id, external_id)
);
INSERT INTO sales_new (id, provider, external_id, status, product_id, product_name, currency, amount_minor, amount_brl, occurred_at, attribution_date, account_id, campaign_id, adset_id, ad_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, updated_at, last_event_at, net_explicit, gross_minor, gross_currency, gross_brl, payment_method, installments, is_recurring, sale_type, visitor_id, src) SELECT id, provider, external_id, status, product_id, product_name, currency, amount_minor, amount_brl, occurred_at, attribution_date, account_id, campaign_id, adset_id, ad_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, updated_at, last_event_at, net_explicit, gross_minor, gross_currency, gross_brl, payment_method, installments, is_recurring, sale_type, visitor_id, src FROM sales;
DROP TABLE sales;
ALTER TABLE sales_new RENAME TO sales;
CREATE INDEX sales_date_idx ON sales(attribution_date, status);
CREATE INDEX sales_campaign_idx ON sales(campaign_id, attribution_date);
CREATE INDEX sales_source_idx ON sales(source_id, external_id);

CREATE TABLE webhook_origins (id TEXT PRIMARY KEY, provider TEXT NOT NULL, name TEXT NOT NULL, platform_name TEXT NOT NULL);
CREATE TABLE webhook_connections (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL,
 platform_name TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES webhook_origins(id),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused')),
 token_hash TEXT NOT NULL UNIQUE, token_ciphertext TEXT NOT NULL,
 secret_ciphertext TEXT, auth_mode TEXT NOT NULL DEFAULT 'url',
 draft_json TEXT NOT NULL, active_version TEXT,
 created_at TEXT NOT NULL, last_received_at TEXT, deleted_at TEXT
);
CREATE TABLE webhook_versions (
 id TEXT PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES webhook_connections(id),
 config_json TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE webhook_sessions (
 id TEXT PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES webhook_connections(id),
 token_hash TEXT NOT NULL UNIQUE, token_ciphertext TEXT NOT NULL,
 expires_at TEXT NOT NULL, stopped_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE webhook_samples (
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES webhook_sessions(id) ON DELETE CASCADE,
 payload_ciphertext TEXT NOT NULL, received_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE webhook_deliveries (
 id TEXT PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES webhook_connections(id),
 version_id TEXT NOT NULL REFERENCES webhook_versions(id), source_id TEXT NOT NULL,
 payload_ciphertext TEXT, status TEXT NOT NULL DEFAULT 'pending',
 cursor INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
 result_json TEXT NOT NULL DEFAULT '[]', error TEXT, lease_until TEXT,
 received_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX webhook_deliveries_pending_idx ON webhook_deliveries(status, updated_at);
