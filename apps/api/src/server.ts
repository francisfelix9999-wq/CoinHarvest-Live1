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

  // Quiz routes use the same Bearer session token as the rest of the API.
  registerQuizRoutes(app, async (req, reply) => {
    try {
      const session = sessions.authenticate(extractBearerToken(req.headers.authorization));
      return Number(session.userId);
    } catch {
      await reply.code(401).send({ error: "Si
