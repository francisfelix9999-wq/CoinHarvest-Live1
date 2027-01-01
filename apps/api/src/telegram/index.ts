/**
 * Public entry point for Telegram-related server logic in apps/api.
 * Import from "./telegram/index.js" elsewhere in the API, not from individual files.
 */

export { verifyInitData } from "./initData.js";
export type { VerifiedInitData, VerifyInitDataOptions } from "./initData.js";
