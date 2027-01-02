import pg from "pg";

export const pool = new pg.Pool({ connectionString: process.env.NEON_DATABASE_URL });
pool.on("error", (err) => console.error("Neon error:", err.message));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS airdrop_users (
  id BIGINT PRIMARY KEY,
  points INTEGER NOT NULL DEFAULT 0,
  referrals INTEGER NOT NULL DEFAULT 0,
  claimed BOOLEAN NOT NULL DEFAULT FALSE
);
ALTER TABLE airdrop_users
  ADD COLUMN IF NOT EXISTS streak INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_checkin DATE,
  ADD COLUMN IF NOT EXISTS last_spin_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS energy INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS energy_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS multitap_level INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS energy_level INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS airdrop_tasks (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('channel','social','referral','sponsor')),
  title TEXT NOT NULL,
  partner TEXT,
  url TEXT,
  chat_id TEXT,
  reward INTEGER NOT NULL CHECK (reward > 0),
  referrals_needed INTEGER,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  cap INTEGER,
  claims_count INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS airdrop_claims (
  user_id BIGINT NOT NULL,
  task_id TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, task_id)
);

CREATE TABLE IF NOT EXISTS airdrop_task_opens (
  user_id BIGINT NOT NULL,
  task_id TEXT NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, task_id)
);

INSERT INTO airdrop_tasks (id, kind, title, url, chat_id, reward, referrals_needed) VALUES
  ('join-channel', 'channel', 'Join FXCrypto Academy', 'https://t.me/fxcryptoacademi', '@fxcryptoacademi', 100, NULL),
  ('ref-1', 'referral', 'Invite 1 friend', NULL, NULL, 50, 1),
  ('ref-3', 'referral', 'Invite 3 friends', NULL, NULL, 200, 3),
  ('ref-5', 'referral', 'Invite 5 friends', NULL, NULL, 500, 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO airdrop_tasks (id, kind, title, partner, url, reward) VALUES
  ('follow-x', 'social', 'Follow us on X', 'X', 'https://x.com/Dummiedotfun', 100),
  ('sub-youtube', 'social', 'Subscribe on YouTube', 'YouTube', 'https://www.youtube.com/@DentalHealthExplained', 100)
ON CONFLICT (id) DO NOTHING;

INSERT INTO airdrop_claims (user_id, task_id)
  SELECT id, 'join-channel' FROM airdrop_users WHERE claimed
ON CONFLICT DO NOTHING;
`;

let ready: Promise<unknown> | undefined;

export function ensureSchema() {
  ready ??= pool.query(SCHEMA).catch((err) => {
    ready = undefined;
    throw err;
  });
  return ready;
}

export type ClaimResult = "ok" | "already" | "unavailable" | "not_ready";

// For 'channel' tasks, call getChatMember BEFORE calling this.
export async function claimTask(userId: number, taskId: string): Promise<ClaimResult> {
  await ensureSchema();
  const db = await pool.connect();
  const stop = async (result: ClaimResult) => {
    await db.query("ROLLBACK");
    return result;
  };
  try {
    await db.query("BEGIN");
    const task = (await db.query(
      `SELECT * FROM airdrop_tasks
       WHERE id = $1 AND active
         AND (starts_at IS NULL OR starts_at <= now())
         AND (ends_at IS NULL OR ends_at > now())
       FOR UPDATE`,
      [taskId],
    )).rows[0];
    if (!task) return await stop("unavailable");

    const user = (await db.query(
      "SELECT referrals, claimed FROM airdrop_users WHERE id = $1 FOR UPDATE",
      [userId],
    )).rows[0];
    if (!user) return await stop("not_ready");
    if (taskId === "join-channel" && user.claimed) return await stop("already");

    const done = await db.query(
      "SELECT 1 FROM airdrop_claims WHERE user_id = $1 AND task_id = $2",
      [userId, taskId],
    );
    if (done.rowCount) return await stop("already");
    if (task.cap !== null && task.claims_count >= task.cap) return await stop("unavailable");
    if (task.kind === "referral" && user.referrals < task.referrals_needed) {
      return await stop("not_ready");
    }
    if (task.kind === "social" || task.kind === "sponsor") {
      const opened = await db.query(
        `SELECT 1 FROM airdrop_task_opens
         WHERE user_id = $1 AND task_id = $2 AND opened_at <= now() - interval '10 seconds'`,
        [userId, taskId],
      );
      if (!opened.rowCount) return await stop("not_ready");
    }

    await db.query("INSERT INTO airdrop_claims (user_id, task_id) VALUES ($1, $2)", [userId, taskId]);
    await db.query(
      "UPDATE airdrop_users SET points = points + $2, claimed = claimed OR $3 WHERE id = $1",
      [userId, task.reward, taskId === "join-channel"],
    );
    await db.query("UPDATE airdrop_tasks SET claims_count = claims_count + 1 WHERE id = $1", [taskId]);
    await db.query("COMMIT");
    return "ok";
  } catch (err) {
    await db.query("ROLLBACK");
    throw err;
  } finally {
    db.release();
  }
}
