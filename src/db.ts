import pg from "pg";

// Settings come from .env (see .env.example). A missing file is fine.
try {
  process.loadEnvFile();
} catch {}

// How PostgreSQL values arrive in JavaScript
const { builtins } = pg.types;
pg.types.setTypeParser(builtins.TIMESTAMP, (text) => text); // "2026-12-01 16:00:00", no time-zone shifts
pg.types.setTypeParser(builtins.TIMESTAMPTZ, (text) => text);
pg.types.setTypeParser(builtins.INT8, Number); // COUNT(*) returns BIGINT
pg.types.setTypeParser(builtins.NUMERIC, Number); // prices and revenue, NUMERIC(10,2)

export const pool = new pg.Pool({
  connectionString:
    process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/event_management",
});

/** Errors raised by PostgreSQL itself: RAISE EXCEPTION, CHECK, FOREIGN KEY, UNIQUE ... */
export const isDbError = (err: unknown): err is pg.DatabaseError => err instanceof pg.DatabaseError;

export type Query = <Row = any>(sql: string, params?: unknown[]) => Promise<Row[]>;

/**
 * Runs SQL and keeps a log of every statement,
 * so each page can show exactly what it sent to PostgreSQL.
 */
export class Db {
  readonly log: string[] = [];

  query: Query = (sql, params = []) => this.run(pool, sql, params);

  /** BEGIN ... COMMIT, or ROLLBACK when any statement fails. */
  async transaction<T>(work: (query: Query) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    const query: Query = (sql, params = []) => this.run(client, sql, params);
    try {
      await query("BEGIN");
      const result = await work(query);
      await query("COMMIT");
      return result;
    } catch (err) {
      await query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private async run(target: pg.Pool | pg.PoolClient, sql: string, params: unknown[]) {
    const shown = display(sql, params) + ";";
    try {
      const result = await target.query(sql, params);
      this.log.push(shown);
      return result.rows;
    } catch (err) {
      this.log.push(`${shown}\n-- ERROR: ${(err as Error).message}`);
      throw err;
    }
  }
}

/** The statement with $1, $2, ... replaced by their values. Only for showing it on the page. */
function display(sql: string, params: unknown[]): string {
  const lines = sql.split("\n").filter((line) => line.trim() !== "");
  const indent = Math.min(...lines.map((line) => line.search(/\S/)));
  return lines
    .map((line) => line.slice(indent).trimEnd())
    .join("\n")
    .replace(/\$(\d+)/g, (_, n: string) => literal(params[Number(n) - 1]));
}

function literal(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  const text = String(value);
  if (/^-?\d+(\.\d+)?$/.test(text)) return text;
  return `'${text.replaceAll("'", "''")}'`;
}
