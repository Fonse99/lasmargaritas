import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { AppError } from "@/shared/errors";
import type { User } from "@/shared/models";
import { transaction } from "@/server/db";

export function digest(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

type Change = Readonly<{
  action: string;
  entity: "product" | "user";
  entityId: string;
  before: object | null;
  after: object | null;
}>;

export async function audit(client: PoolClient, actor: User, change: Change) {
  await client.query(
    `INSERT INTO audit_log (actor_id, actor_username, action, entity, entity_id, before_data, after_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      actor.id,
      actor.username,
      change.action,
      change.entity,
      change.entityId,
      change.before,
      change.after,
    ],
  );
}

type MutationResult = Readonly<{ status: number; data: object }>;
type MutationRequest = Readonly<{
  actor: User;
  key: string;
  fingerprint: string;
}>;

export function mutate(
  request: MutationRequest,
  work: (client: PoolClient) => Promise<MutationResult>,
) {
  const { actor, key, fingerprint } = request;
  return transaction(async (client) => {
    const claim = await client.query(
      `INSERT INTO idempotency_keys (actor_id, request_key, fingerprint)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [actor.id, key, fingerprint],
    );
    if (!claim.rowCount) {
      const { rows } = await client.query<{
        fingerprint: string;
        status: number;
        response: object;
      }>(
        `SELECT fingerprint, status, response FROM idempotency_keys
         WHERE actor_id = $1 AND request_key = $2`,
        [actor.id, key],
      );
      const saved = rows[0];
      if (!saved || saved.fingerprint !== fingerprint) {
        throw new AppError(
          409,
          "request_conflict",
          "La clave del reintento pertenece a otra operación.",
        );
      }
      return { status: saved.status, data: saved.response };
    }
    const result = await work(client);
    await client.query(
      `UPDATE idempotency_keys SET status = $3, response = $4
       WHERE actor_id = $1 AND request_key = $2`,
      [actor.id, key, result.status, result.data],
    );
    return result;
  });
}
