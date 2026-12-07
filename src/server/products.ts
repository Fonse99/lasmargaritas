import type { PoolClient } from "pg";
import { AppError } from "@/shared/errors";
import type {
  Catalog,
  Product,
  ProductInput,
  ProductSelection,
  User,
} from "@/shared/models";
import type { catalogQuerySchema, categoryQuerySchema } from "@/shared/schemas";
import type { z } from "zod";
import { requireUnchangedSku } from "@/shared/product-code";
import { database } from "@/server/db";
import { audit } from "@/server/mutations";
import { lockOfflineCatalog } from "@/server/offline-catalog";
import { claimReservedSku, registerManualSku } from "@/server/product-codes";
import {
  categoryMarker,
  cursorPage,
  productMarker,
  readCursor,
} from "@/server/cursors";

const columns = `id, sku, name, category, description, unit, price::float8 AS price,
  stock::float8 AS stock, version, updated_at AS "updatedAt"`;

function escapeSearch(query: string) {
  return query.replaceAll(/[\\%_]/g, (character) => `\\${character}`);
}

type CatalogRow = Product & Readonly<{ sortName: string }>;

export async function listProducts(
  query: z.output<typeof catalogQuerySchema>,
): Promise<Catalog> {
  const { q, category, stock, limit } = query;
  const cursor = readCursor(query.cursor, productMarker);
  const { rows } = await database().query<{
    products: readonly CatalogRow[];
    matches: number;
    summary: Catalog["summary"];
  }>(
    `WITH filtered AS NOT MATERIALIZED (
       SELECT ${columns}, lower(name) AS "sortName" FROM products WHERE deleted_at IS NULL
       AND ($1 = '' OR lower(name || ' ' || sku || ' ' || category) LIKE lower('%' || $1 || '%'))
       AND (cardinality($2::text[]) = 0 OR category = ANY($2))
       AND (cardinality($3::text[]) = 0 OR (CASE WHEN stock IS NULL THEN 'untracked'
         WHEN stock = 0 THEN 'soldOut' ELSE 'available' END) = ANY($3))
     ), page_rows AS (
       SELECT * FROM filtered WHERE $4::text IS NULL OR ("sortName", id) > ($4, $5::uuid)
       ORDER BY "sortName", id LIMIT $6
     ), totals AS (
       SELECT count(*)::int AS total, count(*) FILTER (WHERE stock > 0)::int AS available,
         count(*) FILTER (WHERE stock = 0)::int AS "soldOut",
         count(*) FILTER (WHERE stock IS NULL)::int AS untracked FROM products WHERE deleted_at IS NULL
     )
     SELECT (SELECT count(*)::int FROM filtered) AS matches,
       coalesce((SELECT jsonb_agg(page_rows ORDER BY "sortName", id) FROM page_rows), '[]') AS products,
       (SELECT to_jsonb(totals) FROM totals) AS summary`,
    [
      escapeSearch(q),
      category,
      stock,
      cursor?.name ?? null,
      cursor?.id ?? null,
      limit + 1,
    ],
  );
  const result = rows[0];
  if (!result) throw new Error("Catalog result missing");
  const page = cursorPage(result.products, limit, (product) => ({
    name: product.sortName,
    id: product.id,
  }));
  const products = page.items.map(({ sortName, ...product }) => {
    void sortName;
    return product;
  });
  return {
    products,
    matches: result.matches,
    summary: result.summary,
    nextCursor: page.nextCursor,
  };
}

export async function listCategories(
  query: z.output<typeof categoryQuerySchema>,
) {
  const cursor = readCursor(query.cursor, categoryMarker);
  const { rows } = await database().query<{ category: string }>(
    `SELECT DISTINCT category FROM products
     WHERE deleted_at IS NULL AND ($1::text IS NULL OR category > $1)
       AND ($2 = '' OR lower(category) LIKE lower('%' || $2 || '%'))
     ORDER BY category LIMIT $3`,
    [cursor?.category ?? null, escapeSearch(query.q), query.limit + 1],
  );
  return cursorPage(
    rows.map(({ category }) => category),
    query.limit,
    (category) => ({ category }),
  );
}

function editableValues(product: ProductInput) {
  return [
    product.name,
    product.category,
    product.description,
    product.price,
    product.stock,
    product.unit,
  ];
}

function saved(row: Product | undefined) {
  if (!row) throw new Error("Product write returned no row");
  return row;
}

export async function insertProduct(
  client: PoolClient,
  actorId: string,
  input: ProductInput,
  reservationId?: string,
) {
  await lockOfflineCatalog(client);
  if (reservationId) {
    await claimReservedSku(client, {
      sku: input.sku,
      name: input.name,
      actorId,
      reservationId,
    });
  } else {
    await registerManualSku(client, input.sku);
  }
  const { rows } = await client.query<Product>(
    `INSERT INTO products (sku, name, category, description, price, stock, unit)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (sku) WHERE deleted_at IS NULL DO NOTHING
     RETURNING ${columns}`,
    [input.sku, ...editableValues(input)],
  );
  const product = rows[0];
  if (!product)
    throw new AppError(
      409,
      "sku_exists",
      `Ya existe un producto con SKU ${input.sku}.`,
    );
  return product;
}

export async function createProduct(
  client: PoolClient,
  actor: User,
  input: ProductInput,
  reservationId?: string,
) {
  const product = await insertProduct(client, actor.id, input, reservationId);
  await audit(client, actor, {
    action: "CREATE",
    entity: "product",
    entityId: product.id,
    before: null,
    after: product,
  });
  return product;
}

type ProductChange = Readonly<{
  id: string;
  version: number;
  input?: ProductInput;
}>;

export async function changeProduct(
  client: PoolClient,
  actor: User,
  change: ProductChange,
) {
  const { id, version, input } = change;
  await lockOfflineCatalog(client);
  const { rows } = await client.query<Product>(
    `SELECT ${columns} FROM products WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
    [id],
  );
  const before = rows[0];
  if (!before)
    throw new AppError(
      404,
      "product_missing",
      "El producto ya no está disponible en el catálogo.",
    );
  if (before.version !== version) {
    throw new AppError(
      409,
      "version_conflict",
      "Alguien modificó este producto. Actualiza el catálogo antes de guardar.",
    );
  }
  if (!input) {
    await client.query(
      "UPDATE products SET deleted_at = now(), updated_at = now(), version = version + 1 WHERE id = $1",
      [id],
    );
    await audit(client, actor, {
      action: "DELETE",
      entity: "product",
      entityId: id,
      before,
      after: null,
    });
    return { deleted: true };
  }
  requireUnchangedSku(before.sku, input.sku);
  const update = await client.query<Product>(
    `UPDATE products SET name = $2, category = $3, description = $4, price = $5,
     stock = $6, unit = $7, updated_at = now(), version = version + 1 WHERE id = $1 RETURNING ${columns}`,
    [id, ...editableValues(input)],
  );
  const after = saved(update.rows[0]);
  await audit(client, actor, {
    action: "UPDATE",
    entity: "product",
    entityId: id,
    before,
    after,
  });
  return after;
}

export async function deleteProducts(
  client: PoolClient,
  actor: User,
  items: readonly ProductSelection[],
) {
  for (const item of [...items].sort((first, second) =>
    first.id.localeCompare(second.id),
  )) {
    await changeProduct(client, actor, item);
  }
  return { deleted: items.length };
}
