CREATE TABLE product_sku_counters (
    prefix text PRIMARY KEY CHECK (prefix ~ '^[A-Z]{2}$'),
    last_number bigint NOT NULL CHECK (last_number >= 0)
);

CREATE TABLE product_sku_registry (
    sku text PRIMARY KEY CHECK (sku ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
    reservation_id uuid UNIQUE,
    reserved_by uuid REFERENCES users(id),
    claimed_at timestamptz,
    CHECK ((reservation_id IS NULL) = (reserved_by IS NULL)),
    CHECK (claimed_at IS NULL OR reservation_id IS NOT NULL)
);

INSERT INTO product_sku_registry (sku)
SELECT sku FROM products
UNION
SELECT code.sku
FROM audit_log AS history
CROSS JOIN LATERAL (VALUES (history.before_data ->> 'sku'), (history.after_data ->> 'sku')) AS code(sku)
WHERE history.entity = 'product' AND code.sku ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$';

ALTER TABLE products ADD CONSTRAINT products_sku_registry_fk
  FOREIGN KEY (sku) REFERENCES product_sku_registry(sku);
