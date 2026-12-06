import type { PoolClient } from "pg";
import { z } from "zod";
import { AppError } from "@/shared/errors";
import { syncBatchSize } from "@/shared/offline-catalog";
import type {
  CatalogHead,
  CatalogSnapshot,
  CatalogChanges,
} from "@/shared/offline-catalog";
import type { Product } from "@/shared/models";
import { database } from "@/server/db";
import { validate } from "@/server/http";

const revision = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,18})$/)
  .refine((value) => value.length < 19 || value <= "9223372036854775807");
const syncQuery = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("head") }),
  z.object({ mode: z.literal("snapshot"), after: z.uuid().optional() }),
  z.object({ mode: z.literal("changes"), after: revision, through: revision }),
]);

const productColumns = `id, sku, name, category, description, unit,
  price::float8 AS price, stock::float8 AS stock, version, updated_at AS "updatedAt"`;

async function snapshot(after: string | undefined): Promise<CatalogSnapshot> {
  const { rows } = await database().query<Product>(
    `SELECT ${productColumns} FROM products WHERE deleted_at IS NULL AND id > $1::uuid
     ORDER BY id LIMIT $2`,
    [after ?? "00000000-0000-0000-0000-000000000000", syncBatchSize + 1],
  );
  const products = rows.slice(0, syncBatchSize);
  return {
    products,
    nextCursor:
      rows.length > syncBatchSize ? (products.at(-1)?.id ?? null) : null,
  };
}

async function changes(
  after: string,
  through: string,
): Promise<CatalogChanges> {
  if (BigInt(after) > BigInt(through)) {
    throw new AppError(
      400,
      "invalid_revision",
      "La revisión del catálogo no es válida.",
    );
  }
  const { rows } = await database().query<{
    revision: string;
    id: string;
    product: Product | null;
  }>(
    `SELECT c.revision::text, c.product_id AS id,
            CASE WHEN p.id IS NULL THEN NULL ELSE to_jsonb(p) END AS product
     FROM catalog_sync_changes c
     LEFT JOIN LATERAL (
       SELECT ${productColumns} FROM products WHERE id = c.product_id AND deleted_at IS NULL
     ) p ON true
     WHERE c.revision > $1::bigint AND c.revision <= $2::bigint
     ORDER BY c.revision LIMIT $3`,
    [after, through, syncBatchSize + 1],
  );
  const more = rows.length > syncBatchSize;
  const batch = rows.slice(0, syncBatchSize);
  return {
    changes: batch.map(({ id, product }) => ({ id, product })),
    revision: more ? (batch.at(-1)?.revision ?? after) : through,
    more,
  };
}

export async function offlineCatalog(params: URLSearchParams) {
  const query = validate(syncQuery, Object.fromEntries(params));
  if (query.mode === "snapshot") return snapshot(query.after);
  if (query.mode === "changes") return changes(query.after, query.through);
  const { rows } = await database().query<CatalogHead>(
    "SELECT instance, revision::text FROM catalog_sync_state",
  );
  if (!rows[0]) throw new Error("Catalog sync state is missing");
  return rows[0];
}

export async function lockOfflineCatalog(client: PoolClient) {
  await client.query("SELECT singleton FROM catalog_sync_state FOR UPDATE");
}
