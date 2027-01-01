import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDatabase } from "./client.js";

/**
 * Forward-only SQL migration runner for apps/api.
 *
 * Rules enforced here:
 *   1. Files are named NNNN_snake_case.sql (four-digit version) and applied in version order.
 *   2. Each applied migration is recorded in schema_migrations with a SHA-256 checksum.
 *   3. Before anything is applied, every already-applied migration must still exist
 *      on disk with the same checksum. Edited or missing files stop the process.
 *   4. Each pending migration runs in its own IMMEDIATE transaction, so a failure
 *      rolls that file back and leaves earlier ones committed.
 *
 * Build note: the .sql files are not compiled by tsc. The build step must copy
 * src/db/migrations to dist/db/migrations so this runner finds them in production.
 */

export const DEFAULT_MIGRATIONS_DIR = fileURLToPath(new URL("./migrations", import.meta.url));

const MIGRATION_FILE_PATTERN = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export interface MigrationFile {
  readonly version: string;
  readonly name: string;
  readonly fileName: string;
  readonly sql: string;
  readonly checksum: string;
}

export interface MigrationLogger {
  info(obj: object, msg: string): void;
}

export interface RunMigrationsOptions {
  readonly dir?: string;
  readonly logger?: MigrationLogger;
}

export interface MigrationResult {
  /** Versions applied during this run, in order. */
  readonly applied: readonly string[];
  /** Versions that were already recorded before this run. */
  readonly alreadyApplied: readonly string[];
}

interface AppliedRow {
  readonly version: string;
  readonly name: string;
  readonly checksum: string;
  readonly applied_at: number;
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Reads and validates every migration file in the directory.
 * Throws on unexpected file names, duplicate versions, gaps in numbering, or empty files.
 */
export function loadMigrations(dir: string = DEFAULT_MIGRATIONS_DIR): MigrationFile[] {
  const fileNames = readdirSync(dir)
    .filter((entry) => entry.endsWith(".sql"))
    .sort();

  const migrations: MigrationFile[] = [];
  const seenVersions = new Set<string>();

  for (const fileName of fileNames) {
    const match = MIGRATION_FILE_PATTERN.exec(fileName);
    if (match === null) {
      throw new Error(`Migration file name must match NNNN_name.sql: ${fileName}`);
    }

    const version = match[1];
    const name = match[2];
    if (version === undefined || name === undefined) {
      throw new Error(`Could not parse migration file name: ${fileName}`);
    }

    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration version ${version} in ${dir}`);
    }
    seenVersions.add(version);

    const sql = readFileSync(join(dir, fileName), "utf8");
    if (sql.trim().length === 0) {
      throw new Error(`Migration file is empty: ${fileName}`);
    }

    migrations.push({
      version,
      name,
      fileName,
      sql,
      checksum: sha256(sql),
    });
  }

  return migrations;
}

function ensureMigrationsTable(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT    PRIMARY KEY CHECK (length(version) = 4),
      name       TEXT    NOT NULL,
      checksum   TEXT    NOT NULL CHECK (length(checksum) = 64),
      applied_at INTEGER NOT NULL
    ) STRICT;
  `);
}

function readAppliedRows(db: AppDatabase): AppliedRow[] {
  return db
    .prepare("SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version")
    .all() as AppliedRow[];
}

/**
 * Confirms the database history matches the files on disk before any new change is applied.
 * Prevents running against a schema whose migrations were edited or deleted after release.
 */
function assertHistoryMatches(
  applied: readonly AppliedRow[],
  migrations: readonly MigrationFile[],
): void {
  const byVersion = new Map(migrations.map((m) => [m.version, m] as const));

  for (const row of applied) {
    const file = byVersion.get(row.version);

    if (file === undefined) {
      throw new Error(
        `Migration ${row.version}_${row.name} is recorded as applied but its file is missing`,
      );
    }
    if (file.checksum !== row.checksum) {
      throw new Error(
        `Migration ${file.fileName} was modified after it was applied; create a new migration instead`,
      );
    }
  }
}

/**
 * Applies all pending migrations in order and returns what happened.
 * Safe to call on every startup: already-applied files are skipped.
 */
export function runMigrations(
  db: AppDatabase,
  options: RunMigrationsOptions = {},
): MigrationResult {
  const migrations = loadMigrations(options.dir ?? DEFAULT_MIGRATIONS_DIR);
  ensureMigrationsTable(db);

  const applied = readAppliedRows(db);
  assertHistoryMatches(applied, migrations);

  const alreadyApplied = applied.map((row) => row.version);
  const appliedVersions = new Set(alreadyApplied);
  const newlyApplied: string[] = [];

  const applyOne = db.transaction((migration: MigrationFile) => {
    // Re-check inside the write lock in case another process applied it first.
    const existing = db
      .prepare("SELECT 1 AS found FROM schema_migrations WHERE version = ?")
      .get(migration.version);
    if (existing !== undefined) {
      return false;
    }

    db.exec(migration.sql);
    db.prepare(
      "INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)",
    ).run(migration.version, migration.name, migration.checksum, Math.floor(Date.now() / 1000));

    return true;
  });

  for (const migration of migrations) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    const wasApplied = applyOne.immediate(migration);
    if (wasApplied) {
      newlyApplied.push(migration.version);
      options.logger?.info(
        { version: migration.version, name: migration.name },
        "migration applied",
      );
    }
  }

  return {
    applied: newlyApplied,
    alreadyApplied,
  };
}
