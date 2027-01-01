import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";

/**
 * Entry point for the Telegram Mini App.
 * Mounts React into #root from index.html. The stylesheet is imported here so it is
 * bundled with the app and applied before the first render.
 */

const container = document.getElementById("root");
if (container === null) {
  throw new Error("Missing #root element in index.html");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
