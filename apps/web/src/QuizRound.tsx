import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  SUBJECTS,
  gradeRound,
  pickRandom,
  subjectCounts,
  toClientQuestion,
  type Difficulty,
} from "./data/quizzes.js";
import { pool } from "./store.js";

const POINTS_PER_CORRECT = 10;
const PERFECT_BONUS = 20;
const DEFAULT_ROUND_SIZE = 5;
const MAX_ROUND_SIZE = 10;
const STARTS_PER_MINUTE = 10;
const HISTORY_LIMIT = 20;
const ROUND_TTL = "15 minutes";
const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

type Auth = (req: FastifyRequest, reply: FastifyReply) => Promise<number | null>;

let schemaReady: Promise<unknown> | undefined;

function ensureQuizSchema() {
  schemaReady ??= pool
    .query(`
      CREATE TABLE IF NOT EXISTS quiz_rounds (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL,
        subject TEXT,
        difficulty TEXT,
        question_ids TEXT[] NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        graded_at TIMESTAMPTZ,
        score INT,
        points INT
      )
    `)
    .then(() =>
      pool.query(
        "CREATE INDEX IF NOT EXISTS quiz_rounds_user_created ON quiz_rounds (user_id, created_at)",
      ),
    )
    .catch((err: unknown) => {
      schemaReady = undefined;
      throw err;
    });
  return schemaReady;
}

export function registerQuizRoutes(app: FastifyInstance, auth: Auth) {
  // Subject catalog with question counts for the Play grid.
  app.get("/v1/quiz/catalog", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    const counts = subjectCounts();
    return {
      subjects: SUBJECTS.map((s) => ({ ...s, questionCount: counts[s.id] ?? 0 })),
      difficulties: DIFFICULTIES,
    };
  });

  // Scored-round history and lifetime totals for the Profile screen.
  app.get("/v1/quiz/history", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    await ensureQuizSchema();

    const rows = (await pool.query(
      `SELECT id, subject, score, points, graded_at,
         COALESCE(array_length(question_ids, 1), 0)::int AS total
       FROM quiz_rounds
       WHERE user_id = $1 AND graded_at IS NOT NULL
       ORDER BY graded_at DESC
       LIMIT ${HISTORY_LIMIT}`,
      [id],
    )).rows;

    const totals = (await pool.query(
      `SELECT count(*)::int AS scored,
         COALESCE(sum(score), 0)::int AS correct,
         COALESCE(sum(array_length(question_ids, 1)), 0)::int AS total
       FROM quiz_rounds
       WHERE user_id = $1 AND graded_at IS NOT NULL`,
      [id],
    )).rows[0];

    const accuracy = totals.total > 0 ? Math.round((totals.correct / totals.total) * 100) : 0;

    return {
      rounds: rows.map((r: any) => {
        const subject = r.subject ? SUBJECTS.find((s) => s.id === r.subject) : undefined;
        return {
          id: String(r.id),
          title: subject?.name ?? "Mixed Quiz",
          subject: r.subject ?? null,
          icon: subject?.icon ?? "🎮",
          score: r.score ?? 0,
          total: r.total ?? 0,
          points: r.points ?? 0,
          playedAt: r.graded_at,
        };
      }),
      stats: {
        scored: totals.scored,
        correct: totals.correct,
        total: totals.total,
        accuracy,
      },
    };
  });

  // Start a round. Picks questions on the server and stores their ids.
  app.post("/v1/quiz/rounds", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    await ensureQuizSchema();

    const body = (req.body ?? {}) as {
      subject?: unknown;
      difficulty?: unknown;
      count?: unknown;
    };

    let subject: string | undefined;
    if (body.subject !== undefined && body.subject !== null) {
      if (typeof body.subject !== "string" || !SUBJECTS.some((s) => s.id === body.subject)) {
        return reply.code(400).send({ error: "Unknown subject" });
      }
      subject = body.subject;
    }

    let difficulty: Difficulty | undefined;
    if (body.difficulty !== undefined && body.difficulty !== null) {
      if (typeof body.difficulty !== "string" || !DIFFICULTIES.includes(body.difficulty as Difficulty)) {
        return reply.code(400).send({ error: "Unknown difficulty" });
      }
      difficulty = body.difficulty as Difficulty;
    }

    let count = DEFAULT_ROUND_SIZE;
    if (body.count !== undefined) {
      if (
        typeof body.count !== "number" ||
        !Number.isInteger(body.count) ||
        body.count < 1 ||
        body.count > MAX_ROUND_SIZE
      ) {
        return reply.code(400).send({ error: "Bad count" });
      }
      count = body.count;
    }

    // Rate limit: cap how many rounds one player can start per minute.
    const recent = (await pool.query(
      `SELECT count(*)::int AS n FROM quiz_rounds
       WHERE user_id = $1 AND created_at > now() - interval '1 minute'`,
      [id],
    )).rows[0].n;
    if (recent >= STARTS_PER_MINUTE) {
      return reply.code(429).send({ error: "Slow down, too many rounds" });
    }

    // Only include filters that were actually set, so no undefined values are passed.
    const filter: { subject?: string; difficulty?: Difficulty } = {};
    if (subject) filter.subject = subject;
    if (difficulty) filter.difficulty = difficulty;

    const questions = pickRandom(count, filter);
    if (questions.length === 0) {
      return reply.code(404).send({ error: "No questions match" });
    }

    const row = (await pool.query(
      `INSERT INTO quiz_rounds (user_id, subject, difficulty, question_ids)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [id, subject ?? null, difficulty ?? null, questions.map((q) => q.id)],
    )).rows[0];

    return {
      roundId: String(row.id),
      questions: questions.map(toClientQuestion),
    };
  });

  // Submit answers. The server grades against its own answer key and awards points.
  app.post("/v1/quiz/rounds/:roundId/submit", async (req, reply) => {
    const id = await auth(req, reply);
    if (!id) return reply;
    await ensureQuizSchema();

    const { roundId } = req.params as { roundId: string };
    if (!/^\d+$/.test(roundId)) return reply.code(400).send({ error: "Bad round id" });

    const answers = (req.body as { answers?: unknown } | null)?.answers;

    const round = (await pool.query(
      `SELECT question_ids FROM quiz_rounds
       WHERE id = $1 AND user_id = $2 AND graded_at IS NULL
         AND created_at > now() - interval '${ROUND_TTL}'`,
      [roundId, id],
    )).rows[0];
    if (!round) {
      return reply.code(409).send({ error: "Round not found, already graded, or expired" });
    }

    const graded = gradeRound(round.question_ids, answers);
    if (!graded) return reply.code(400).send({ error: "Bad answers" });

    const points =
      graded.score * POINTS_PER_CORRECT + (graded.score === graded.total ? PERFECT_BONUS : 0);

    // Mark the round graded first. Only the request that wins this update awards points,
    // so resubmitting the same round can't pay out twice.
