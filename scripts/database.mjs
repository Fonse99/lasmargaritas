import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Pool } from "pg";
import { hashPassword } from "./password.mjs";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10000,
});
const migrations = new URL("../db/migrations/", import.meta.url);
const username = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
const password = process.env.ADMIN_PASSWORD;

try {
  if (!process.env.DATABASE_URL)
    throw new Error("DATABASE_URL es obligatorio.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(158710601)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL)",
    );
    for (const name of (await readdir(migrations))
      .filter((file) => file.endsWith(".sql"))
      .sort((a, b) => a.localeCompare(b))) {
      const sql = await readFile(new URL(name, migrations), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const { rows } = await client.query(
        "SELECT checksum FROM schema_migrations WHERE name = $1",
        [name],
      );
      if (rows[0]) {
        if (rows[0].checksum !== checksum)
          throw new Error(`Migración modificada: ${name}`);
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations VALUES ($1, $2)", [
        name,
        checksum,
      ]);
    }

    const { rowCount } = await client.query(
      "SELECT 1 FROM users WHERE role = 'admin'",
    );
    if (!rowCount) {
      if (
        !/^[a-z0-9._-]{3,32}$/.test(username) ||
        !password ||
        password.length < 12 ||
        password.length > 128
      ) {
        throw new Error(
          "Configura ADMIN_USERNAME y una ADMIN_PASSWORD de entre 12 y 128 caracteres.",
        );
      }
      await client.query(
        `WITH account AS (
           INSERT INTO users (username, display_name, password_hash, role)
           VALUES ($1, 'Administrador', $2, 'admin') RETURNING id, username
         )
         INSERT INTO audit_log (actor_id, actor_username, action, entity, entity_id, after_data)
         SELECT id, username, 'INITIALIZE', 'user', id,
           jsonb_build_object('username', username, 'role', 'admin') FROM account`,
        [username, await hashPassword(password)],
      );
    }
    await client.query("COMMIT");
    process.stdout.write("Migraciones y administrador inicial verificados.\n");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Error de inicialización"}\n`,
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
