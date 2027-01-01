/// <reference types="vite/client" />

/**
 * Typed shape of the VITE_* variables in apps/web/.env.example.
 * Every value here is public and ends up in the browser bundle.
 */
interface ImportMetaEnv {
  /** Base URL of apps/api. Empty means same-origin requests through the dev proxy. */
  readonly VITE_API_BASE_URL: string;
  /** Telegram bot username without the leading @. Optional. */
  readonly VITE_BOT_USERNAME: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
