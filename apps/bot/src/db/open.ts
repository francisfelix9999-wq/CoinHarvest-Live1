import { resolve } from "node:path";
import Database from "better-sqlite3";
import type { BotConfig } from "../config.js";

/**
 * SQLite connection for apps/bot, opened against the file owned by apps/api.
 *
 * The bot never creates or migrates the database. It opens the file with
 * fileMustExist, so a missing file fails at startup instead of silently creating
 * an empty database without the processed_updates table. Start apps/api once first.
 *
 * Relative DATABASE_PATH values resolve against the working directory, the same
 * way apps/api resolves them.
 */

export type BotDatabase = Database.Database;

type DatabaseConfig = Pick<BotConfig, "databasePath">;

/** Milliseconds to wait on a locked database before failing the query. */
const BUSY_TIMEOUT_MS = 5000;

/**
 * Opens the existing SQLite file and applies connection pragmas.
 * Throws if the file does not exist. The error message names the fix, not the path.
 */
export function createDatabase(config: DatabaseConfig): BotDatabase {
  const filePath = resolve(process.cwd(), config.databasePath);

  let db: BotDatabase;
  try {
    db = new Database(filePath, { fileMustExist: true });
  } catch (error) {
    throw new Error(
      "Cannot open the shared database. Start apps/api once so it creates and migrates the file.",
      { cause: error },
    );
  }

  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma(`busy_timeout = ${BUSY_TIMEOUT_MS}`);

  return db;
}

/** Closes the connection. Safe to call more than once. */
export function closeDatabase(db: BotDatabase): void {
  if (db.open) {
    db.close();
  }
}
