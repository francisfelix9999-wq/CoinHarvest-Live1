-- 0001_init.sql
-- Initial schema for apps/api.
-- Forward-only: never edit this file after it has been applied anywhere.
-- Add new changes as 0002_*.sql and so on. The migration runner wraps each file in a transaction.
--
-- Conventions:
--   * Timestamps are Unix seconds (INTEGER), matching Telegram's auth_date.
--   * Session tokens are stored only as SHA-256 hex digests, never in plain text.
--   * STRICT tables enforce column types at write time.

-- Telegram users seen through verified initData.
-- id is the Telegram user ID, so it is supplied by the app and not auto-generated.
CREATE TABLE users (
  id            INTEGER PRIMARY KEY CHECK (id > 0),
  first_name    TEXT    NOT NULL CHECK (length(first_name) BETWEEN 1 AND 256),
  last_name     TEXT    CHECK (last_name IS NULL OR length(last_name) <= 256),
  username      TEXT    CHECK (username IS NULL OR length(username) <= 64),
  language_code TEXT    CHECK (language_code IS NULL OR length(language_code) <= 16),
  is_bot        INTEGER NOT NULL DEFAULT 0 CHECK (is_bot IN (0, 1)),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
) STRICT;

-- API session tokens issued after initData verification.
-- The raw token goes to the client once and is never stored.
-- Deleting a user removes their sessions.
CREATE TABLE sessions (
  token_hash TEXT    PRIMARY KEY CHECK (length(token_hash) = 64),
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  revoked_at INTEGER
) STRICT;

CREATE INDEX idx_sessions_user_id    ON sessions (user_id);
CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

-- Webhook idempotency ledger.
-- Telegram retries undelivered updates, so the bot inserts update_id before handling it.
-- A duplicate insert fails on the primary key and the handler is skipped.
-- status lets a failed attempt be retried and a completed one be ignored.
CREATE TABLE processed_updates (
  update_id   INTEGER PRIMARY KEY CHECK (update_id >= 0),
  status      TEXT    NOT NULL DEFAULT 'processing'
                      CHECK (status IN ('processing', 'done', 'failed')),
  received_at INTEGER NOT NULL
) STRICT;

CREATE INDEX idx_processed_updates_received_at ON processed_updates (received_at);
