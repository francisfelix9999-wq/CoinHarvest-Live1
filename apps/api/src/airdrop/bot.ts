import { Bot, InlineKeyboard } from "grammy";
import type Database from "better-sqlite3";
import pg from "pg";

export function createAirdropBot(token: string, channel: string, _db: Database.Database) {
  const pool = new pg.Pool({ connectionString: process.env.NEON_DATABASE_URL });
  pool.on("error", (err) => console.error("Neon error:", err.message));

  let ready = false;
  const query = async (sql: string, values: unknown[] = []) => {
    if (!ready) {
      await pool.query(`CREATE TABLE IF NOT EXISTS airdrop_users (
        id BIGINT PRIMARY KEY,
        points INTEGER NOT NULL DEFAULT 0,
        referrals INTEGER NOT NULL DEFAULT 0,
        claimed BOOLEAN NOT NULL DEFAULT FALSE
      )`);
      ready = true;
    }
    return pool.query(sql, values);
  };
  const create = async (id: number) =>
    (await query("INSERT INTO airdrop_users (id) VALUES ($1) ON CONFLICT DO NOTHING", [id])).rowCount === 1;

  const bot = new Bot(token);
  const menu = new InlineKeyboard()
    .text("Claim channel reward", "claim").row()
    .text("My referral link", "referral").row()
    .text("My points", "points");

  bot.command("start", async (ctx) => {
    if (!ctx.from) return;
    const isNew = await create(ctx.from.id);
    const ref = Number(ctx.match);
    if (isNew && Number.isSafeInteger(ref) && ref > 0 && ref !== ctx.from.id) {
      await query("UPDATE airdrop_users SET referrals = referrals + 1, points = points + 50 WHERE id = $1", [ref]);
    }
    await ctx.reply("Welcome! Earn points below.", { reply_markup: menu });
  });

  bot.callbackQuery("claim", async (ctx) => {
    let text = "Join the channel first, then try again.";
    try {
      const m = await ctx.api.getChatMember(channel, ctx.from.id);
      if (["member", "administrator", "creator"].includes(m.status)) {
        await create(ctx.from.id);
        const r = await query(
          "UPDATE airdrop_users SET claimed = TRUE, points = points + 100 WHERE id = $1 AND claimed = FALSE",
          [ctx.from.id],
        );
        text = r.rowCount ? "Verified! +100 points" : "Already claimed.";
      }
    } catch (err) {
      console.error(err);
      text = "Could not check. Try again later.";
    }
    await ctx.answerCallbackQuery({ text, show_alert: true });
  });

  bot.callbackQuery("referral", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply(`https://t.me/${ctx.me.username}?start=${ctx.from.id}`);
  });

  bot.callbackQuery("points", async (ctx) => {
    await ctx.answerCallbackQuery();
    await create(ctx.from.id);
    const u = (await query("SELECT points, referrals FROM airdrop_users WHERE id = $1", [ctx.from.id])).rows[0];
    await ctx.reply(`Points: ${u.points}\nReferrals: ${u.referrals}`);
  });

  return bot;
}
