import { useEffect, useState } from "react";
import type { TelegramUser } from "@tmb/shared";
import { ApiClientError, api, setSessionToken } from "./api/client";

/**
 * Root component for the Telegram Mini App.
 *
 * Sign-in flow:
 *   1. Read raw initData from window.Telegram.WebApp. Never use initDataUnsafe.
 *   2. Send initData to POST /v1/auth/session. The server verifies the signature.
 *   3. Keep the returned session token in memory only, via setSessionToken.
 *
 * Outside Telegram, initData is empty, so the app shows a message instead of
 * attempting a sign-in that the server would reject.
 */

/** The subset of the Telegram WebApp object this app uses. */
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

const GENERIC_ERROR = "Something went wrong. Please close and reopen the app.";

function getWebApp(): TelegramWebApp | undefined {
  return window.Telegram?.WebApp;
}

/** Shows the server's safe message for API errors, and a generic message otherwise. */
function messageFor(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message;
  }
  return GENERIC_ERROR;
}

export function App() {
  const [state, setState] = useState<AppState>({ status: "loading" });

  useEffect(() => {
    const webApp = getWebApp();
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
        if (cancelled) {
          return;
        }
        setSessionToken(session.token);
        setState({ status: "ready", user: session.user });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setState({ status: "error", message: messageFor(error) });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <main className="screen">
        <p className="muted">Connecting…</p>
      </main>
    );
  }

  if (state.status === "outside-telegram") {
    return (
      <main className="screen">
        <h1>Open in Telegram</h1>
        <p className="muted">This app runs inside Telegram. Open it from your bot to continue.</p>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="screen">
        <h1>Unable to sign in</h1>
        <p className="muted" role="alert">
          {state.message}
        </p>
      </main>
    );
  }

  return (
    <main className="screen">
      <h1>Welcome, {state.user.firstName}</h1>
      {state.user.username !== undefined ? (
        <p className="muted">@{state.user.username}</p>
      ) : null}
    </main>
  );
}
