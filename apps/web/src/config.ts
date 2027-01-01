/**
 * Validated runtime configuration for apps/web.
 *
 * Reads VITE_* values once at module load and fails fast with a field name and
 * reason, never the value. Every VITE_* value is public and ends up in the
 * browser bundle, so nothing secret belongs here.
 */

const BOT_USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

export interface WebConfig {
  /** Origin of apps/api, for example https://api.example.com. Empty means same-origin (dev proxy). */
  readonly apiBaseUrl: string;
  /** Bot username without the leading @, or null when not configured. */
  readonly botUsername: string | null;
}

/** Treats a missing or whitespace-only value as empty. */
function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

function normalizeApiBaseUrl(raw: string, isProduction: boolean): string {
  if (raw === "") {
    return "";
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid web configuration: VITE_API_BASE_URL must be an absolute URL or empty");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Invalid web configuration: VITE_API_BASE_URL must use http or https");
  }

  if (url.search !== "" || url.hash !== "" || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error(
      "Invalid web configuration: VITE_API_BASE_URL must be an origin with no path, query, or fragment",
    );
  }

  if (isProduction && url.protocol !== "https:") {
    throw new Error("Invalid web configuration: VITE_API_BASE_URL must use https in production");
  }

  return url.origin;
}

function normalizeBotUsername(raw: string): string | null {
  const name = raw.startsWith("@") ? raw.slice(1) : raw;
  if (name === "") {
    return null;
  }
  if (!BOT_USERNAME_PATTERN.test(name)) {
    throw new Error(
      "Invalid web configuration: VITE_BOT_USERNAME must be 5 to 32 letters, digits, or underscores",
    );
  }
  return name;
}

/**
 * Pure function: takes raw values and returns a validated config.
 * Separated from import.meta.env so it can be tested without Vite.
 */
export function loadWebConfig(
  source: { readonly VITE_API_BASE_URL?: string; readonly VITE_BOT_USERNAME?: string },
  isProduction: boolean,
): WebConfig {
  return Object.freeze({
    apiBaseUrl: normalizeApiBaseUrl(clean(source.VITE_API_BASE_URL), isProduction),
    botUsername: normalizeBotUsername(clean(source.VITE_BOT_USERNAME)),
  });
}

/** The validated configuration for this build. Import this everywhere, not import.meta.env. */
export const config: WebConfig = loadWebConfig(
  {
    VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
    VITE_BOT_USERNAME: import.meta.env.VITE_BOT_USERNAME,
  },
  import.meta.env.PROD,
);
