import pino from "pino";
import type { AppConfig } from "./config.js";

/**
 * Structured logger for apps/api.
 * Secrets are redacted by path before a line is written. Pretty printing is
 * used only in development, and pino-pretty is never loaded in production.
 */

export type AppLogger = pino.Logger;

type LoggerConfig = Pick<AppConfig, "env" | "logLevel">;

/**
 * Paths whose values are replaced with "[REDACTED]" in every log line.
 * Covers request headers, Telegram initData, bot token, and session secret
 * wherever they appear one level deep in a logged object.
 */
const REDACT_PATHS: readonly string[] = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-telegram-bot-api-secret-token']",
  "headers.authorization",
  "headers.cookie",
  "headers['x-telegram-bot-api-secret-token']",
  "initData",
  "*.initData",
  "body.initData",
  "token",
  "*.token",
  "sessionSecret",
  "*.sessionSecret",
  "telegramBotToken",
  "*.telegramBotToken",
  "TELEGRAM_BOT_TOKEN",
  "*.TELEGRAM_BOT_TOKEN",
  "SESSION_SECRET",
  "*.SESSION_SECRET",
];

export function createLoggerOptions(config: LoggerConfig): pino.LoggerOptions {
  const base: pino.LoggerOptions = {
    level: config.logLevel,
    base: { service: "tmb-api", env: config.env },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [...REDACT_PATHS],
      censor: "[REDACTED]",
      remove: false,
    },
    formatters: {
      level: (label) => ({ level: label }),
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
