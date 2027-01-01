import { useEffect, useState } from "react";
import type { TelegramUser } from "@tmb/shared";
import { ApiClientError, api, setSessionToken } from "./api/client";

interface TelegramWebApp {
  readonly initData: string;
  ready(): void;
  expand(): void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

type AppState =
  | { readonly status: "loading" }
  | { readonly status: "outside-telegram" }
  | { readonly status: "ready"; readonly user: TelegramUser }
  | { readonly status: "error"; readonly message: string };

const MAX_ENERGY = 500;

function CoinGame({ name }: { name: string }) {
  const [game, setGame] = useState({ score: 0, energy: MAX_ENERGY });
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setGame((g) => ({ ...g, energy: Math.min(MAX_ENERGY, g.energy + 1) }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  function tap() {
    setPressed(true);
    setGame((g) => (g.energy > 0 ? { score: g.score + 1, energy: g.energy - 1 } : g));
  }

  return (
    <main className="screen" style={{ userSelect: "none", textAlign: "center" }}>
      <p className="muted">Welcome, {name}</p>
      <h1 style={{ fontSize: 48, margin: 8 }}>{game.score.toLocaleString()}</h1>

      <button
        type="button"
        aria-label="Tap the coin"
        onPointerDown={tap}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        style={{
          width: 240,
          height: 240,
          margin: "24px auto",
          borderRadius: "50%",
          border: "12px solid #d99a16",
          background: "#ffc93c",
          fontSize: 110,
          touchAction: "none",
          transform: pressed ? "scale(0.94)" : "scale(1)",
          transition: "transform 0.08s",
        }}
      >
        🌱
      </button>

      <p>⚡ {game.energy} / {MAX_ENERGY}</p>
      <progress value={game.energy} max={MAX_ENERGY} style={{ width: "80%", height: 16 }} />
    </main>
  );
}

export function App() {
  const [state, setState] = useState<AppState>({ status: "loading" });

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (webApp === undefined || webApp.initData === "") {
      setState({ status: "outside-telegram" });
      return;
    }

    webApp.ready();
    webApp.expand();

    let cancelled = false;

    api
      .createSession({ initData: webApp.initData })
      .then((session) => {
        if (cancelled) return;
        setSessionToken(session.token);
        setState({ status: "ready", user: session.user });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof ApiClientError
            ? error.message
            : "Something went wrong. Please close and reopen the app.";
        setState({ status: "error", message });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "ready") {
    return <CoinGame name={state.user.firstName} />;
  }

  return (
    <main className="screen">
      {state.status === "loading" && <p className="muted">Connecting…</p>}
      {state.status === "outside-telegram" && <h1>Open in Telegram</h1>}
      {state.status === "error" && <p role="alert">{state.message}</p>}
    </main>
  );
}
