import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { CSS } from "./appCss";

// Inject the app's styles directly into the page head.
const style = document.createElement("style");
style.textContent = CSS;
document.head.appendChild(style);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
