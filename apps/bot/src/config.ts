import { z } from "zod";

/**
 * Validated runtime configuration for apps/bot.
 * Reads process.env once at startup and fails fast with field names only.
 * Secret values are never included in error messages.
 *
 * Mode is chosen by WEBHOOK_PUBLIC_URL:
 *   - empty: long polling (local development)
 *   - set:   webhook, which then requires WEBHOOK_PATH and WEBHOOK_SECRET_TOKEN
 *
 * The bot does not run migrations. apps/api owns the schema, including the
 * processed_updates ledger that both services share.
 */

const BOT_TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]{30,}$/;
const WEBHOOK_SECRET_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;
const WEBHOOK_PATH_PATTERN = /^\/[A-Za-z0-9\/_-]{8,200}$/;
const PLACEHOLDER_MARKER = "change-me";

/** Treats an empty string in .env as "not set". */
const emptyAsUndefined = (value: unknown): unknown => (value === "" ? undefined : value);

const optionalString = z.preprocess(emptyAsUndefined, z.string().min(1).optional());
const optionalUrl = z.preprocess(emptyAsUndefined, z.string().url().optional());

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3100),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    TELEGRAM_BOT_TOKEN: z
      .string()
      .regex(BOT_TOKEN_PATTERN, "must match the BotFather token format <id>:<secret>"),

    WEBHOOK_PUBLIC_URL: optionalUrl,
    WEBHOOK_PATH: optionalString,
    WEBHOOK_SECRET_TOKEN: optionalString,

    PROCESSED_UPDATE_RETENTION_SECONDS: z.coerce
      .number()
      .int()
      .min(3600)
      .max(31536000)
      .default(604800),

    API_BASE_URL: optionalUrl,

    DATABASE_PATH: z.string().min(1).default("../api/data/app.sqlite"),
  })
  .superRefine((env, ctx) => {
    if (
      env.WEBHOOK_SECRET_TOKEN !== undefined &&
      !WEBHOOK_SECRET_PATTERN.test(env.WEBHOOK_SECRET_TOKEN)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEBHOOK_SECRET_TOKEN"],
        message: "may contain only letters, digits, _ and - (1 to 256 characters)",
      });
    }

    if (
      env.WEBHOOK_SECRET_TOKEN !== undefined &&
      env.WEBHOOK_SECRET_TOKEN === env.TELEGRAM_BOT_TOKEN
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEBHOOK_SECRET_TOKEN"],
        message: "must differ from TELEGRAM_BOT_TOKEN",
      });
    }

    // Polling mode: webhook settings are not used, so they are not required.
    if (env.WEBHOOK_PUBLIC_URL === undefined) {
      return;
    }

    // Telegram only delivers webhooks to HTTPS endpoints, so https is required in every environment.
    const publicUrl = parseUrl(env.WEBHOOK_PUBLIC_URL);
    if (
      publicUrl === null ||
      publicUrl.protocol !== "https:" ||
      publicUrl.pathname !== "/" ||
      publicUrl.search !== "" ||
      publicUrl.hash !== ""
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEBHOOK_PUBLIC_URL"],
        message: "must be an https:// origin with no path, query, or fragment",
      });
    }

    if (env.WEBHOOK_PATH === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEBHOOK_PATH"],
        message: "is required when WEBHOOK_PUBLIC_URL is set",
      });
    } else if (
      !WEBHOOK_PATH_PATTERN.test(env.WEBHOOK_PATH) ||
      env.WEBHOOK_PATH.toLowerCase().includes(PLACEHOLDER_MARKER)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEBHOOK_PATH"],
        message:
          "must start with / and contain 8 to 200 letters, digits, /, _ or -, and must not be the example placeholder",
      });
    }

    if (env.WEBHOOK_SECRET_TOKEN === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEBHOOK_SECRET_TOKEN"],
        message: "is required when WEBHOOK_PUBLIC_URL is set",
      });
    }
  });

export interface WebhookConfig {
  /** Origin only, for example https://bot.example.com. */
  readonly publicOrigin: string;
  /** Path the webhook route listens on. Treat as secret: never log it. */
  readonly path: string;
  /** Full URL registered with Telegram via setWebhook. */
  readonly url: string;
  /** Sent by Telegram in the X-Telegram-Bot-Api-Secret-Token header. Never log it. */
  readonly secretToken: string;
}

export interface BotConfig {
  readonly env: "development" | "test" | "production";
  readonly isProduction: boolean;
  readonly host: string;
  readonly port: number;
  readonly logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  readonly telegramBotToken: string;
  readonly mode: "polling" | "webhook";
  readonly webhook: WebhookConfig | null;
  readonly apiBaseUrl: string | null;
  readonly databasePath: string;
  readonly processedUpdateRetentionSeconds: number;
}

/**
 * Parses and validates the given environment. Throws with a list of invalid
 * field names and reasons, never their values.
 */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): BotConfig {
  const result = EnvSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid bot configuration:\n${details}`);
  }

  const env = result.data;

  let webhook: WebhookConfig | null = null;
  if (
    env.WEBHOOK_PUBLIC_URL !== undefined &&
    env.WEBHOOK_PATH !== undefined &&
    env.WEBHOOK_SECRET_TOKEN !== undefined
  ) {
    const publicOrigin = new URL(env.WEBHOOK_PUBLIC_URL).origin;
    webhook = Object.freeze({
      publicOrigin,
      path: env.WEBHOOK_PATH,
      url: `${publicOrigin}${env.WEBHOOK_PATH}`,
      secretToken: env.WEBHOOK_SECRET_TOKEN,
    });
  }

  return Object.freeze({
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    telegramBotToken: env.TELEGRAM_BOT_TOKEN,
    mode: webhook === null ? "polling" : "webhook",
    webhook,
    apiBaseUrl: env.API_BASE_URL ?? null,
    databasePath: env.DATABASE_PATH,
    processedUpdateRetentionSeconds: env.PROCESSED_UPDATE_RETENTION_SECONDS,
  });
}
