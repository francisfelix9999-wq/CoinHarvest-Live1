import { createServer, type Server } from "node:http";
import { loadConfig, type BotConfig } from "./config.js";
import { createLogger, type AppLogger } from "./logger.js";
import { createTelegramApi, type TelegramApi } from "./telegram/api.js";
import { createUpdateLedger, type LedgerDatabase } from "./updates/index.js";
import { createWebhookHandler } from "./webhook.js";
import { createCommandHandler } from "./commands.js";
import { createDatabase, closeDatabase } from "../../api/src/db/client.js";

/**
 * Process entry point for apps/bot.
 *
 * Modes (chosen by config, see config.ts):
 *   - polling (WEBHOOK_PUBLIC_URL empty): local development. Deletes any webhook
 *     first, because Telegram refuses getUpdates while one is set.
 *   - webhook (WEBHOOK_PUBLIC_URL set): registers the URL with a secret token and
 *     serves WEBHOOK_PATH on HOST:PORT.
 *
 * The bot opens apps/api's SQLite file only for the processed_updates ledger.
 * It never runs migrations; start apps/api once first so the schema exists.
 */

const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const POLL_TIMEOUT_SECONDS = 30;
const POLL_RETRY_DELAY_MS = 5000;
const ALLOWED_UPDATES = ["message"] as const;

interface Runtime {
  readonly config: BotConfig;
  readonly logger: AppLogger;
  readonly api: TelegramApi;
  readonly handleUpdate: (update: unknown) => Promise<void>;
  readonly ledgerDb: LedgerDatabase & { close(): void; open: boolean };
  readonly ledger: ReturnType<typeof createUpdateLedger>;
}

function buildRuntime(config: BotConfig, logger: AppLogger): Runtime {
  const ledgerDb = createDatabase({ databasePath: config.databasePath });
  const ledger = createUpdateLedger(ledgerDb);
  const api = createTelegramApi(config);
  const handleCommand = createCommandHandler({ api, logger });

  return { config, logger, api, handleUpdate: handleCommand, ledgerDb, ledger };
}

/** Webhook mode: registers the URL and serves POST requests on the configured path. */
async function startWebhook(runtime: Runtime): Promise<Server> {
  const { config, logger, api, ledger, handleUpdate } = runtime;
  const webhook = config.webhook;
  if (webhook === null) {
    throw new Error("webhook mode requires webhook configuration");
  }

  await api.setWebhook({
    url: webhook.url,
    secretToken: webhook.secretToken,
    allowedUpdates: ALLOWED_UPDATES,
  });

  const handler = createWebhookHandler({
    path: webhook.path,
    secretToken: webhook.secretToken,
    ledger,
    handleUpdate,
    logger,
  });

  const server = createServer((req, res) => {
    handler(req, res).catch((error: unknown) => {
      const errorName = error instanceof Error ? error.name : "UnknownError";
      logger.error({ errorName }, "webhook request crashed");
      if (!res.headersSent) {
        res.statusCode = 500;
      }
      res.end();
    });
  });

  await new Promise<void>((resolve) => server.listen(config.port, config.host, resolve));
  logger.info({ host: config.host, port: config.port, mode: "webhook" }, "bot listening");
  return server;
}

/**
 * Polling mode: long-polls getUpdates and dispatches each update through the same
 * ledger as webhook mode, so behavior matches in development and production.
 */
function startPolling(runtime: Runtime, signal: AbortSignal): Promise<void> {
  const { config, logger, api, ledger, handleUpdate } = runtime;

  return (async () => {
    await api.deleteWebhook(false);
    logger.info({ mode: "polling" }, "bot polling");

    let offset = 0;
    while (!signal.aborted) {
      try {
        const updates = await api.getUpdates({
          offset,
          timeoutSeconds: POLL_TIMEOUT_SECONDS,
          allowedUpdates: ALLOWED_UPDATES,
          signal,
        });

        for (const update of updates) {
          const updateId = (update as { update_id: number }).update_id;
          if (ledger.claim(updateId) === "duplicate") {
            offset = updateId + 1;
            continue;
          }
          try {
            await handleUpdate(update);
            ledger.complete(updateId);
          } catch (error) {
            ledger.fail(updateId);
            const errorName = error instanceof Error ? error.name : "UnknownError";
            logger.error({ updateId, errorName }, "update handler failed");
            break;
          }
          offset = updateId + 1;
        }
      } catch (error) {
        if (signal.aborted) {
          break;
        }
        const errorName = error instanceof Error ? error.name : "UnknownError";
        logger.warn({ errorName }, "polling failed; retrying");
        await new Promise((resolve) => setTimeout(resolve, POLL_RETRY_DELAY_MS));
      }
    }
    void config;
  })();
}

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const runtime = buildRuntime(config, logger);

  const pruneTimer = setInterval(() => {
    const removed = runtime.ledger.prune(config.processedUpdateRetentionSeconds);
    if (removed > 0) {
      logger.info({ removed }, "pruned processed updates");
    }
  }, PRUNE_INTERVAL_MS);

  const controller = new AbortController();
  let server: Server | null = null;
  let pollingDone: Promise<void> | null = null;

  if (config.mode === "webhook") {
    server = await startWebhook(runtime);
  } else {
    pollingDone = startPolling(runtime, controller.signal);
  }

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, "shutting down");
    clearInterval(pruneTimer);
    controller.abort();
    try {
      if (server !== null) {
        await new Promise<void>((resolve) => server?.close(() => resolve()));
      }
      await pollingDone;
    } finally {
      closeDatabase(runtime.ledgerDb);
    }
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown startup error";
  process.stderr.write(`Failed to start bot: ${message}\n`);
  process.exitCode = 1;
});
