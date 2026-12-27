"use client";

import { useEffect } from "react";
import { copyKey, parseCopy, useTokenFromUrl } from "./offline";
import { useStored } from "./storage";
import { TripApp } from "./TripApp";

/** Shown at a trip's own address when the server can't be reached. */
export function OfflineTrip() {
  const token = useTokenFromUrl();
  const copy = parseCopy(useStored(copyKey(token ?? "")));

  // Signal often flickers, so check it has really come back before reloading.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reloadSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (navigator.onLine) location.reload();
      }, 1000);
    };
    window.addEventListener("online", reloadSoon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", reloadSoon);
    };
  }, []);

  if (token === null) return null;
  if (copy) return <TripApp trip={copy.trip} canReplaceLink={false} savedAt={copy.savedAt} />;
  return (
    <main className="wrap message">
      <h1>You’re offline</h1>
      <p>This trip isn’t saved on this phone yet. Open it once with a connection.</p>
      <button className="primary" onClick={() => location.reload()}>
        Try again
      </button>
    </main>
  );
}
