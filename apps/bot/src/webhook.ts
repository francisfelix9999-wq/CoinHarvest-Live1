import { createHash, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import type { IncomingMessage, ServerResponse } from "node:http";
import { TELEGRAM_WEBHOOK_SECRET_HEADER, TelegramUpdateMetaSchema } from "@tmb/shared";
import type { AppLogger } from "./logger.js";
import type { UpdateLedger } from "./updates/index.js";

/**
 * Webhook receiver for apps/bot. Framework-free on node:http so the bot does not
 * need a second server dependency.
 *
 * Request handling, in order:
 *   1. Path must match WEBHOOK_PATH exactly. The query string is ignored.
 *   2. Method must be POST.
 *   3. X-Telegram-Bot-Api-Secret-Token must match in constant time (compared as SHA-256 digests).
 *   4. Body is read with a size limit, parsed as JSON, and its update_id is validated.
 *   5. The ledger claims update_id. Duplicates get 200 and are skipped.
 *   6. The handler runs. Success marks the ledger done and returns 200.
 *      Failure marks it failed and returns 500, so Telegram retries the update.
 *
 * Nothing here logs the path, the secret header, or the request body.
 * Handlers should finish quickly; long work belongs in a queue, not the webhook call.
 */

export const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;

export interface WebhookHandlerOptions {
  /** Exact request path, for example /telegram/webhook/<random>. Treat as secret. */
  readonly path: string;
  /** Expected value of the X-Telegram-Bot-Api-Secret-Token header. Treat as secret. */
  readonly secretToken: string;
  readonly ledger: UpdateLedger;
  /** Receives the parsed update. Must be idempotent, because a failed attempt can be retried. */
  readonly handleUpdate: (update: unknown) => Promise<void>;
  readonly logger: AppLogger;
}

export type WebhookHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/** Compares the received secret with the expected one without leaking length or content through timing. */
function secretMatches(received: string | string[] | undefined, expected: string): boolean {
  if (typeof received !== "string") {
    return false;
  }
  const a = createHash("sha256").update(received, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Reads the body, or returns null if it exceeds maxBytes. */
async function readBody(req: IncomingMessage, maxBytes: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) {
      return null;
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

function send(res: ServerResponse, statusCode: number): void {
  res.statusCode = statusCode;
  res.setHeader("Cache-Control", "no-store");
  res.end();
}

export function createWebhookHandler(options: WebhookHandlerOptions): WebhookHandler {
  const { path, secretToken, ledger, handleUpdate, logger } = options;
  const secretHeaderName = TELEGRAM_WEBHOOK_SECRET_HEADER.toLowerCase();

  return async (req, res) => {
    const pathname = (req.url ?? "").split("?")[0];
    if (pathname !== path) {
      send(res, 404);
      return;
    }

    if (req.method !== "POST") {
      send(res, 405);
      return;
    }

    if (!secretMatches(req.headers[secretHeaderName], secretToken)) {
      logger.warn({}, "webhook rejected: secret token mismatch");
      send(res, 401);
      return;
    }

    const raw = await readBody(req, MAX_WEBHOOK_BODY_BYTES);
    if (raw === null) {
      send(res, 413);
      return;
    }

    let json: unknown;
    try {
      json = JSON.parse(raw.toString("utf8"));
    } catch {
      send(res, 400);
      return;
    }

    const meta = TelegramUpdateMetaSchema.safeParse(json);
    if (!meta.success) {
      logger.warn({}, "webhook rejected: invalid update shape");
      send(res, 400);
      return;
    }

    const updateId = meta.data.update_id;

    if (ledger.claim(updateId) === "duplicate") {
      logger.info({ updateId }, "duplicate update skipped");
      send(res, 200);
      return;
    }

    try {
      await handleUpdate(json);
      ledger.complete(updateId);
      logger.info({ updateId }, "update handled");
      send(res, 200);
    } catch (error) {
      ledger.fail(updateId);
      // Log the error type only. Handler messages can contain request data.
      const errorName = error instanceof Error ? error.name : "UnknownError";
      logger.error({ updateId, errorName }, "update handler failed");
      send(res, 500);
    }
  };
}
