import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Bot } from "grammy";
import { claimTask, ensureSchema, pool } from "./store.js";

const CODE_REWARD = 100;
const MAX_WRONG_CODES = 5;
const WRONG_CODE_WINDOW_MS = 10 * 60 * 1000;

// Checks that the request really comes from Telegram.
function telegramUser(header: string | undefined, token: string) {
  if (!header?.startsWith("tma ")) return null;
  const params = new URLSearchParams(header.slice(4));
  const hash = Buffer.from(params.get("hash") ?? "", "hex");
  params.delete("hash");
  const data = [...params].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const key = createHmac("sha256", "WebAppData").update(token.trim()).digest();
  const expected = createHmac("sha256", key).update(data).digest();
  if (hash.length !== expected.length || !timingSafeEqual(hash, expected)) return null;
  if (Date.now() / 1000 - Number(params.get("auth_date")) > 86400) return null;
  try {
    return JSON.parse(params.get("user") ?? "") as { id: number; first_name?: string };
  } catch {
    return null;
  }
}

let nameColumn: Promise<unknown> | undefined;
let codeTable: Promise<unknown> | undefined;
const wrongCodes = new Map<number, { count: number; since: number }>();

export function registerAirdropRoutes(app: FastifyInstance, bot: Bot, token: string) {
  const auth = async (req: FastifyRequest, reply: FastifyReply) => {
    const user = telegramUser(req.headers.authorization, token);
    if (!user) {
      const me = await bot.api.getMe();
      await reply.code(401).send({ error: `Sign-in rejected. Server bot: @${me.username}` });
      return null;
    }
    await ensureSchema();
    nameColumn ??= pool.query("ALTER TABLE airdrop_users ADD COLUMN IF NOT EXISTS name TEXT")
      .catch((err) => {
        nameColumn = undefined;
        throw err;
      });
    await nameColumn;
    await pool.query(
      `INSERT INTO airdrop_users (id, name) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [user.id, (user.first_name ?? "Player").slice(0, 32)],
    );
    return user.id;
  };

  app.get("/v1/airdrop/leaderboard", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const top = (await pool.query(
      `SELECT COALESCE(name, 'Player') AS name, points, id = $1 AS me
       FROM airdrop_users ORDER BY points DESC, id LIMIT 20`,
      [id],
    )).rows;
    const rank = (await pool.query(
      `SELECT count(*)::int + 1 AS rank FROM airdrop_users
       WHERE points > (SELECT points FROM airdrop_users WHERE id = $1)`,
      [id],
    )).rows[0].rank;
    return { top, rank };
  });

  app.get("/v1/airdrop/me", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const user = (await pool.query(
      `SELECT points, referrals, streak, multitap_level, energy_level, last_spin_at,
        COALESCE(last_checkin = (now() AT TIME ZONE 'UTC')::date, FALSE) AS checked_in,
        LEAST(energy_level * 500,
          energy + floor(extract(epoch FROM now() - energy_updated_at))::int) AS energy
       FROM airdrop_users WHERE id = $1`,
      [id],
    )).rows[0];
    const tasks = (await pool.query(
      `SELECT t.id, t.kind, t.title, t.partner, t.url, t.reward, t.referrals_needed,
        c.user_id IS NOT NULL AS done
       FROM airdrop_tasks t
       LEFT JOIN airdrop_claims c ON c.task_id = t.id AND c.user_id = $1
       WHERE t.active
         AND (t.starts_at IS NULL OR t.starts_at <= now())
         AND (t.ends_at IS NULL OR t.ends_at > now())
         AND (t.cap IS NULL OR t.claims_count < t.cap OR c.user_id IS NOT NULL)
       ORDER BY t.kind, t.reward`,
      [id],
    )).rows;
    return { user, tasks, botUsername: "coinharvest_live_bot", userId: id };
  });

  app.post("/v1/airdrop/tasks/:taskId/open", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const { taskId } = req.params as { taskId: string };
    await pool.query(
      `INSERT INTO airdrop_task_opens (user_id, task_id)
       SELECT $1, id FROM airdrop_tasks WHERE id = $2 ON CONFLICT DO NOTHING`,
      [id, taskId],
    );
    return { ok: true };
  });

  app.post("/v1/airdrop/tasks/:taskId/claim", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const { taskId } = req.params as { taskId: string };
    const task = (await pool.query("SELECT kind, chat_id FROM airdrop_tasks WHERE id = $1", [taskId])).rows[0];
    if (task?.kind === "channel") {
      try {
        const m = await bot.api.getChatMember(task.chat_id, id);
        if (!["member", "administrator", "creator"].includes(m.status)) return { result: "not_ready" };
      } catch (err) {
        req.log.error(err);
        return { result: "not_ready" };
      }
    }
    return { result: await claimTask(id, taskId) };
  });

  // Daily secret code. Set DAILY_CODE in Render and change it each day.
  app.post("/v1/airdrop/code", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;

    const secret = (process.env.DAILY_CODE ?? "").trim().toUpperCase();
    if (!secret) return { error: "No code today" };

    const now = Date.now();
    let tries = wrongCodes.get(id);
    if (!tries || now - tries.since > WRONG_CODE_WINDOW_MS) tries = { count: 0, since: now };
    if (tries.count >= MAX_WRONG_CODES) return { error: "Too many tries. Wait 10 minutes" };

    const raw = (req.body as { code?: unknown } | null)?.code;
    const guess = typeof raw === "string" ? raw.trim().toUpperCase() : "";
    if (guess !== secret) {
      wrongCodes.set(id, { count: tries.count + 1, since: tries.since });
      return { error: "Wrong code" };
    }

    codeTable ??= pool.query(
      `CREATE TABLE IF NOT EXISTS airdrop_code_claims (
         user_id BIGINT NOT NULL,
         day DATE NOT NULL,
         PRIMARY KEY (user_id, day)
       )`,
    ).catch((err) => {
      codeTable = undefined;
      throw err;
    });
    await codeTable;

    const row = (await pool.query(
      `WITH claim AS (
         INSERT INTO airdrop_code_claims (user_id, day)
         VALUES ($1, (now() AT TIME ZONE 'UTC')::date)
         ON CONFLICT DO NOTHING RETURNING user_id
       )
       UPDATE airdrop_users SET points = points + $2
       WHERE id IN (SELECT user_id FROM claim) RETURNING points`,
      [id, CODE_REWARD],
    )).rows[0];
    return row ? { result: "ok" } : { result: "already" };
  });

  app.post("/v1/airdrop/tap", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const taps = Number((req.body as { taps?: number } | null)?.taps);
    if (!Number.isInteger(taps) || taps < 1 || taps > 50) return reply.code(400).send({ error: "Bad taps" });
    const row = (await pool.query(
      `UPDATE airdrop_users u SET points = u.points + c.used, energy = c.avail - c.used,
        energy_updated_at = u.energy_updated_at + c.secs * interval '1 second'
       FROM (SELECT id, avail, secs, LEAST($2::int * multitap_level, avail) AS used
         FROM (SELECT id, multitap_level, secs, LEAST(energy_level * 500, energy + secs) AS avail
           FROM (SELECT *, floor(extract(epoch FROM now() - energy_updated_at))::int AS secs
             FROM airdrop_users WHERE id = $1 FOR UPDATE) a) b) c
       WHERE u.id = c.id RETURNING u.points, u.energy`,
      [id, taps],
    )).rows[0];
    return row;
  });

  app.post("/v1/airdrop/checkin", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const next = `(CASE WHEN last_checkin = (now() AT TIME ZONE 'UTC')::date - 1
      THEN streak % 7 + 1 ELSE 1 END)`;
    const row = (await pool.query(
      `UPDATE airdrop_users SET streak = ${next}, points = points + 20 * ${next},
        last_checkin = (now() AT TIME ZONE 'UTC')::date
       WHERE id = $1 AND last_checkin IS DISTINCT FROM (now() AT TIME ZONE 'UTC')::date
       RETURNING points, streak`,
      [id],
    )).rows[0];
    return row ?? { error: "Already checked in today" };
  });

  app.post("/v1/airdrop/spin", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const roll = randomInt(100);
    const prize = roll < 40 ? 10 : roll < 70 ? 20 : roll < 90 ? 50 : roll < 98 ? 100 : 250;
    const row = (await pool.query(
      `UPDATE airdrop_users SET points = points + $2, last_spin_at = now()
       WHERE id = $1 AND (last_spin_at IS NULL OR last_spin_at <= now() - interval '24 hours')
       RETURNING points`,
      [id, prize],
    )).rows[0];
    return row ? { prize, points: row.points } : { error: "Next spin is not ready" };
  });

  app.post("/v1/airdrop/upgrade", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const type = (req.body as { type?: string } | null)?.type;
    if (type !== "multitap" && type !== "energy") return reply.code(400).send({ error: "Bad upgrade" });
    const col = type === "multitap" ? "multitap_level" : "energy_level";
    const row = (await pool.query(
      `UPDATE airdrop_users SET ${col} = ${col} + 1, points = points - 500 * ${col}
       WHERE id = $1 AND ${col} < 10 AND points >= 500 * ${col}
       RETURNING points, multitap_level, energy_level`,
      [id],
    )).rows[0];
    return row ?? { error: "Not enough points or max level" };
  });
}
