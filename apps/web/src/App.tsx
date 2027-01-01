import { useEffect, useState } from "react";
import type { TelegramUser } from "@tmb/shared";
import { api, setSessionToken } from "./api/client";

interface TelegramWebApp {
  readonly initData: string;
  ready(): void;
  expand(): void;
  openTelegramLink(url: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const BOT = "https://t.me/coinharvest_live_bot";
const MAX = 500;

function open(url: string) {
  window.Telegram?.WebApp?.openTelegramLink(url);
}

const action = {
  width: "100%", padding: 16, marginTop: 12, borderRadius: 14,
  border: "none", background: "#ffc93c", color: "#14210f",
  fontSize: 17, fontWeight: 700,
} as const;

function Game({ name }: { name: string }) {
  const [tab, setTab] = useState("Tap");
  const [game, setGame] = useState({ score: 0, energy: MAX });

  useEffect(() => {
    const t = window.setInterval(
      () => setGame((g) => ({ ...g, energy: Math.min(MAX, g.energy + 1) })),
      1000,
    );
    return () => window.clearInterval(t);
  }, []);

  function invite() {
    const raw = new URLSearchParams(window.Telegram?.WebApp?.initData).get("user");
    if (!raw) return;
    const { id } = JSON.parse(raw) as { id: number };
    const link = encodeURIComponent(`${BOT}?start=${id}`);
    open(`https://t.me/share/url?url=${link}&text=Join%20me%20on%20CoinHarvest`);
  }

  return (
    <main style={{ width: "100%", maxWidth: 420, margin: "0 auto", padding: "16px 16px 90px", textAlign: "center", userSelect: "none" }}>
      {tab === "Tap" && (
        <>
          <p>{name}’s harvest</p>
          <h1 style={{ fontSize: 48, margin: 8 }}>🪙 {game.score.toLocaleString()}</h1>
          <button
            type="button"
            aria-label="Tap the coin"
            onPointerDown={() =>
              setGame((g) => (g.energy > 0 ? { score: g.score + 1, energy: g.energy - 1 } : g))
            }
            style={{ width: 240, height: 240, margin: "20px auto", borderRadius: "50%", border: "12px solid #d99a16", background: "#ffc93c", fontSize: 110, touchAction: "none" }}
          >
            🌱
          </button>
          <p>⚡ {game.energy} / {MAX}</p>
          <progress value={game.energy} max={MAX} style={{ width: "100%" }} />
        </>
      )}

      {tab === "Tasks" && (
        <>
          <h1>Tasks</h1>
          <p>Join our channel, then claim your reward in the bot chat. Send /start to see the button.</p>
          <button type="button" style={action} onClick={() => open(BOT)}>Open bot chat</button>
        </>
      )}

      {tab === "Friends" && (
        <>
          <h1>Friends</h1>
          <p>Earn 50 bot points for each new friend who starts the bot with your link.</p>
          <button type="button" style={action} onClick={invite}>Invite a friend</button>
        </>
      )}

      <nav style={{ position: "fixed", left: 0, right: 0, bottom: 0, display: "flex", background: "#14210f", paddingBottom: "env(safe-area-inset-bottom)" }}>
        {["Tap", "Tasks", "Friends"].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            style={{ flex: 1, padding: 18, border: "none", background: "none", color: tab === t ? "#ffc93c" : "#aab5a5", fontWeight: 700 }}
          >
            {t}
          </button>
        ))}
      </nav>
    </main>
  );
}

export function App() {
  const [user, setUser] = useState<TelegramUser>();
  const [message, setMessage] = useState("Connecting…");

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp?.initData) {
      setMessage("Open this app in Telegram.");
      return;
    }
    webApp.ready();
    webApp.expand();
    api
      .createSession({ initData: webApp.initData })
      .then((session) => {
        setSessionToken(session.token);
        setUser(session.user);
      })
      .catch(() => setMessage("Could not sign in. Close and reopen the app."));
  }, []);

  return user ? <Game name={user.firstName} /> : <main className="screen"><p>{message}</p></main>;
}
