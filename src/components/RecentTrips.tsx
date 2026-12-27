"use client";

import Link from "next/link";
import { parseRecent, RECENT_KEY, useStored } from "./storage";

export function RecentTrips() {
  const trips = parseRecent(useStored(RECENT_KEY));
  if (trips.length === 0) return null;
  return (
    <section>
      <h2>Your trips on this device</h2>
      <ul className="rows">
        {trips.map((trip) => (
          <li key={trip.id}>
            <Link className="row" href={`/t/${trip.token}`} prefetch={false}>
              <strong>{trip.name}</strong>
              <span aria-hidden>›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
