// Applies the SQL files in migrations/ that are not applied yet.
// Each file runs once, in name order, inside its own transaction.
// Applied files are saved in the table schema_migrations.
//
//   npm run migrate

import fs from "node:fs";
import path from "node:path";
import { pool } from "./db";

const dir = path.join(import.meta.dirname, "..", "migrations");

const client = await pool.connect();
try {
  // Only one migrate can run at a time
  await client.query("SELECT pg_advisory_lock(20261130)");
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
        name       VARCHAR(200) PRIMARY KEY,
        applied_at TIMESTAMP    NOT NULL DEFAULT now()
    )`);

  const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const todo = files.filter((f) => !applied.has(f));

  if (todo.length === 0) console.log("Migrations: nothing to apply.");

  for (const file of todo) {
    const started = Date.now();
    await client.query("BEGIN");
    try {
      await client.query(fs.readFileSync(path.join(dir, file), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      console.error(`Migration ${file} failed: ${(err as Error).message}`);
      process.exitCode = 1;
      break;
    }
    console.log(`Applied ${file} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  }
} finally {
  client.release();
  await pool.end();
}
