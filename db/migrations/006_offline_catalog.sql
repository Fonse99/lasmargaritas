CREATE TABLE catalog_sync_state (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    instance uuid NOT NULL DEFAULT gen_random_uuid(),
    revision bigint NOT NULL DEFAULT 0
);

INSERT INTO catalog_sync_state DEFAULT VALUES;

CREATE TABLE catalog_sync_changes (
    revision bigint PRIMARY KEY,
    product_id uuid NOT NULL
);

CREATE FUNCTION track_catalog_sync_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    change_revision bigint;
BEGIN
    -- The row lock orders published revisions by transaction commit.
    UPDATE catalog_sync_state SET revision = revision + 1
      RETURNING revision INTO change_revision;
    INSERT INTO catalog_sync_changes (revision, product_id)
      VALUES (change_revision, CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END);
    RETURN NULL;
END;
$$;

CREATE TRIGGER track_catalog_sync_change
AFTER INSERT OR UPDATE OR DELETE ON products
FOR EACH ROW EXECUTE FUNCTION track_catalog_sync_change();
