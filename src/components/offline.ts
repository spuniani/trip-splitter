"use client";

import { useSyncExternalStore } from "react";
import type { TripView } from "@/server/trips";

/** Raise this when TripView changes shape, so older saved copies are ignored. */
const VERSION = 1;
const PREFIX = "copy:";
export const copyKey = (token: string) => PREFIX + token;

export type SavedTrip = { savedAt: string; trip: TripView };

export function parseCopy(raw: string | null | undefined): SavedTrip | null {
  try {
    const copy = JSON.parse(raw ?? "null");
    return copy?.version === VERSION && copy.trip && copy.savedAt ? copy : null;
  } catch {
    return null;
  }
}

export function saveCopy(trip: TripView) {
  try {
    // Replacing a link leaves a copy under the old one; keep only the newest per trip.
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PREFIX) || key === copyKey(trip.token)) continue;
      if (parseCopy(localStorage.getItem(key))?.trip.id === trip.id) localStorage.removeItem(key);
    }
    const copy = { version: VERSION, savedAt: new Date().toISOString(), trip };
    localStorage.setItem(copyKey(trip.token), JSON.stringify(copy));
  } catch {
    // Storage is full or blocked: the trip just won't open offline.
  }
}

export function deleteCopy(token: string) {
  try {
    localStorage.removeItem(copyKey(token));
  } catch {
    // Storage is blocked, so there is no copy.
  }
}

function subscribe(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

const never = () => () => {};

/** The secret from the address bar, or `null` while loading. */
export function useTokenFromUrl(): string | null {
  return useSyncExternalStore(
    never,
    () => /^\/t\/([^/]+)/.exec(location.pathname)?.[1] ?? "",
    () => null,
  );
}
