-- The old schema separated orders by provider but did not record stores.
-- Reuse this origin only for connections that receive those historical orders.
INSERT INTO webhook_origins (id, provider, name, platform_name)
SELECT DISTINCT 'legacy-' || provider, provider, 'Histórico de vendas',
  CASE provider WHEN 'hotmart' THEN 'Hotmart' ELSE 'Kiwify' END
FROM sales
WHERE source_id = '' AND provider IN ('hotmart', 'kiwify');

UPDATE sales
SET source_id = 'legacy-' || provider,
  platform_name = CASE provider WHEN 'hotmart' THEN 'Hotmart' ELSE 'Kiwify' END
WHERE source_id = '' AND provider IN ('hotmart', 'kiwify');

-- Both generations store v2 ciphertext in the same workspace vault.
INSERT INTO meta_connections (id, name, token_ciphertext, checked_at, accounts_json)
SELECT 'legacy-meta', 'Meta Ads (migrada)', access_token_ciphertext, updated_at,
  (SELECT json_group_array(json_object('id', id, 'name', name))
   FROM ad_accounts WHERE meta_connection_id IS NULL)
FROM integrations
WHERE provider = 'meta' AND access_token_ciphertext LIKE 'v2.%'
  AND (token_expires_at IS NULL OR julianday(token_expires_at) > julianday('now'))
  AND EXISTS (SELECT 1 FROM ad_accounts WHERE meta_connection_id IS NULL);

UPDATE ad_accounts SET meta_connection_id = 'legacy-meta'
WHERE meta_connection_id IS NULL
  AND EXISTS (SELECT 1 FROM meta_connections WHERE id = 'legacy-meta');
