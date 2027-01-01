import { z } from "zod";
import type { AppLogger } from "./logger.js";
import { TelegramApiError, type TelegramApi } from "./telegram/api.js";

/**
 * Command handling for apps/bot.
 *
 * Receives a parsed Telegram update (unknown, validated here) and replies to
 * known commands. Unknown text and non-message updates are ignored without error,
 * so they are not retried by Telegram.
 *
 * Delivery errors:
 *   - 400 or 403 from Telegram (chat blocked, user gone, bad chat) are permanent.
 *     They are logged and dropped, so the update is not retried forever.
 *   - Anything else is rethrown, so the webhook marks the update failed and Telegram retries it.
 *
 * User text is never logged. Only the updateId and the recognized command name are logged.
 */

/** Replies keyed by command name, without the leading slash. Unknown commands get no reply. */
const REPLIES: ReadonlyMap<string, string> = new Map([
  ["start", "Welcome. Open the Mini App from the menu to get started."],
  ["health", "ok"],
]);

/** Telegram statuses that will not succeed on retry. */
const PERMANENT_DELIVERY_STATUSES: ReadonlySet<number> = new Set([400, 403]);

const MessageUpdateSchema = z.object({
  update_id: z.number().int().nonnegative(),
  message: z
    .object({
      message_id: z.number().int(),
      chat: z.object({ id: z.number().int() }),
      text: z.string().max(4096).optional(),
    })
    .optional(),
});

export interface CommandHandlerDependencies {
  readonly api: Pick<TelegramApi, "sendMessage">;
  readonly logger: AppLogger;
}

/**
 * Extracts the command name from the first word of a message.
 * Handles the group form "/start@BotName" and ignores case. Returns null for plain text.
 */
export function parseCommand(text: string): string | null {
  const firstWord = text.trim().split(/\s+/)[0];
  if (firstWord === undefined || !firstWord.startsWith("/")) {
    return null;
  }

  const name = firstWord.slice(1).split("@")[0]?.toLowerCase();
  return name === undefined || name.length === 0 ? null : name;
}

export function createCommandHandler(
  deps: CommandHandlerDependencies,
): (update: unknown) => Promise<void> {
  const { api, logger } = deps;

  return async (update) => {
    const parsed = MessageUpdateSchema.safeParse(update);
    if (!parsed.success) {
      return;
    }

    const { update_id: updateId, message } = parsed.data;
    if (message === undefined || message.text === undefined) {
      return;
    }

    const command = parseCommand(message.text);
    const reply = command === null ? undefined : REPLIES.get(command);
    if (command === null || reply === undefined) {
      return;
    }

    try {
      await api.sendMessage(message.chat.id, reply);
      logger.info({ updateId, command }, "command handled");
    } catch (error) {
      if (error instanceof TelegramApiError && error.statusCode !== null && PERMANENT_DELIVERY_STATUSES.has(error.statusCode)) {
        logger.warn({ updateId, command, statusCode: error.statusCode }, "reply not deliverable; dropping");
        return;
      }
      throw error;
    }
  };
}
