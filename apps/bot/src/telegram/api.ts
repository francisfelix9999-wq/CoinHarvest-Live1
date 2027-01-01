import { Buffer } from "node:buffer";
import type { BotConfig } from "../config.js";

/**
 * Minimal Telegram Bot API client for apps/bot.
 *
 * Every request goes to https://api.telegram.org/bot<token>/<method>.
 * The token is part of the URL, so this module never logs URLs, request
 * bodies, or response bodies on failure; errors carry the method name and
 * HTTP status only. Timeouts prevent a stalled Telegram call from holding a
 * webhook response open, which Telegram would otherwise retry.
 */

const TELEGRAM_API_ORIGIN = "https://api.telegram.org";
const DEFAULT_TIMEOUT_MS = 10_000;

type TelegramApiConfig = Pick<BotConfig, "telegramBotToken">;

export interface TelegramApiOptions {
  /** Per-request timeout in milliseconds. Defaults to 10 seconds. */
  readonly timeoutMs?: number;
  /** Fetch implementation. Defaults to the global fetch. Useful for tests. */
  readonly fetchImpl?: typeof fetch;
}

export class TelegramApiError extends Error {
  readonly method: string;
  readonly statusCode: number | null;

  constructor(method: string, statusCode: number | null, description: string) {
    super(`Telegram ${method} failed${statusCode !== null ? ` with HTTP ${statusCode}` : ""}: ${description}`);
    this.name = "TelegramApiError";
    this.method = method;
    this.statusCode = statusCode;
  }
}

export interface SetWebhookParams {
  readonly url: string;
  readonly secretToken: string;
  readonly allowedUpdates?: readonly string[];
  readonly dropPendingUpdates?: boolean;
}

export interface TelegramApi {
  sendMessage(chatId: number, text: string): Promise<void>;
  setWebhook(params: SetWebhookParams): Promise<void>;
  deleteWebhook(dropPendingUpdates?: boolean): Promise<void>;
}

interface TelegramEnvelope {
  readonly ok: boolean;
  readonly description?: string;
}

/** Telegram returns { ok: true } on success. Anything else is treated as a failure. */
function isEnvelope(value: unknown): value is TelegramEnvelope {
  return typeof value === "object" && value !== null && typeof (value as { ok?: unknown }).ok === "boolean";
}

export function createTelegramApi(
  config: TelegramApiConfig,
  options: TelegramApiOptions = {},
): TelegramApi {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = `${TELEGRAM_API_ORIGIN}/bot${config.telegramBotToken}`;

  async function call(method: string, payload: Record<string, unknown>): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      // Network errors and aborts are reported without the underlying message, which can contain the URL.
      throw new TelegramApiError(method, null, "request did not complete");
    } finally {
      clearTimeout(timer);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new TelegramApiError(method, response.status, "response was not JSON");
    }

    if (!isEnvelope(body)) {
      throw new TelegramApiError(method, response.status, "unexpected response shape");
    }

    if (!response.ok || !body.ok) {
      throw new TelegramApiError(method, response.status, body.description ?? "unknown error");
    }
  }

  return {
    sendMessage(chatId, text) {
      return call("sendMessage", { chat_id: chatId, text });
    },

    setWebhook({ url, secretToken, allowedUpdates, dropPendingUpdates }) {
      return call("setWebhook", {
        url,
        secret_token: secretToken,
        ...(allowedUpdates !== undefined ? { allowed_updates: allowedUpdates } : {}),
        ...(dropPendingUpdates !== undefined ? { drop_pending_updates: dropPendingUpdates } : {}),
      });
    },

    deleteWebhook(dropPendingUpdates = false) {
      return call("deleteWebhook", { drop_pending_updates: dropPendingUpdates });
    },
  };
}
