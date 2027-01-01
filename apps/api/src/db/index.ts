/**
 * Public entry point for the database layer in apps/api.
 * Import from "./db/index.js" elsewhere in the API, not from individual files.
 */

import type { AppConfig } from "../config.js";
import { closeDatabase, createDatabase, type AppDatabase } from "./client.js";
import { runMigrations, type MigrationLogger, type MigrationResult } from "./migrate.js";

export { checkDatabase, closeDatabase, createDatabase } from "./client.js";
export type { AppDatabase } from "./client.js";
export { DEFAULT_MIGRATIONS_DIR, loadMigrations, runMigrations } from "./migrate.js";
export type {
  MigrationFile,
  MigrationLogger,
  MigrationResult,
  RunMigrationsOptions,
} from "./migrate.js";

export interface InitializedDatabase {
  readonly db: AppDatabase;
  readonly migrations: MigrationResult;
}

/**
 * Opens the database and applies pending migrations. Call once at startup.
 * If migration fails, the connection is closed before the error is rethrown,
 * so the process does not keep a half-initialized handle open.
 */
export function initDatabase(
  config: Pick<AppConfig, "databasePath">,
  logger?: MigrationLogger,
): InitializedDatabase {
  const db = createDatabase(config);

  try {
    const migrations = runMigrations(db, logger !== undefined ? { logger } : {});
    return { db, migrations };
  } catch (error) {
    closeDatabase(db);
    throw error;
  }
}
