CREATE TABLE product_imports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL REFERENCES users(id),
    total integer NOT NULL CHECK (total BETWEEN 0 AND 1000),
    processed integer NOT NULL DEFAULT 0 CHECK (processed >= 0 AND processed <= total),
    imported integer NOT NULL DEFAULT 0 CHECK (imported >= 0 AND imported <= processed)
);

CREATE TABLE product_import_rows (
    import_id uuid NOT NULL REFERENCES product_imports(id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 0),
    row_number integer NOT NULL CHECK (row_number >= 2),
    sku text NOT NULL,
    name text NOT NULL,
    payload jsonb,
    reason text,
    PRIMARY KEY (import_id, position),
    UNIQUE (import_id, row_number)
);
