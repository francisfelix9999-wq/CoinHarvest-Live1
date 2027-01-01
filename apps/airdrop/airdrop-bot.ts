import { Bot, InlineKeyboard } from "grammy";
import fs from "node:fs";

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHANNEL = process.env.CHANNEL_USERNAME; // example: @yourchannel
const DATA_FILE = process.env.DATA_FILE ?? "airdrop-data.json";

if (!BOT_TOKEN || !CHANNEL) {
  console.error("Missing BOT_TOKEN or CHANNEL_USERNAME");
  process.exit(1);
}

const REFERRAL_POINTS = 50;
const CHANNEL_POINTS = 100;

type User = {
  id: number;
  name: string;
  points: number;
  referrals: number;
  referredBy?: number;
  channelClaimed: boolean;
};
type Db = { users: Record<string, User> };

function loadDb(): Db {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as Db;
  } catch {
    return { users: {} };
  }
}

function saveDb(): void {
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

const db = loadDb();

function getOrCreate(id: number, name: string): { user: User; isNew: boolean } {
  const key = String(id);
  const existing = db.users[key];
  if (existing) return { user: existing, isNew: false };
  const user: User = { id, name, points: 0, referrals: 0, channelClaimed: false };
  db.users[key] = user;
  return { user, isNew: true };
}

const bot = new Bot(BOT_TOKEN);

const menu = new InlineKeyboard()
  .text("✅ Claim channel reward", "claim_channel").row()
  .text("👥 My referral link", "referral").row()
  .text("💰 My points", "points");

bot.command("start", async (ctx) => {
  const from = ctx.from;
  if (!from) return;

  const { user, isNew } = getOrCreate(from.id, from.first_name);

  // Referral: only for brand-new users, only with a valid referrer, never self.
  const refText = ctx.match?.trim();
  if (isNew && refText && /^\d+$/.test(refText)) {
    const refId = Number(refText);
    const referrer = db.users[String(refId)];
    if (refId !== from.id && referrer) {
      user.referredBy = refId;
      referrer.referrals += 1;
      referrer.points += REFERRAL_POINTS;
    }
  }

  saveDb();

  await ctx.reply(
    `Welcome${isNew ? "" : " back"}, ${from.first_name}!\n\n` +
      `Complete the tasks below to earn points.`,
    { reply_markup: menu },
  );
});

bot.callbackQuery("claim_channel", async (ctx) => {
  const { user } = getOrCreate(ctx.from.id, ctx.from.first_name);

  if (user.channelClaimed) {
    await ctx.answerCallbackQuery({ text: "You already claimed this reward.", show_alert: true });
    return;
  }

  try {
    const member = await bot.api.getChatMember(CHANNEL, ctx.from.id);
    const isMember = ["member", "administrator", "creator"].includes(member.status);

    if (!isMember) {
      await ctx.answerCallbackQuery({ text: "Join the channel first, then try again.", show_alert: true });
      return;
    }

    user.channelClaimed = true;
    user.points += CHANNEL_POINTS;
    saveDb();
    await ctx.answerCallbackQuery({ text: `Verified! +${CHANNEL_POINTS} points`, show_alert: true });
  } catch (err) {
    console.error("Membership check failed:", err);
    await ctx.answerCallbackQuery({
      text: "Could not check membership. Make sure the bot is an admin of the channel.",
      show_alert: true,
    });
  }
});

bot.callbackQuery("referral", async (ctx) => {
  const link = `https://t.me/${ctx.me.username}?start=${ctx.from.id}`;
  await ctx.answerCallbackQuery();
  await ctx.reply(
    `Share your link. You earn ${REFERRAL_POINTS} points for each new person who starts the bot with it:\n\n${link}`,
  );
});

bot.callbackQuery("points", async (ctx) => {
  const { user } = getOrCreate(ctx.from.id, ctx.from.first_name);
  await ctx.answerCallbackQuery();
  await ctx.reply(`Points: ${user.points}\nReferrals: ${user.referrals}`);
});

bot.catch((err) => {
  console.error("Bot error:", err.error);
});

bot.start();
console.log("Airdrop bot running");
