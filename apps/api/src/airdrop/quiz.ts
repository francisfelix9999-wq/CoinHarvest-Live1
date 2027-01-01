import { randomInt } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { pool } from "./store.js";

// Each line: question|correct answer|wrong|wrong
const BANK: Record<string, string[]> = {
  crypto: [
    "Who is credited with creating Bitcoin?|Satoshi Nakamoto|Vitalik Buterin|Elon Musk",
    "What is Bitcoin's maximum supply?|21 million|100 million|1 billion",
    "What is Ethereum's native coin?|Ether|Gas|Satoshi",
    "What should you do with a private key?|Keep it secret|Post it online|Send it to support",
    "What does a Bitcoin halving cut in half?|Block reward|Your balance|Coin price",
  ],
  forex: [
    "One pip on EUR/USD is usually|0.0001|0.01|1.0",
    "A bull market means prices are|Rising|Falling|Frozen",
    "A stop-loss is used to|Limit a loss|Guarantee profit|Add leverage",
    "In EUR/USD, the base currency is|EUR|USD|GBP",
    "Leverage increases|Both gains and losses|Only gains|Only losses",
  ],
  geography: [
    "What is the capital of Nigeria?|Abuja|Lagos|Kano",
    "Which is the largest ocean?|Pacific|Atlantic|Indian",
    "What is the capital of Japan?|Tokyo|Kyoto|Osaka",
    "Egypt is mainly on which continent?|Africa|Europe|South America",
    "Nairobi is the capital of|Kenya|Ghana|Uganda",
  ],
  science: [
    "What is the formula for water?|H2O|CO2|O2",
    "Which is called the Red Planet?|Mars|Venus|Jupiter",
    "Which gas do plants take in to make food?|Carbon dioxide|Helium|Nitrogen",
    "Water boils at sea level at|100°C|50°C|200°C",
    "Which organ pumps blood?|Heart|Liver|Lung",
  ],
  logic: [
    "2, 4, 8, 16, ?|32|24|20",
    "A farmer has 17 sheep. All but 9 die. How many are left?|9|8|17",
    "If today is Friday, what day is it in 3 days?|Monday|Sunday|Tuesday",
    "5 machines make 5 items in 5 minutes. How long for 100 machines to make 100?|5 minutes|100 minutes|20 minutes",
    "All cats are animals. Tom is a cat. So Tom is|An animal|A dog|Unknown",
  ],
  memory: [
    "1, 1, 2, 3, 5, ?|8|7|10",
    "3, 6, 9, ?|12|15|11",
    "A, C, E, G, ?|I|H|J",
    "1, 4, 9, 16, ?|25|20|32",
    "2, 6, 12, 20, ?|30|28|26",
  ],
};

const DAILY_PLAYS = 5;

const SCHEMA = `CREATE TABLE IF NOT EXISTS airdrop_rounds (
  id SERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  mode TEXT NOT NULL,
  answer_key JSONB NOT NULL,
  correct INTEGER,
  points INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
)`;

const TODAY = "(started_at AT TIME ZONE 'UTC')::date = (now() AT TIME ZONE 'UTC')::date";

let ready: Promise<unknown> | undefined;
const ensure = () =>
  (ready ??= pool.query(SCHEMA).catch((err) => {
    ready = undefined;
    throw err;
  }));

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function pick(mode: string): string[] {
  const all = Object.values(BANK).flat();
  if (mode === "daily") return shuffle(all).slice(0, 10);
  if (mode === "mixed") return shuffle(all).slice(0, 5);
  return shuffle(BANK[mode] ?? []).slice(0, 5);
}

type Auth = (req: FastifyRequest, reply: FastifyReply) => Promise<number | null>;

export function registerQuizRoutes(app: FastifyInstance, auth: Auth) {
  app.post("/v1/airdrop/quiz/start", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    await ensure();
    const mode = String((req.body as { mode?: string } | null)?.mode);
    const chosen = pick(mode);
    if (!chosen.length) return reply.code(400).send({ error: "Unknown quiz" });

    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query("SELECT 1 FROM airdrop_users WHERE id = $1 FOR UPDATE", [id]);
      const used = (await db.query(
        `SELECT count(*) FILTER (WHERE mode <> 'daily')::int AS plays,
           count(*) FILTER (WHERE mode = 'daily')::int AS daily
         FROM airdrop_rounds WHERE user_id = $1 AND ${TODAY}`,
        [id],
      )).rows[0];
      if (mode === "daily" ? used.daily >= 1 : used.plays >= DAILY_PLAYS) {
        await db.query("ROLLBACK");
        return { error: "No plays left today" };
      }

      const key: number[] = [];
      const questions = chosen.map((line) => {
        const [question, ...options] = line.split("|");
        const mixed = shuffle(options);
        key.push(mixed.indexOf(options[0]!));
        return { question, options: mixed };
      });
      const round = (await db.query(
        "INSERT INTO airdrop_rounds (user_id, mode, answer_key) VALUES ($1, $2, $3) RETURNING id",
        [id, mode, JSON.stringify(key)],
      )).rows[0];
      await db.query("COMMIT");
      return { roundId: round.id, questions };
    } catch (err) {
      await db.query("ROLLBACK");
      throw err;
    } finally {
      db.release();
    }
  });

  app.post("/v1/airdrop/quiz/finish", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    await ensure();
    const body = req.body as { roundId?: number; answers?: number[] } | null;
    const roundId = Number(body?.roundId);
    const answers = body?.answers;
    if (!Number.isInteger(roundId) || !Array.isArray(answers)) {
      return reply.code(400).send({ error: "Bad answers" });
    }
    const round = (await pool.query(
      "SELECT answer_key FROM airdrop_rounds WHERE id = $1 AND user_id = $2",
      [roundId, id],
    )).rows[0];
    if (!round) return reply.code(404).send({ error: "Round not found" });
    const correct = (round.answer_key as number[]).filter((a, i) => answers[i] === a).length;
    const points = correct * 50;

    // One statement, so a round can only be paid once.
    const paid = await pool.query(
      `WITH done AS (
         UPDATE airdrop_rounds SET correct = $3, points = $4, finished_at = now()
         WHERE id = $1 AND user_id = $2 AND finished_at IS NULL RETURNING points
       )
       UPDATE airdrop_users u SET points = u.points + done.points FROM done WHERE u.id = $2`,
      [roundId, id, correct, points],
    );
    return paid.rowCount ? { correct, points } : { error: "Round already finished" };
  });

  app.get("/v1/airdrop/quiz/stats", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    await ensure();
    const totals = (await pool.query(
      `SELECT count(*) FILTER (WHERE finished_at IS NOT NULL)::int AS rounds,
         COALESCE(round(100.0 * sum(correct) /
           NULLIF(sum(jsonb_array_length(answer_key)) FILTER (WHERE finished_at IS NOT NULL), 0)), 0)::int AS accuracy,
         count(*) FILTER (WHERE mode <> 'daily' AND ${TODAY})::int AS plays_used,
         count(*) FILTER (WHERE mode = 'daily' AND ${TODAY})::int AS daily_used
       FROM airdrop_rounds WHERE user_id = $1`,
      [id],
    )).rows[0];
    const recent = (await pool.query(
      `SELECT mode, correct, points, jsonb_array_length(answer_key) AS total, finished_at
       FROM airdrop_rounds WHERE user_id = $1 AND finished_at IS NOT NULL
       ORDER BY finished_at DESC LIMIT 8`,
      [id],
    )).rows;
    return {
      ...totals,
      playsLeft: Math.max(0, DAILY_PLAYS - totals.plays_used),
      categories: Object.entries(BANK).map(([name, list]) => ({ name, count: list.length })),
      recent,
    };
  });
}
