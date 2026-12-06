import type { PoolClient } from "pg";
import { AppError } from "@/shared/errors";
import {
  isProductCodeForName,
  productCodePrefix,
  productCodeReservationMinutes,
} from "@/shared/product-code";
import type { ProductCode } from "@/shared/product-code";

async function lockCounter(client: PoolClient, prefix: string) {
  await client.query(
    `INSERT INTO product_sku_counters (prefix, last_number) VALUES ($1, 0)
     ON CONFLICT (prefix) DO NOTHING`,
    [prefix],
  );
  const { rows } = await client.query<{ number: string }>(
    `SELECT next_candidate::text AS number FROM product_sku_counters
     WHERE prefix = $1 FOR UPDATE`,
    [prefix],
  );
  const counter = rows[0];
  if (!counter) throw new Error("The SKU counter is missing");
  return counter.number;
}

async function firstFreeNumber(
  client: PoolClient,
  prefix: string,
  start: string,
  includeReservations: boolean,
) {
  // In a contiguous run, each occupied number equals the starting point plus
  // its zero-based position. The first larger value reveals the first gap.
  const { rows } = await client.query<{ number: string }>(
    `WITH codes AS (
       SELECT CASE WHEN sku ~ '^[A-Z]{2}-(0|[1-9][0-9]{0,17})$'
                   THEN substring(sku FROM 4)::bigint END AS number
       FROM product_sku_registry
       WHERE left(sku, 3) = $1 || '-'
         AND (reservation_id IS NULL OR claimed_at IS NOT NULL
              OR ($3::boolean AND expires_at > statement_timestamp()))
     ), occupied AS (
       SELECT number, $2::bigint + row_number() OVER (ORDER BY number) - 1 AS expected
       FROM codes WHERE number >= $2::bigint
     )
     SELECT coalesce(min(expected) FILTER (WHERE number > expected),
                     $2::bigint + count(*))::text AS number
     FROM occupied`,
    [prefix, start, includeReservations],
  );
  const first = rows[0];
  if (!first) throw new Error("The next SKU is missing");
  return first.number;
}

export async function reserveProductCode(
  client: PoolClient,
  actorId: string,
  name: string,
) {
  const prefix = productCodePrefix(name);
  if (prefix.length !== 2) {
    throw new AppError(
      422,
      "code_prefix",
      "Escribe un nombre con al menos dos letras para generar un código.",
    );
  }
  const start = await lockCounter(client, prefix);
  for (;;) {
    const number = await firstFreeNumber(client, prefix, start, true);
    const { rows } = await client.query<ProductCode>(
      `INSERT INTO product_sku_registry (sku, reservation_id, reserved_by, expires_at)
       VALUES ($1, gen_random_uuid(), $2, statement_timestamp() + make_interval(mins => $3))
       ON CONFLICT (sku) DO UPDATE SET reservation_id = excluded.reservation_id,
         reserved_by = excluded.reserved_by, expires_at = excluded.expires_at
       WHERE product_sku_registry.reservation_id IS NOT NULL
         AND product_sku_registry.claimed_at IS NULL
         AND (product_sku_registry.expires_at IS NULL OR product_sku_registry.expires_at <= statement_timestamp())
       RETURNING sku, reservation_id AS "reservationId"`,
      [`${prefix}-${number}`, actorId, productCodeReservationMinutes],
    );
    const code = rows[0];
    if (code) return code;
    // A manual SKU may have been inserted after finding the candidate.
  }
}

export async function releaseProductCode(
  client: PoolClient,
  actorId: string,
  reservationId: string,
) {
  const result = await client.query(
    `DELETE FROM product_sku_registry
     WHERE reservation_id = $1 AND reserved_by = $2 AND claimed_at IS NULL`,
    [reservationId, actorId],
  );
  return { released: Boolean(result.rowCount) };
}

export async function registerManualSku(client: PoolClient, sku: string) {
  await client.query(
    `INSERT INTO product_sku_registry (sku) VALUES ($1)
     ON CONFLICT (sku) DO UPDATE SET reservation_id = NULL, reserved_by = NULL, expires_at = NULL
     WHERE product_sku_registry.reservation_id IS NOT NULL
         AND product_sku_registry.claimed_at IS NULL
         AND (product_sku_registry.expires_at IS NULL OR product_sku_registry.expires_at <= statement_timestamp())`,
    [sku],
  );
  const { rows } = await client.query<{ reserved: boolean }>(
    "SELECT reservation_id IS NOT NULL AS reserved FROM product_sku_registry WHERE sku = $1",
    [sku],
  );
  if (!rows[0]) throw new Error("The SKU registry entry is missing");
  if (rows[0].reserved) {
    throw new AppError(
      409,
      "sku_reserved",
      "Ese código fue reservado por el sistema. Usa otro SKU o genera un nuevo código.",
    );
  }
}

type ReservedSkuClaim = Readonly<{
  actorId: string;
  name: string;
  sku: string;
  reservationId: string;
}>;

export async function claimReservedSku(
  client: PoolClient,
  claim: ReservedSkuClaim,
) {
  const { actorId, name, sku, reservationId } = claim;
  if (!isProductCodeForName(sku, name)) {
    throw new AppError(
      422,
      "code_prefix",
      "El código reservado corresponde a otro prefijo. Genera otro con el nombre actual.",
    );
  }
  const prefix = productCodePrefix(name);
  const start = await lockCounter(client, prefix);
  const result = await client.query(
    `UPDATE product_sku_registry SET claimed_at = statement_timestamp(), expires_at = NULL
     WHERE sku = $1 AND reservation_id = $2 AND reserved_by = $3 AND claimed_at IS NULL`,
    [sku, reservationId, actorId],
  );
  if (!result.rowCount) {
    throw new AppError(
      409,
      "sku_reservation_invalid",
      "La reserva ya no está disponible. Pulsa Generar código para continuar.",
    );
  }
  const next = await firstFreeNumber(client, prefix, start, false);
  await client.query(
    "UPDATE product_sku_counters SET next_candidate = $2 WHERE prefix = $1",
    [prefix, next],
  );
}
