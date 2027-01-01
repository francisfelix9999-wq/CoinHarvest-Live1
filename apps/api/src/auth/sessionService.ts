import type { SessionResponse, TelegramUser } from "@tmb/shared";
import type { AppConfig } from "../config.js";
import type { AppDatabase } from "../db/client.js";
import { errors } from "../errors.js";
import { hashSessionToken, issueSessionToken } from "../security/index.js";
import { verifyInitData } from "../telegram/index.js";

/**
 * Session lifecycle for Mini App clients.
 *
 * createFromInitData: verifies Telegram initData, upserts the user, and stores
 * a session keyed by the HMAC digest of a freshly issued token. The raw token
 * is returned once and never persisted.
 *
 * authenticate: resolves a raw bearer token to a user. Unknown or revoked tokens
 * fail as UNAUTHORIZED. Known but expired tokens fail as SESSION_EXPIRED.
 *
 * Every user-supplied value reaches SQLite only through bound parameters.
 */

type SessionConfig = Pick<AppConfig, "telegramBotToken" | "sessionSecret" | "sessionTtlSeconds">;

export interface SessionServiceOptions {
  /** Current Unix time in seconds. Defaults to the system clock. Useful for tests. */
  readonly nowSeconds?: () => number;
}

export interface AuthenticatedSession {
  readonly userId: number;
  readonly user: TelegramUser;
  readonly expiresAt: number;
}

export interface SessionService {
  createFromInitData(initData: string): SessionResponse;
  authenticate(token: string): AuthenticatedSession;
  revoke(token: string): void;
}

interface SessionRow {
  readonly user_id: number;
  readonly expires_at: number;
  readonly revoked_at: number | null;
  readonly first_name: string;
  readonly last_name: string | null;
  readonly username: string | null;
  readonly language_code: string | null;
  readonly is_bot: number;
}

const UPSERT_USER_SQL = `
  INSERT INTO users (id, first_name, last_name, username, language_code, is_bot, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    first_name    = excluded.first_name,
    last_name     = excluded.last_name,
    username      = excluded.username,
    language_code = excluded.language_code,
    is_bot        = excluded.is_bot,
    updated_at    = excluded.updated_at
`;

const INSERT_SESSION_SQL = `
  INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
  VALUES (?, ?, ?, ?)
`;

const SELECT_SESSION_SQL = `
  SELECT
    s.user_id,
    s.expires_at,
    s.revoked_at,
    u.first_name,
    u.last_name,
    u.username,
    u.language_code,
    u.is_bot
  FROM sessions AS s
  JOIN users AS u ON u.id = s.user_id
  WHERE s.token_hash = ?
`;

const REVOKE_SESSION_SQL = `
  UPDATE sessions SET revoked_at = ?
  WHERE token_hash = ? AND revoked_at IS NULL
`;

function rowToUser(row: SessionRow): TelegramUser {
  return {
    id: row.user_id,
    firstName: row.first_name,
    ...(row.last_name !== null ? { lastName: row.last_name } : {}),
    ...(row.username !== null ? { username: row.username } : {}),
    ...(row.language_code !== null ? { languageCode: row.language_code } : {}),
    ...(row.is_bot === 1 ? { isBot: true } : {}),
  };
}

export function createSessionService(
  db: AppDatabase,
  config: SessionConfig,
  options: SessionServiceOptions = {},
): SessionService {
  const nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));

  const upsertUser = db.prepare(UPSERT_USER_SQL);
  const insertSession = db.prepare(INSERT_SESSION_SQL);
  const selectSession = db.prepare(SELECT_SESSION_SQL);
  const revokeSession = db.prepare(REVOKE_SESSION_SQL);

  const issueTransaction = db.transaction(
    (user: TelegramUser, tokenHash: string, now: number, expiresAt: number) => {
      upsertUser.run(
        user.id,
        user.firstName,
        user.lastName ?? null,
        user.username ?? null,
        user.languageCode ?? null,
        user.isBot === true ? 1 : 0,
        now,
        now,
      );
      insertSession.run(tokenHash, user.id, now, expiresAt);
    },
  );

  return {
    createFromInitData(initData: string): SessionResponse {
      const now = nowSeconds();
      const verified = verifyInitData(initData, config.telegramBotToken, { nowSeconds: now });

      const { token, tokenHash } = issueSessionToken(config.sessionSecret);
      const expiresAt = now + config.sessionTtlSeconds;

      issueTransaction(verified.user, tokenHash, now, expiresAt);

      return {
        token,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        user: verified.user,
      };
    },

    authenticate(token: string): AuthenticatedSession {
      const tokenHash = hashSessionToken(token, config.sessionSecret);
      const row = selectSession.get(tokenHash) as SessionRow | undefined;

      if (row === undefined || row.revoked_at !== null) {
        throw errors.unauthorized();
      }

      if (row.expires_at <= nowSeconds()) {
        throw errors.sessionExpired();
      }

      return {
        userId: row.user_id,
        user: rowToUser(row),
        expiresAt: row.expires_at,
      };
    },

    revoke(token: string): void {
      const tokenHash = hashSessionToken(token, config.sessionSecret);
      revokeSession.run(nowSeconds(), tokenHash);
    },
  };
}
