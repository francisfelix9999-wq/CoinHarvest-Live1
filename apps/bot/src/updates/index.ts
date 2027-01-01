/**
 * Public entry point for update idempotency in apps/bot.
 * Import from "./updates/index.js" elsewhere in the bot, not from individual files.
 */

export { createUpdateLedger } from "./ledger.js";
export type { ClaimResult, UpdateLedger } from "./ledger.js";
