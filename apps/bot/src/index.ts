import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { TelegramUpdateMetaSchema } from "@tmb/shared";
import { createCommandHandler } from "./commands.js";
import { loadConfig, type BotConfig } from "./config.js";
import { closeDatabase, createDatabase } from "./db/open.js";
import { createLogger, type AppLogger } from "./logger.js";
import { createTelegramApi, type TelegramApi } from "./telegram/api.js";
import { createUpdateLedger, type UpdateLedger } from "./updates/index.js";
import { createWebhookHandler } from "./webhook.js";

/**
 * Process entry point for apps/bot.
 *
 * Modes (chosen by config, see config.ts):
 *   - polling (WEBHOOK_PUBLIC_URL empty): local development. Deletes any webhook
 *     first, because Telegram refuses getUpdates while one is set.
 *   - webhook (WEBHOOK_PUBLIC_URL set): starts listening on HOST:PORT first, then
 *     registers the URL with its secret token, so Telegram never posts to a closed port.
 *
 * Both modes pass every update through the same idempotency ledger.
 * The bot opens apps/api's SQLite file only for the processed_updates ledger.
 * It never runs migrations; start apps/api once first so the schema exists.
 */

const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const POLL_TIMEOUT_SECONDS = 30;
const RETRY_DELAY_MS = 5000;
const ALLOWED_UPDATES = ["message"] as const;

interface Deps {
  readonly config: BotConfig;
  readonly logger: AppLogger;
  readonly api: TelegramApi;
  readonly ledger: UpdateLedger;
  readonly handleUpdate: (update: unknown) => Promise<void>;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/** Resolves after ms, or earlier if the signal aborts. Never rejects. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve();
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

/**
 * Webhook mode: listens first, then registers the URL with Telegram.
 * If registration fails, the listener is closed and the error is rethrown.
 */
async function startWebhook(deps: Deps): Promise<Server> {
  const { config, logger, ledger, handleUpdate } = deps;
  const webhook = config.webhook;
  if (webhook === null) {
    throw new Error("webhook mode requires webhook configuration");
  }

  const handler = createWebhookHandler({
    path: webhook.path,
    secretToken: webhook.secretToken,
    ledger,
    handleUpdate,
    logger,
  });

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    handler(req, res).catch((error: unknown) => {
      logger.error({ errorName: errorName(error) }, "webhook request crashed");
      if (!res.headersSent) {
        res.statusCode = 500;
      }
      res.end();
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  try {
    await deps.api.setWebhook({
      url: webhook.url,
      secretToken: webhook.secretToken,
      allowedUpdates: ALLOWED_UPDATES,
    });
  } catch (error) {
    await closeServer(server);
    throw error;
  }

  logger.info({ host: config.host, port: config.port, mode: "webhook" }, "bot listening");
  return server;
}

/**
 * Polling mode: long-polls getUpdates and dispatches each update through the ledger.
 *
 * Offset rules:
 *   - An update is acknowledged (offset moves past it) only after it is done or
 *     recorded as a duplicate.
 *   - A handler failure stops the batch at that update, so it is retried first
 *     after a delay. Later updates are not skipped.
 *
 * A malformed update (no valid update_id) cannot be acknowledged, so the batch is
 * retried after a delay. Telegram does not send such updates in practice.
 */
async function runPolling(deps: Deps, signal: AbortSignal): Promise<void> {
  const { config, logger, api, ledger, handleUpdate } = deps;
  void config;

  await api.deleteWebhook(false);
  logger.info({ mode: "polling" }, "bot polling");

  let offset = 0;

  while (!signal.aborted) {
    let updates: unknown[];
    try {
      updates = await api.getUpdates({
        offset,
        timeoutSeconds: POLL_TIMEOUT_SECONDS,
        allowedUpdates: ALLOWED_UPDATES,
        signal,
      });
    } catch (error) {
      if (signal.aborted) {
        break;
      }
      logger.warn({ errorName: errorName(error) }, "getUpdates failed; retrying");
      await sleep(RETRY_DELAY_MS, signal);
      continue;
    }

    for (const update of updates) {
      const parsed = TelegramUpdateMetaSchema.safeParse(update);
      if (!parsed.success) {
        logger.warn({}, "update without a valid update_id; retrying batch");
        await sleep(RETRY_DELAY_MS, signal);
        break;
      }

      const updateId = parsed.data.update_id;

      if (ledger.claim(updateId) === "duplicate") {
