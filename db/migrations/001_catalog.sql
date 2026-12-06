CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,32}$'),
    display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 80),
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('admin', 'staff')),
    active boolean NOT NULL DEFAULT true,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE module_permissions (
    user_id uuid NOT NULL REFERENCES users(id),
    module text NOT NULL CHECK (module <> ''),
    can_read boolean NOT NULL DEFAULT false,
    can_write boolean NOT NULL DEFAULT false,
    can_delete boolean NOT NULL DEFAULT false,
    PRIMARY KEY (user_id, module),
    CHECK (can_read OR NOT (can_write OR can_delete))
);

CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id),
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE login_limits (
    subject text PRIMARY KEY,
    attempts integer NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE TABLE products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sku text NOT NULL CHECK (sku ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
    name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
    category text NOT NULL CHECK (char_length(category) BETWEEN 2 AND 64),
    description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 350),
    price numeric(11,2) NOT NULL CHECK (price >= 0),
    stock integer CHECK (stock BETWEEN 0 AND 100000000),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
);
CREATE UNIQUE INDEX products_sku_active_idx ON products (sku) WHERE deleted_at IS NULL;
CREATE INDEX products_name_active_idx ON products (lower(name), id) WHERE deleted_at IS NULL;
CREATE INDEX products_search_active_idx ON products USING gin (
    lower(name || ' ' || sku || ' ' || category) gin_trgm_ops
) WHERE deleted_at IS NULL;

CREATE TABLE audit_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id uuid NOT NULL REFERENCES users(id),
    actor_username text NOT NULL,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id uuid NOT NULL,
    before_data jsonb,
    after_data jsonb,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX audit_date_idx ON audit_log (occurred_at DESC, id DESC);

CREATE TABLE idempotency_keys (
    actor_id uuid NOT NULL REFERENCES users(id),
    request_key uuid NOT NULL,
    fingerprint text NOT NULL,
    status integer,
    response jsonb,
    PRIMARY KEY (actor_id, request_key)
);
