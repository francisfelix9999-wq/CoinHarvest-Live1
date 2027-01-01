import { Bot, InlineKeyboard } from "grammy";
import { ensureSchema, pool } from "./store.js";

const CHANNEL_BONUS = 100;
const REFERRAL_BONUS = 50;
const MEMBER_STATUSES = ["member", "administrator", "creator"];

export async function createAirdropBot(token: string, channel: string) {
  await ensureSchema();
  await pool.query(
    "ALTER TABLE airdrop_users ADD COLUMN IF NOT EXISTS channel_claimed BOOLEAN NOT NULL DEFAULT FALSE",
  );

  const bot = new Bot(token);

  const menu = new InlineKeyboard()
    .text("Claim channel reward", "claim").row()
    .text("My referral link", "referral").row()
    .text("My points", "points");

  bot.catch((err) => console.error("Bot error:", err));

  bot.command("start", async (ctx) => {
    if (!ctx.from) return;
    const userId = ctx.from.id;
    const ref = (ctx.match ?? "").trim();

    // Only a brand-new user counts as a referral, and only once.
    const inserted = await pool.query(
      "INSERT INTO airdrop_users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING RETURNING id",
      [userId],
    );
    if (inserted.rowCount === 1 && /^\d+$/.test(ref) && ref !== String(userId)) {
      await pool.query(
        "UPDATE airdrop_users SET referrals = referrals + 1, points = points + $2 WHERE id = $1",
        [Number(ref), REFERRAL_BONUS],
      );
    }

    await ctx.reply("Welcome! Earn points below.", { reply_markup: menu });
  });

  bot.callbackQuery("claim", async (ctx) => {
    const userId = ctx.from.id;
    await pool.query(
      "INSERT INTO airdrop_users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING",
      [userId],
    );

    let text = "Join the channel first, then try again.";
    try {
      const m = await ctx.api.getChatMember(channel, userId);
      if (MEMBER_STATUSES.includes(m.status)) {
        const claimed = await pool.query(
          `UPDATE airdrop_users SET channel_claimed = TRUE, points = points + $2
           WHERE id = $1 AND channel_claimed = FALSE RETURNING id`,
          [userId, CHANNEL_BONUS],
        );
        text = claimed.rowCount
          ? `Verified! +${CHANNEL_BONUS} points`
          : "Already claimed.";
      }
    } catch (err) {
      console.error("Channel check failed:", err);
      text = "Could not check membership. Try again later.";
    }

    await ctx.answerCallbackQuery({ text, show_alert: true });
  });

  bot.callbackQuery("referral", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply(`https://t.me/${ctx.me.username}?start=${ctx.from.id}`);
  });

  bot.callbackQuery("points", async (ctx) => {
    const userId = ctx.from.id;
    await pool.query(
      "INSERT INTO airdrop_users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING",
      [userId],
    );
    const u = (await pool.query(
      "SELECT points, referrals FROM airdrop_users WHERE id = $1",
      [userId],
    )).rows[0];

    await ctx.answerCallbackQuery();
    await ctx.reply(`Points: ${u.points}\nReferrals: ${u.referrals}`);
  });

  return bot;
}
