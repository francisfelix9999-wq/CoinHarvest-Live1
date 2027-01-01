import type { BotConfig } from "../config.js";

/**
 * Minimal Telegram Bot API client for apps/bot.
 *
 * Every request goes to https://api.telegram.org/bot<token>/<method>.
 * The token is part of the URL, so this module never logs URLs, request
 * bodies, or response bodies. Errors carry the method name, HTTP status, and
 * Telegram's description only.
 *
 * Timeouts: normal calls abort after 10 seconds. getUpdates long-polls, so its
 * timeout is derived from the requested poll duration plus a safety margin.
 * A caller-supplied AbortSignal cancels any in-flight call.
 */

const TELEGRAM_API_ORIGIN = "https://api.telegram.org";
const DEFAULT_TIMEOUT_MS = 10_000;
const LONG_POLL_MARGIN_MS = 10_000;
const MAX_POLL_TIMEOUT_SECONDS = 50;

type TelegramApiConfig = Pick<BotConfig, "telegramBotToken">;

export interface TelegramApiOptions {
  /** Fetch implementation. Defaults to the global fetch. Useful for tests. */
  readonly fetchImpl?: typeof fetch;
}

export class TelegramApiError extends Error {
  readonly method: string;
  readonly statusCode: number | null;

  constructor(method: string, statusCode: number | null, description: string) {
    super(
      `Telegram ${method} failed${statusCode !== null ? ` with HTTP ${statusCode}` : ""}: ${description}`,
    );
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

export interface GetUpdatesParams {
  /** Identifier of the first update to return. Pass last update_id + 1 to acknowledge earlier ones. */
  readonly offset: number;
  /** Long-poll duration in seconds, from 0 to 50. */
  readonly timeoutSeconds: number;
  readonly allowedUpdates?: readonly string[];
  /** Cancels the in-flight request, for example during shutdown. */
  readonly signal?: AbortSignal;
}

export interface TelegramApi {
  sendMessage(chatId: number, text: string): Promise<void>;
  setWebhook(params: SetWebhookParams): Promise<void>;
  deleteWebhook(dropPendingUpdates?: boolean): Promise<void>;
  /** Returns raw Update objects. Callers must validate each update before use. */
  getUpdates(params: GetUpdatesParams): Promise<unknown[]>;
}

interface TelegramEnvelope {
  readonly ok: boolean;
  readonly description?: string;
  readonly result?: unknown;
}

/** Telegram returns { ok: boolean } on every call. Anything else is a protocol failure. */
function isEnvelope(value: unknown): value is TelegramEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { ok?: unknown }).ok === "boolean"
  );
}

export function createTelegramApi(
  config: TelegramApiConfig,
  options: TelegramApiOptions = {},
): TelegramApi {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = `${TELEGRAM_API_ORIGIN}/bot${config.telegramBotToken}`;

  /**
   * Performs one Bot API call and returns the envelope's result field.
   * Aborts after timeoutMs, or earlier if the external signal fires.
   */
  async function call(
    method: string,
    payload: Record<string, unknown>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = (): void => controller.abort();
    if (externalSignal !== undefined) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    try {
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
        throw new TelegramApiError(
          method,
          response.status,
          body.description ?? "unknown error",
        );
      }

      return body.result;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }

  return {
    async sendMessage(chatId, text) {
      await call("sendMessage", { chat_id: chatId, text }, DEFAULT_TIMEOUT_MS);
    },

    async setWebhook({ url, secretToken, allowedUpdates, dropPendingUpdates }) {
      await call(
        "setWebhook",
        {
          url,
          secret_token: secretToken,
          ...(allowedUpdates !== undefined ? { allowed_updates: [...allowedUpdates] } : {}),
          ...(dropPendingUpdates !== undefined ? { drop_pending_updates: dropPendingUpdates } : {}),
        },
        DEFAULT_TIMEOUT_MS,
      );
    },

    async deleteWebhook(dropPendingUpdates = false) {
      await call(
        "deleteWebhook",
        { drop_pending_updates: dropPendingUpdates },
        DEFAULT_TIMEOUT_MS,
      );
    },

    async getUpdates({ offset, timeoutSeconds, allowedUpdates, signal }) {
      if (
        !Number.isInteger(offset) ||
        offset < 0 ||
        !Number.isInteger(timeoutSeconds) ||
        timeoutSeconds < 0 ||
        timeoutSeconds > MAX_POLL_TIMEOUT_SECONDS
      ) {
        throw new RangeError("getUpdates received an invalid offset or timeoutSeconds");
      }

      const result = await call(
        "getUpdates",
        {
          offset,
          timeout: timeoutSeconds,
          ...(allowedUpdates !== undefined ? { allowed_updates: [...allowedUpdates] } : {}),
        },
        timeoutSeconds * 1000 + LONG_POLL_MARGIN_MS,
        signal,
      );

      if (!Array.isArray(result)) {
        throw new TelegramApiError("getUpdates", null, "result was not an array");
      }
      return result;
    },
  };
}
