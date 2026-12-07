ALTER TABLE product_imports
    ADD COLUMN file_name text CHECK (char_length(file_name) BETWEEN 1 AND 255);

INSERT INTO audit_log (actor_id, actor_username, action, entity, entity_id, after_data)
SELECT job.actor_id, actor.username, 'IMPORT', 'product_import', job.id,
       jsonb_build_object(
           'total', job.total,
           'imported', job.imported,
           'failed', job.total - job.imported,
           'historical', true
       )
FROM product_imports AS job
JOIN users AS actor ON actor.id = job.actor_id
WHERE job.processed = job.total;

CREATE FUNCTION audit_completed_product_import() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.processed = NEW.processed THEN
        RETURN NULL;
    END IF;

    INSERT INTO audit_log (actor_id, actor_username, action, entity, entity_id, after_data)
    SELECT NEW.actor_id, actor.username, 'IMPORT', 'product_import', NEW.id,
           jsonb_build_object(
               'fileName', NEW.file_name,
               'total', NEW.total,
               'imported', NEW.imported,
               'failed', NEW.total - NEW.imported
           )
    FROM users AS actor
    WHERE actor.id = NEW.actor_id;

    RETURN NULL;
END;
$$;

CREATE TRIGGER audit_completed_product_import
AFTER INSERT OR UPDATE OF processed ON product_imports
FOR EACH ROW WHEN (NEW.processed = NEW.total)
EXECUTE FUNCTION audit_completed_product_import();
