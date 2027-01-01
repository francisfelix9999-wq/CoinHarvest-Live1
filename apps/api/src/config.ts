import { z } from "zod";

/**
 * Validated runtime configuration for apps/api.
 * Reads process.env once at startup and fails fast with field names only.
 * Secret values are never included in error messages.
 */

const BOT_TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]{30,}$/;

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    TELEGRAM_BOT_TOKEN: z
      .string()
      .regex(BOT_TOKEN_PATTERN, "must match the BotFather token format <id>:<secret>"),

    WEB_ORIGIN: z
      .string()
      .url()
      .refine(
        (value) => {
          try {
            return new URL(value).origin === value;
          } catch {
            return false;
          }
        },
        "must be a bare origin such as https://app.example.com with no path, query, or trailing slash",
      ),

    DATABASE_PATH: z.string().min(1).default("./data/app.sqlite"),

    SESSION_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
    SESSION_SECRET: z.string().min(32, "must be at least 32 characters"),

    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),

    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  })
  .superRefine((env, ctx) => {
    if (env.SESSION_SECRET === env.TELEGRAM_BOT_TOKEN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SESSION_SECRET"],
        message: "must differ from TELEGRAM_BOT_TOKEN",
      });
    }

    if (env.NODE_ENV === "production" && env.WEB_ORIGIN.startsWith("http://")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["WEB_ORIGIN"],
        message: "must use https:// when NODE_ENV is production",
      });
    }
  });

export interface AppConfig {
  readonly env: "development" | "test" | "production";
  readonly isProduction: boolean;
  readonly host: string;
  readonly port: number;
  readonly logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  readonly telegramBotToken: string;
  readonly webOrigin: string;
  readonly databasePath: string;
  readonly sessionTtlSeconds: number;
  readonly sessionSecret: string;
  readonly rateLimit: {
    readonly max: number;
    readonly windowMs: number;
  };
  readonly trustProxyHops: number;
}

/**
 * Parses and validates the given environment. Throws on the first startup
 * failure with a list of invalid field names and reasons, never their values.
 */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid API configuration:\n${details}`);
  }

  const env = result.data;

  return Object.freeze({
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    telegramBotToken: env.TELEGRAM_BOT_TOKEN,
    webOrigin: env.WEB_ORIGIN,
    databasePath: env.DATABASE_PATH,
    sessionTtlSeconds: env.SESSION_TTL_SECONDS,
    sessionSecret: env.SESSION_SECRET,
    rateLimit: Object.freeze({
      max: env.RATE_LIMIT_MAX,
      windowMs: env.RATE_LIMIT_WINDOW_MS,
    }),
    trustProxyHops: env.TRUST_PROXY_HOPS,
  });
}
