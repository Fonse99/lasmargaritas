ALTER TABLE product_sku_counters
  ADD COLUMN next_candidate bigint NOT NULL DEFAULT 0 CHECK (next_candidate >= 0);

ALTER TABLE product_sku_registry ADD COLUMN expires_at timestamptz;

UPDATE product_sku_registry
SET expires_at = statement_timestamp()
WHERE reservation_id IS NOT NULL AND claimed_at IS NULL;

ALTER TABLE product_sku_registry
  ADD CONSTRAINT product_sku_registry_expiry_check
  CHECK (expires_at IS NULL OR (reservation_id IS NOT NULL AND claimed_at IS NULL));

CREATE INDEX product_sku_registry_prefix_idx ON product_sku_registry (left(sku, 3));
