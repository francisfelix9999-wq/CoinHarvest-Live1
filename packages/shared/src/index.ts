import { z } from "zod";

/**
 * Single source of truth for contracts shared by apps/web, apps/api, and apps/bot.
 * Keep this file free of runtime secrets and environment access.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum age of Telegram initData (auth_date) accepted by the API, in seconds. */
export const INIT_DATA_MAX_AGE_SECONDS = 300;

/** Header Telegram sends on webhook requests when a secret_token is configured. */
export const TELEGRAM_WEBHOOK_SECRET_HEADER = "X-Telegram-Bot-Api-Secret-Token";

/** Header the web client uses to send the API session token. */
export const SESSION_AUTH_HEADER = "Authorization";

/** Prefix used with the session token in the Authorization header. */
export const SESSION_AUTH_SCHEME = "Bearer";

// ---------------------------------------------------------------------------
// Error codes and error envelope
// ---------------------------------------------------------------------------

export const ErrorCode = {
  VALIDATION_FAILED: "VALIDATION_FAILED",
  UNAUTHORIZED: "UNAUTHORIZED",
  INIT_DATA_INVALID: "INIT_DATA_INVALID",
  INIT_DATA_EXPIRED: "INIT_DATA_EXPIRED",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.nativeEnum(ErrorCode),
    message: z.string(),
    requestId: z.string().optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

/** Subset of Telegram's WebAppUser that the API is willing to store or return. */
export const TelegramUserSchema = z.object({
  id: z.number().int().positive(),
  firstName: z.string().min(1).max(256),
  lastName: z.string().max(256).optional(),
  username: z.string().max(64).optional(),
  languageCode: z.string().max(16).optional(),
  isBot: z.boolean().optional(),
});

export type TelegramUser = z.infer<typeof TelegramUserSchema>;

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  checks: z.object({
    database: z.enum(["ok", "error"]),
  }),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ---------------------------------------------------------------------------
// Session (Mini App auth)
// ---------------------------------------------------------------------------

/** Body of POST /v1/auth/session. The raw initData string is verified server-side only. */
export const CreateSessionRequestSchema = z.object({
  initData: z.string().min(1).max(4096),
});

export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;

export const SessionResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().datetime(),
  user: TelegramUserSchema,
});

export type SessionResponse = z.infer<typeof SessionResponseSchema>;

export const MeResponseSchema = z.object({
  user: TelegramUserSchema,
});

export type MeResponse = z.infer<typeof MeResponseSchema>;

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

/** Minimal shape of a Telegram Update that the bot relies on for idempotency. */
export const TelegramUpdateMetaSchema = z.object({
  update_id: z.number().int().nonnegative(),
});

export type TelegramUpdateMeta = z.infer<typeof TelegramUpdateMetaSchema>;
