ALTER TABLE products
  ADD COLUMN unit text NOT NULL DEFAULT 'unit'
    CHECK (unit IN ('unit', 'liter', 'pound', 'kilogram')),
  ALTER COLUMN stock TYPE numeric(12, 3),
  ADD CONSTRAINT products_unit_stock_integer
    CHECK (unit <> 'unit' OR stock = trunc(stock));

CREATE INDEX products_category_active_idx ON products (category)
  WHERE deleted_at IS NULL;
