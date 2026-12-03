CREATE TABLE IF NOT EXISTS queue_failure_observations (
  message_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  workload TEXT NOT NULL CHECK (workload IN ('webhook_ingest', 'meta_sync', 'fx_rate')),
  exhausted INTEGER NOT NULL CHECK (exhausted IN (0, 1)),
  observed_at TEXT NOT NULL,
  PRIMARY KEY (message_id, attempt)
);
CREATE INDEX IF NOT EXISTS queue_failure_observations_time_idx
  ON queue_failure_observations (observed_at, workload, exhausted);
CREATE INDEX IF NOT EXISTS webhook_deliveries_queue_open_idx
  ON webhook_deliveries (received_at) WHERE status IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS sync_runs_meta_queue_open_idx
  ON sync_runs (created_at) WHERE type = 'meta' AND status IN ('queued', 'running');
CREATE INDEX IF NOT EXISTS sync_runs_meta_queue_failed_idx
  ON sync_runs (completed_at) WHERE type = 'meta' AND status IN ('failed', 'partial');

CREATE TABLE IF NOT EXISTS scheduled_job_runs (
  job TEXT PRIMARY KEY CHECK (job IN ('tracking', 'capi', 'webhooks', 'retention')),
  scheduled_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'failed')),
  last_success_at TEXT,
  changes_json TEXT
);
CREATE INDEX IF NOT EXISTS tracking_visits_retention_idx ON tracking_visits (occurred_at);
CREATE INDEX IF NOT EXISTS capi_deliveries_retention_idx ON capi_deliveries (sent_at) WHERE status = 'sent';
CREATE INDEX IF NOT EXISTS webhook_deliveries_retention_idx ON webhook_deliveries (received_at)
  WHERE payload_ciphertext IS NOT NULL AND status NOT IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS webhook_samples_retention_idx ON webhook_samples (expires_at);
CREATE INDEX IF NOT EXISTS webhook_sessions_retention_idx ON webhook_sessions (expires_at);
