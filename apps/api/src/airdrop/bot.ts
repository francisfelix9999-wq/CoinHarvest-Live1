import { Bot, InlineKeyboard } from "grammy";
import type Database from "better-sqlite3";

export function createAirdropBot(token: string, channel: string, db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS airdrop_users (
    id INTEGER PRIMARY KEY,
    points INTEGER NOT NULL DEFAULT 0,
    referrals INTEGER NOT NULL DEFAULT 0,
    claimed INTEGER NOT NULL DEFAULT 0
  )`);

  const bot = new Bot(token);
  const find = db.prepare("SELECT * FROM airdrop_users WHERE id = ?");
  const create = db.prepare("INSERT OR IGNORE INTO airdrop_users (id) VALUES (?)");
  const refer = db.prepare("UPDATE airdrop_users SET referrals = referrals + 1, points = points + 50 WHERE id = ?");
  const claim = db.prepare("UPDATE airdrop_users SET claimed = 1, points = points + 100 WHERE id = ? AND claimed = 0");

  const menu = new InlineKeyboard()
    .text("Claim channel reward", "claim").row()
    .text("My referral link", "referral").row()
    .text("My points", "points");

  bot.command("start", async (ctx) => {
    if (!ctx.from) return;
    const isNew = create.run(ctx.from.id).changes === 1;
    const ref = Number(ctx.match);
    if (isNew && ref > 0 && ref !== ctx.from.id) refer.run(ref);
    await ctx.reply("Welcome! Earn points below.", { reply_markup: menu });
  });

  bot.callbackQuery("claim", async (ctx) => {
    create.run(ctx.from.id);
    let text = "Join the channel first, then try again.";
    try {
      const m = await ctx.api.getChatMember(channel, ctx.from.id);
      if (["member", "administrator", "creator"].includes(m.status)) {
        text = claim.run(ctx.from.id).changes ? "Verified! +100 points" : "Already claimed.";
      }
    } catch (err) {
      console.error(err);
      text = "Could not check membership. Try again later.";
    }
    await ctx.answerCallbackQuery({ text, show_alert: true });
  });

  bot.callbackQuery("referral", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply(`https://t.me/${ctx.me.username}?start=${ctx.from.id}`);
  });

  bot.callbackQuery("points", async (ctx) => {
    create.run(ctx.from.id);
    const u = find.get(ctx.from.id) as { points: number; referrals: number };
    await ctx.answerCallbackQuery();
    await ctx.reply(`Points: ${u.points}\nReferrals: ${u.referrals}`);
  });

  return bot;
}
