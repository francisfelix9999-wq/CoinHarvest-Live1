import { z } from "zod";

/**
 * Webhook idempotency ledger for apps/bot.
 *
 * Uses the processed_updates table created by apps/api migration 0001_init.sql.
 * The schema is shared by convention, not by import: this module declares the
 * minimal database shape it needs, so apps/bot never imports from apps/api.
 * Any better-sqlite3 Database from apps/api can be passed in directly.
 *
 * Lifecycle for each update_id:
 *   1. claim:    INSERT as 'processing'. A duplicate key means another attempt owns it.
 *   2. complete: status becomes 'done'. Later duplicates are acknowledged and skipped.
 *   3. fail:     status becomes 'failed'. A later delivery may reclaim it and retry.
 *
 * A row stuck in 'processing' (crash mid-handler) is reclaimed after
 * STALE_PROCESSING_SECONDS, so a crash cannot permanently block an update.
 * Handlers must still be safe to repeat, because a stale claim can overlap a slow original run.
 */

/** Seconds after which a 'processing' claim is considered abandoned. */
const STALE_PROCESSING_SECONDS = 300;

export type ClaimResult = "claimed" | "duplicate";

/** The subset of a prepared statement the ledger uses. */
export interface LedgerStatement {
  run(...params: unknown[]): { readonly changes: number | bigint };
}

/** The subset of a database connection the ledger uses. */
export interface LedgerDatabase {
  prepare(source: string): LedgerStatement;
}

const UpdateIdSchema = z.number().int().nonnegative();

export interface UpdateLedger {
  /** Returns "claimed" if this attempt should run the handler, otherwise "duplicate". */
  claim(updateId: number, nowSeconds?: number): ClaimResult;
  complete(updateId: number): void;
  fail(updateId: number): void;
  /** Deletes ledger rows received before the cutoff. Returns the number of rows removed. */
  prune(retentionSeconds: number, nowSeconds?: number): number;
}

export function createUpdateLedger(db: LedgerDatabase): UpdateLedger {
  const insertClaim = db.prepare(`
    INSERT INTO processed_updates (update_id, status, received_at)
    VALUES (?, 'processing', ?)
    ON CONFLICT(update_id) DO UPDATE SET
      status      = 'processing',
      received_at = excluded.received_at
    WHERE processed_updates.status = 'failed'
       OR (processed_updates.status = 'processing' AND processed_updates.received_at <= ?)
  `);

  const markDone = db.prepare(`
    UPDATE processed_updates SET status = 'done'
    WHERE update_id = ? AND status = 'processing'
  `);

  const markFailed = db.prepare(`
    UPDATE processed_updates SET status = 'failed'
    WHERE update_id = ? AND status = 'processing'
  `);

  const pruneOld = db.prepare(`
    DELETE FROM processed_updates
    WHERE received_at < ? AND status <> 'processing'
  `);

  return {
    claim(updateId, nowSeconds = Math.floor(Date.now() / 1000)) {
      const id = UpdateIdSchema.parse(updateId);
      const staleBefore = nowSeconds - STALE_PROCESSING_SECONDS;
      const result = insertClaim.run(id, nowSeconds, staleBefore);
      return Number(result.changes) === 1 ? "claimed" : "duplicate";
    },

    complete(updateId) {
      markDone.run(UpdateIdSchema.parse(updateId));
    },

    fail(updateId) {
      markFailed.run(UpdateIdSchema.parse(updateId));
    },

    prune(retentionSeconds, nowSeconds = Math.floor(Date.now() / 1000)) {
      const cutoff = nowSeconds - retentionSeconds;
      return Number(pruneOld.run(cutoff).changes);
    },
  };
}
