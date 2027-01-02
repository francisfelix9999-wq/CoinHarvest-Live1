import { randomUUID } from "node:crypto";
import Fastify, { type FastifyBaseLogger, type FastifyInstance, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { createAirdropBot } from "./airdrop/bot.js";
import { registerAirdropRoutes } from "./airdrop/routes.js";
import { createSessionService, type SessionService } from "./auth/sessionService.js";
import { loadConfig, type AppConfig } from "./config.js";
import { closeDatabase, initDatabase, type AppDatabase } from "./db/index.js";
import { registerErrorHandlers } from "./errors.js";
import { createLogger, type AppLogger } from "./logger.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerRoutes } from "./routes/index.js";
import { registerQuizRoutes } from "./quizRoutes.js";
import { verifyTelegramUser } from "./telegramAuth.js";
import { extractBearerToken } from "./security/index.js";

const HOOK = "/v1/telegram/webhook";

export interface ServerDependencies {
  readonly config: AppConfig;
  readonly logger: AppLogger;
  readonly db: AppDatabase;
  readonly sessions: SessionService;
}

export async function buildServer({ config, logger, db, sessions }: ServerDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger as FastifyBaseLogger,
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    bodyLimit: 16 * 1024,
    trustProxy: config.trustProxyHops > 0 ? config.trustProxyHops : false,
  });
  await app.register(helmet);
  await app.register(cors, {
    origin: config.webOrigin,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    credentials: false,
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: true,
    max: config.rateLimit.max,
    timeWindow: config.rateLimit.windowMs,
    keyGenerator: (req: FastifyRequest) => {
      try {
        return `user:${sessions.authenticate(extractBearerToken(req.headers.authorization)).userId}`;
      } catch {
        return `ip:${req.ip}`;
      }
    },
    allowList: (req: FastifyRequest) => req.url.split("?")[0] === "/health",
  });
  registerErrorHandlers(app, logger);
  registerHealthRoutes(app, { db, version: "0.1.0" });
  registerRoutes(app, { sessions });

  // Quiz routes use the same Telegram login as the airdrop routes.
  registerQuizRoutes(app, async (req, reply) => {
    const user = verifyTelegramUser(req.headers.authorization, process.env.BOT_TOKEN ?? "");
    if (!user) {
      await reply.code(401).send({ error: "Sign-in required" });
      return null;
    }
    return user.id;
  });

  return app;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const { db } = initDatabase(config, logger);
  const sessions = createSessionService(db, config);
  const app = await buildServer({ config, logger, db, sessions });

  const { BOT_TOKEN: token, CHANNEL_USERNAME: channel, TELEGRAM_WEBHOOK_SECRET: secret } = process.env;
  const bot = token && channel && secret ? createAirdropBot(token, channel, db) : undefined;
  if (bot && token) {
    registerAirdropRoutes(app, bot, token);
    app.post(HOOK, { config: { rateLimit: false } }, async (req, reply) => {
      if (req.headers["x-telegram-bot-api-secret-token"] !== secret) return reply.code(401).send();
      try {
        if (!bot.isInited()) await bot.init();
        await bot.handleUpdate(req.body as Parameters<typeof bot.handleUpdate>[0]);
      } catch (err) {
        req.log.error(err);
      }
      return { ok: true };
    });
  }

  const shutdown = async () => {
    try {
      await app.close();
    } finally {
      closeDatabase(db);
    }
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());

  await app.listen({ host: config.host, port: config.port });

  if (bot && secret) {
    await bot.api
      .setWebhook(`https://coinharvest-live1-1.onrender.com${HOOK}`, { secret_token: secret })
      .then(() => logger.info("webhook set"))
      .catch(() => logger.error("webhook failed: check BOT_TOKEN"));
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`Failed to start API: ${err instanceof Error ? err.message : "unknown"}\n`);
  process.exitCode = 1;
});
