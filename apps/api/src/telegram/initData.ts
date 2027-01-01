import { createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { URLSearchParams } from "node:url";
import { z } from "zod";
import { INIT_DATA_MAX_AGE_SECONDS, TelegramUserSchema, type TelegramUser } from "@tmb/shared";
import { errors } from "../errors.js";

/**
 * Server-side verification of Telegram Mini App initData.
 *
 * Algorithm (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 *   1. Parse the query string. Reject duplicate keys.
 *   2. Build the data-check-string from every field except "hash", sorted by key, joined with "\n".
 *   3. secret_key = HMAC_SHA256(key = "WebAppData", message = botToken)
 *   4. expected   = HMAC_SHA256(key = secret_key, message = data-check-string)
 *   5. Compare expected with "hash" in constant time.
 *   6. Only after the signature is valid: check auth_date freshness and parse the user.
 *
 * Nothing in this module logs or echoes initData, the hash, or the bot token.
 */

const WEB_APP_DATA_KEY = "WebAppData";
const HASH_FIELD = "hash";
const AUTH_DATE_FIELD = "auth_date";
const USER_FIELD = "user";
const QUERY_ID_FIELD = "query_id";

/** Tolerated forward clock skew between Telegram's auth_date and this server. */
const MAX_CLOCK_SKEW_SECONDS = 60;

const HEX_SHA256_PATTERN = /^[a-f0-9]{64}$/;
const UNIX_SECONDS_PATTERN = /^\d{1,12}$/;

/** Telegram's snake_case user object as it appears inside initData. */
const RawTelegramUserSchema = z.object({
  id: z.number(),
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  language_code: z.string().optional(),
  is_bot: z.boolean().optional(),
});

export interface VerifiedInitData {
  readonly user: TelegramUser;
  readonly authDate: number;
  readonly queryId?: string;
}

export interface VerifyInitDataOptions {
  /** Current Unix time in seconds. Defaults to the system clock. Useful for tests. */
  readonly nowSeconds?: number;
  /** Maximum accepted age of auth_date in seconds. Defaults to INIT_DATA_MAX_AGE_SECONDS. */
  readonly maxAgeSeconds?: number;
}

/** Splits the query string. Any key that appears more than once is rejected. */
function parseFields(initData: string): Map<string, string> {
  const params = new URLSearchParams(initData);
  const fields = new Map<string, string>();

  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    const value = values[0];
    if (values.length !== 1 || value === undefined) {
      throw errors.initDataInvalid();
    }
    fields.set(key, value);
  }

  return fields;
}

/** Sorted "key=value" lines for every field except the hash. */
function buildDataCheckString(fields: ReadonlyMap<string, string>): string {
  return [...fields.entries()]
    .filter(([key]) => key !== HASH_FIELD)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

/** Checks the HMAC signature in constant time. Throws INIT_DATA_INVALID on any mismatch. */
function verifySignature(fields: ReadonlyMap<string, string>, botToken: string): void {
  const receivedHash = fields.get(HASH_FIELD);
  if (receivedHash === undefined || !HEX_SHA256_PATTERN.test(receivedHash)) {
    throw errors.initDataInvalid();
  }

  const secretKey = createHmac("sha256", WEB_APP_DATA_KEY).update(botToken).digest();
  const expected = createHmac("sha256", secretKey)
    .update(buildDataCheckString(fields))
    .digest();
  const provided = Buffer.from(receivedHash, "hex");

  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw errors.initDataInvalid();
  }
}

function parseAuthDate(fields: ReadonlyMap<string, string>): number {
  const raw = fields.get(AUTH_DATE_FIELD);
  if (raw === undefined || !UNIX_SECONDS_PATTERN.test(raw)) {
    throw errors.initDataInvalid();
  }
  return Number(raw);
}

/** Rejects stale payloads (replay protection) and payloads dated in the future. */
function assertFresh(authDate: number, nowSeconds: number, maxAgeSeconds: number): void {
  if (authDate - nowSeconds > MAX_CLOCK_SKEW_SECONDS) {
    throw errors.initDataInvalid();
  }
  if (nowSeconds - authDate > maxAgeSeconds) {
    throw errors.initDataExpired();
  }
}

/** Converts Telegram's user JSON into the camelCase TelegramUser contract. */
function parseUser(fields: ReadonlyMap<string, string>): TelegramUser {
  const raw = fields.get(USER_FIELD);
  if (raw === undefined) {
    throw errors.initDataInvalid();
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw errors.initDataInvalid();
  }

  const rawUser = RawTelegramUserSchema.safeParse(json);
  if (!rawUser.success) {
    throw errors.initDataInvalid();
  }

  const u = rawUser.data;
  const candidate = {
    id: u.id,
    firstName: u.first_name,
    ...(u.last_name !== undefined ? { lastName: u.last_name } : {}),
    ...(u.username !== undefined ? { username: u.username } : {}),
    ...(u.language_code !== undefined ? { languageCode: u.language_code } : {}),
    ...(u.is_bot !== undefined ? { isBot: u.is_bot } : {}),
  };

  const user = TelegramUserSchema.safeParse(candidate);
  if (!user.success) {
    throw errors.initDataInvalid();
  }
  return user.data;
}

/**
 * Verifies raw Mini App initData against the bot token and returns the trusted user.
 * Throws AppError with INIT_DATA_INVALID or INIT_DATA_EXPIRED on failure.
 * Never call this with initDataUnsafe or any client-supplied user object.
 */
export function verifyInitData(
  initData: string,
  botToken: string,
  options: VerifyInitDataOptions = {},
): VerifiedInitData {
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? INIT_DATA_MAX_AGE_SECONDS;

  const fields = parseFields(initData);
  verifySignature(fields, botToken);

  const authDate = parseAuthDate(fields);
  assertFresh(authDate, nowSeconds, maxAgeSeconds);

  const user = parseUser(fields);
  const queryId = fields.get(QUERY_ID_FIELD);

  return {
    user,
    authDate,
    ...(queryId !== undefined ? { queryId } : {}),
  };
}
