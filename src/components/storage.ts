"use client";

import { useSyncExternalStore } from "react";

/** localStorage that updates the page, and copes with browsers that block it. */
const listeners = new Set<() => void>();
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function store(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode or full storage: the in-memory copy lasts until the page closes.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** `undefined` while the page is still loading, `null` when nothing is stored. */
export function useStored(key: string): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => read(key),
    () => undefined,
  );
}

export type RecentTrip = { id: string; token: string; name: string };
export const RECENT_KEY = "recent-trips";

export function parseRecent(raw: string | null | undefined): RecentTrip[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.filter(
      (t): t is RecentTrip =>
        typeof t?.id === "string" && typeof t?.token === "string" && typeof t?.name === "string",
    );
  } catch {
    return [];
  }
}

export function rememberTrip(trip: RecentTrip) {
  const others = parseRecent(read(RECENT_KEY)).filter((t) => t.id !== trip.id);
  store(RECENT_KEY, JSON.stringify([trip, ...others].slice(0, 20)));
}

export function forgetRecent(token: string) {
  const trips = parseRecent(read(RECENT_KEY));
  const kept = trips.filter((t) => t.token !== token);
  if (kept.length < trips.length) store(RECENT_KEY, JSON.stringify(kept));
}
