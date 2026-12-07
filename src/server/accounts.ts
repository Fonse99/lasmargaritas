import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { hashPassword, verifyPassword } from "../../scripts/password.mjs";
import { AppError } from "@/shared/errors";
import type { AccountInput, AuditEntry, User } from "@/shared/models";
import { database } from "@/server/db";
import {
  auditMarker,
  cursorPage,
  readCursor,
  userMarker,
} from "@/server/cursors";
import { audit, digest } from "@/server/mutations";

const accountColumns = `u.id, u.username, u.display_name AS "displayName", u.role, u.active, u.version,
  jsonb_build_object('read', coalesce(p.can_read, false), 'write', coalesce(p.can_write, false),
    'delete', coalesce(p.can_delete, false)) AS permissions`;
const accountJoin =
  "LEFT JOIN module_permissions p ON p.user_id = u.id AND p.module = 'products'";
const sessionSeconds = 12 * 60 * 60;
export const sessionCookie = "catalog_session";

export async function currentUser(token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { rows } = await database().query<User>(
    `SELECT ${accountColumns} FROM sessions s JOIN users u ON u.id = s.user_id ${accountJoin}
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
    [digest(token)],
  );
  return rows[0] ?? null;
}

export function authorize(
  user: User | null,
  permission: "read" | "write" | "delete" | "admin",
): User {
  if (!user)
    throw new AppError(401, "login_required", "Inicia sesión para continuar.");
  if (
    user.role === "admin" ||
    (permission !== "admin" && user.permissions[permission])
  )
    return user;
  throw new AppError(
    403,
    "forbidden",
    "No tienes permiso para realizar esta operación.",
  );
}

async function recordAttempt(subject: string) {
  const { rows } = await database().query<{ attempts: number }>(
    `INSERT INTO login_limits (subject, attempts, expires_at) VALUES ($1, 1, now() + interval '15 minutes')
     ON CONFLICT (subject) DO UPDATE SET
       attempts = CASE WHEN login_limits.expires_at <= now() THEN 1 ELSE least(login_limits.attempts + 1, 1000) END,
       expires_at = CASE WHEN login_limits.expires_at <= now() THEN excluded.expires_at ELSE login_limits.expires_at END
     RETURNING attempts`,
    [subject],
  );
  return rows[0]?.attempts ?? 1000;
}

export async function startSession(
  username: string,
  password: string,
  address: string,
) {
  const addressKey = `address:${digest(address)}`;
  const userKey = `user:${digest(username)}`;
  if (
    (await recordAttempt(addressKey)) > 30 ||
    (await recordAttempt(userKey)) > 8
  ) {
    throw new AppError(
      429,
      "rate_limit",
      "Demasiados intentos. Vuelve a probar en 15 minutos.",
    );
  }
  const { rows } = await database().query<{ id: string; hash: string }>(
    "SELECT id, password_hash AS hash FROM users WHERE username = $1 AND active",
    [username],
  );
  const account = rows[0];
  const valid = await verifyPassword(password, account?.hash);
  if (!account || !valid)
    throw new AppError(
      401,
      "invalid_credentials",
      "Usuario o contraseña incorrectos.",
    );
  const token = randomBytes(32).toString("hex");
  const insert = await database().query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     SELECT $1, id, now() + make_interval(secs => $2)
     FROM users WHERE id = $3 AND password_hash = $4 AND active`,
    [digest(token), sessionSeconds, account.id, account.hash],
  );
  if (!insert.rowCount)
    throw new AppError(
      401,
      "invalid_credentials",
      "Usuario o contraseña incorrectos.",
    );
  await database().query(
    "DELETE FROM login_limits WHERE subject = $1 OR expires_at <= now()",
    [userKey],
  );
  await database().query("DELETE FROM sessions WHERE expires_at <= now()");
  return { token, sessionSeconds };
}

export async function endSession(token: string | undefined) {
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await database().query("DELETE FROM sessions WHERE token_hash = $1", [
      digest(token),
    ]);
  }
}

type ListQuery = Readonly<{ limit: number; cursor?: string | undefined }>;

export async function listAccounts(query: ListQuery) {
  const cursor = readCursor(query.cursor, userMarker);
  const { rows } = await database().query<User>(
    `SELECT ${accountColumns} FROM users u ${accountJoin}
     WHERE $1::text IS NULL OR u.username > $1 ORDER BY u.username LIMIT $2`,
    [cursor?.username ?? null, query.limit + 1],
  );
  return cursorPage(rows, query.limit, ({ username }) => ({ username }));
}

type AccountChange = Readonly<{
  id?: string;
  version?: number;
  input: AccountInput;
  passwordHash: string | null;
}>;

export async function accountChange(
  input: AccountInput,
  id: string | undefined,
  version: number | undefined,
): Promise<AccountChange> {
  if (!id && !input.password)
    throw new AppError(
      422,
      "password_required",
      "Escribe una contraseña de al menos 12 caracteres.",
    );
  return {
    ...(id ? { id } : {}),
    ...(version === undefined ? {} : { version }),
    input,
    passwordHash: input.password ? await hashPassword(input.password) : null,
  };
}

function accountSnapshot(user: User) {
  const { username, displayName, role, active, version, permissions } = user;
  return { username, displayName, role, active, version, permissions };
}

export async function saveAccount(
  client: PoolClient,
  actor: User,
  change: AccountChange,
) {
  const { id, version, input, passwordHash } = change;
  const { username, displayName, active, permissions } = input;
  const existing = id
    ? await client.query<User>(
        `SELECT ${accountColumns} FROM users u ${accountJoin} WHERE u.id = $1 FOR UPDATE OF u`,
        [id],
      )
    : null;
  const before = existing?.rows[0] ?? null;
  if (id && !before)
    throw new AppError(404, "account_missing", "El usuario ya no existe.");
  if (before && before.version !== version)
    throw new AppError(
      409,
      "version_conflict",
      "La cuenta cambió. Actualiza la lista y vuelve a editar.",
    );
  if (before?.role === "admin" && !active)
    throw new AppError(
      422,
      "admin_required",
      "La cuenta administradora debe permanecer activa.",
    );

  let accountId = before?.id;
  if (accountId) {
    await client.query(
      `UPDATE users SET username = $2, display_name = $3, active = $4,
       password_hash = coalesce($5, password_hash), version = version + 1 WHERE id = $1`,
      [accountId, username, displayName, active, passwordHash],
    );
  } else {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO users (username, display_name, active, password_hash, role)
       VALUES ($1, $2, $3, $4, 'staff') RETURNING id`,
      [username, displayName, active, passwordHash],
    );
    accountId = rows[0]?.id;
  }
  if (!accountId) throw new Error("Account ID missing");

  if (before?.role !== "admin") {
    await client.query(
      `INSERT INTO module_permissions (user_id, module, can_read, can_write, can_delete)
       VALUES ($1, 'products', $2, $3, $4)
       ON CONFLICT (user_id, module) DO UPDATE SET can_read = excluded.can_read,
       can_write = excluded.can_write, can_delete = excluded.can_delete`,
      [accountId, permissions.read, permissions.write, permissions.delete],
    );
  }
  if (before && (passwordHash || !active))
    await client.query("DELETE FROM sessions WHERE user_id = $1", [accountId]);

  const { rows } = await client.query<User>(
    `SELECT ${accountColumns} FROM users u ${accountJoin} WHERE u.id = $1`,
    [accountId],
  );
  const account = rows[0];
  if (!account) throw new Error("Account missing after write");
  await audit(client, actor, {
    action: before ? "UPDATE" : "CREATE",
    entity: "user",
    entityId: accountId,
    before: before ? accountSnapshot(before) : null,
    after: {
      ...accountSnapshot(account),
      passwordChanged: Boolean(passwordHash),
    },
  });
  return account;
}

export async function listAudit(query: ListQuery) {
  const cursor = readCursor(query.cursor, auditMarker);
  const { rows } = await database().query<AuditEntry>(
    `SELECT id::text AS id, actor_username AS actor, action, entity, entity_id AS "entityId",
       before_data AS before, after_data AS after,
       to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
     FROM audit_log
     WHERE NOT (entity = 'product' AND action = 'IMPORT')
       AND ($1::timestamptz IS NULL OR (occurred_at, audit_log.id) < ($1, $2::bigint))
     ORDER BY occurred_at DESC, audit_log.id DESC LIMIT $3`,
    [cursor?.time ?? null, cursor?.id ?? null, query.limit + 1],
  );
  return cursorPage(rows, query.limit, (entry) => ({
    time: entry.occurredAt,
    id: entry.id,
  }));
}
