import pino from "pino";
import type { BotConfig } from "./config.js";

/**
 * Structured logger for apps/bot.
 * Secrets are redacted by path before a line is written. The webhook path is
 * treated as a secret because anyone who learns it can post fake updates, so
 * request URLs are never logged; only method and request ID are kept.
 * Pretty printing is used only in development, and pino-pretty is never loaded in production.
 */

export type AppLogger = pino.Logger;

type LoggerConfig = Pick<BotConfig, "env" | "logLevel">;

/** Minimal shape of the request object Node passes to the webhook handler. */
interface RequestLike {
  readonly method?: string;
  readonly id?: unknown;
}

/**
 * Paths whose values are replaced with "[REDACTED]" in every log line.
 * Covers the bot token, the webhook secret header, and the webhook secret itself.
 */
const REDACT_PATHS: readonly string[] = [
  "headers.authorization",
  "headers['x-telegram-bot-api-secret-token']",
  "req.headers['x-telegram-bot-api-secret-token']",
  "telegramBotToken",
  "*.telegramBotToken",
  "TELEGRAM_BOT_TOKEN",
  "*.TELEGRAM_BOT_TOKEN",
  "secretToken",
  "*.secretToken",
  "WEBHOOK_SECRET_TOKEN",
  "*.WEBHOOK_SECRET_TOKEN",
  "token",
  "*.token",
  "update.message.text",
  "update.message.from.phone_number",
];

export function createLoggerOptions(config: LoggerConfig): pino.LoggerOptions {
  const base: pino.LoggerOptions = {
    level: config.logLevel,
    base: { service: "tmb-bot", env: config.env },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [...REDACT_PATHS],
      censor: "[REDACTED]",
      remove: false,
    },
    formatters: {
      level: (label) => ({ level: label }),
    },
    serializers: {
      err: pino.stdSerializers.err,
      // Drops the request URL, which contains WEBHOOK_PATH.
      req: (req: RequestLike) => ({ method: req.method, id: req.id }),
    },
  };

  if (config.env === "development") {
    return {
      ...base,
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:HH:MM:ss.l",
          ignore: "pid,hostname,service,env",
        },
      },
    };
  }

  return base;
}

/**
 * Creates the application logger. Call once at startup and pass it down,
 * rather than creating loggers per module.
 */
export function createLogger(config: LoggerConfig): AppLogger {
  return pino(createLoggerOptions(config));
}
