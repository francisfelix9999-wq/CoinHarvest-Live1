import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import type { AppConfig } from "../config.js";

/**
 * SQLite connection for apps/api.
 * One connection per process, opened at startup and closed on shutdown.
 * Relative DATABASE_PATH values resolve against the working directory, which is
 * apps/api when run through the workspace scripts.
 * Queries elsewhere must use prepared statements with bound parameters only.
 */

export type AppDatabase = Database.Database;

type DatabaseConfig = Pick<AppConfig, "databasePath">;

/** Milliseconds to wait on a locked database before failing the query. */
const BUSY_TIMEOUT_MS = 5000;

/**
 * Opens the SQLite file, creating its parent directory if needed, and applies
 * connection pragmas. Foreign keys are enforced and WAL is enabled for
 * concurrent reads during writes.
 */
export function createDatabase(config: DatabaseConfig): AppDatabase {
  const filePath = resolve(process.cwd(), config.databasePath);
  mkdirSync(dirname(filePath), { recursive: true });

  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("synchronous = NORMAL");
  db.pragma(`busy_timeout = ${BUSY_TIMEOUT_MS}`);

  return db;
}

/**
 * Runs a trivial query to confirm the connection is usable.
 * Returns false instead of throwing so the health endpoint can report degraded status.
 */
export function checkDatabase(db: AppDatabase): boolean {
  try {
    const row = db.prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}

/** Closes the connection. Safe to call more than once. */
export function closeDatabase(db: AppDatabase): void {
  if (db.open) {
    db.close();
  }
}
