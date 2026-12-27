"use client";

import { useEffect } from "react";

/** Off in development, where a saved copy would hide code changes. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => registration.active?.postMessage("save-shells"))
      .catch(() => {
        // Offline viewing won't work, but everything else will.
      });
  }, []);
  return null;
}
