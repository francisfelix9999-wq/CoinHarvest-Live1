import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Vite configuration for apps/web, the Telegram Mini App frontend.
 *
 * Only VITE_* variables are exposed to the browser bundle. Never put bot tokens,
 * session secrets, or any other server secret in a VITE_* variable, because Vite
 * inlines them into public JavaScript.
 *
 * In development, /v1 and /health are proxied to the local API so the browser
 * makes same-origin requests and CORS is not needed during local work.
 */

const API_TARGET = process.env.VITE_DEV_API_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "localhost",
    port: 5173,
    strictPort: true,
    proxy: {
      "/v1": {
        target: API_TARGET,
        changeOrigin: false,
      },
      "/health": {
        target: API_TARGET,
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: "localhost",
    port: 4173,
    strictPort: true,
  },
  build: {
    target: "es2022",
    sourcemap: true,
    outDir: "dist",
    emptyOutDir: true,
  },
});
