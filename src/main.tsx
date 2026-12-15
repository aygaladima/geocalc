import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// PWA: the manifest is linked from index.html (a relative path, so it also works
// under /geocalc/). Only the service worker is registered here, and only when
// served over http(s): the single-file offline copy needs no worker.
if (location.protocol.startsWith("http")) {
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register(new URL("sw.js", location.href).href).catch(() => undefined);
    });
  }
}
