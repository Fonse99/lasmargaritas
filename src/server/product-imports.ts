import { AppError } from "@/shared/errors";
import type { User, ProductInput } from "@/shared/models";
import { automaticImportSku, importBatchSize } from "@/shared/product-import";
import type {
  ImportFailure,
  ImportRow,
  ImportSummary,
} from "@/shared/product-import";
import { cursorPage, readCursor } from "@/server/cursors";
import { database, transaction } from "@/server/db";
import { lockOfflineCatalog } from "@/server/offline-catalog";
import { reserveProductCode } from "@/server/product-codes";
import { createProduct } from "@/server/products";
import type { PoolClient } from "pg";
import { z } from "zod";

const summaryColumns =
  "id, total, processed, imported, processed - imported AS failed";
const errorCursorSchema = z.object({ row: z.number().int().min(2).max(1100) });

function getSummary(summary: ImportSummary | undefined) {
  if (!summary)
    throw new AppError(404, "import_missing", "No se encontró la importación.");
  return summary;
}

export async function startImport(
  client: PoolClient,
  actor: User,
  records: readonly ImportRow[],
) {
  const { rows } = await client.query<ImportSummary>(
    `INSERT INTO product_imports (actor_id, total) VALUES ($1,$2) RETURNING ${summaryColumns}`,
    [actor.id, records.length],
  );
  const job = getSummary(rows[0]);
  if (records.length) {
    await client.query(
      `INSERT INTO product_import_rows (import_id, position, row_number, sku, name, payload, reason)
       SELECT $1, ordinality - 1, (entry ->> 'row')::integer, entry ->> 'sku', entry ->> 'name',
              nullif(entry -> 'product', 'null'::jsonb), entry ->> 'reason'
       FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS records(entry, ordinality)`,
      [job.id, JSON.stringify(records)],
    );
  }
  return job;
}

export async function importStatus(actorId: string, id: string) {
  const { rows } = await database().query<ImportSummary>(
    `SELECT ${summaryColumns} FROM product_imports WHERE id = $1 AND actor_id = $2`,
    [id, actorId],
  );
  return getSummary(rows[0]);
}

async function importProduct(
  client: PoolClient,
  actor: User,
  product: ProductInput,
) {
  await client.query("SAVEPOINT import_row");
  try {
    if (product.sku === automaticImportSku) {
      await lockOfflineCatalog(client);
      const { sku, reservationId } = await reserveProductCode(
        client,
        actor.id,
        product.name,
      );
      await createProduct(
        client,
        actor,
        { ...product, sku },
        { action: "IMPORT", reservationId },
      );
    } else {
      await createProduct(client, actor, product, { action: "IMPORT" });
    }
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await client.query("ROLLBACK TO SAVEPOINT import_row");
    return error.message;
  }
  return null;
}

type PendingRow = Readonly<{
  payload: ProductInput | null;
  reason: string | null;
}>;

async function processImportRow(actor: User, id: string, position: number) {
  return transaction(async (client) => {
    const { rows } = await client.query<ImportSummary>(
      `SELECT ${summaryColumns} FROM product_imports WHERE id = $1 AND actor_id = $2 FOR UPDATE`,
      [id, actor.id],
    );
    const job = getSummary(rows[0]);
    if (job.processed !== position || job.processed === job.total) return job;

    const pending = await client.query<PendingRow>(
      "SELECT payload, reason FROM product_import_rows WHERE import_id = $1 AND position = $2",
      [id, position],
    );
    const row = pending.rows[0];
    if (!row) throw new Error("The import row is missing");
    const reason = row.payload
      ? await importProduct(client, actor, row.payload)
      : row.reason;
    await client.query(
      "UPDATE product_import_rows SET payload = NULL, reason = $3 WHERE import_id = $1 AND position = $2",
      [id, position, reason],
    );
    const updated = await client.query<ImportSummary>(
      `UPDATE product_imports SET processed = processed + 1, imported = imported + $2
       WHERE id = $1 RETURNING ${summaryColumns}`,
      [id, reason === null ? 1 : 0],
    );
    return getSummary(updated.rows[0]);
  });
}

export async function processImport(
  actor: User,
  id: string,
  processed: number,
) {
  let summary = await importStatus(actor.id, id);
  if (summary.processed !== processed) return summary;
  const end = Math.min(processed + importBatchSize, summary.total);
  for (let position = processed; position < end; position = summary.processed) {
    summary = await processImportRow(actor, id, position);
  }
  return summary;
}

export async function importFailures(
  actorId: string,
  id: string,
  limit: number,
  cursor: string | undefined,
) {
  const job = await importStatus(actorId, id);
  const marker = readCursor(cursor, errorCursorSchema);
  const { rows } = await database().query<ImportFailure>(
    `SELECT row_number AS row, sku, name, reason FROM product_import_rows
     WHERE import_id = $1 AND position < $2 AND row_number > $3 AND reason IS NOT NULL
     ORDER BY row_number LIMIT $4`,
    [job.id, job.processed, marker?.row ?? 1, limit + 1],
  );
  return cursorPage(rows, limit, (failure) => ({ row: failure.row }));
}
