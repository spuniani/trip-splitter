"use client";

import { restoreExpense } from "@/app/actions";
import type { TripProps } from "./TripApp";

export function ActivityTab({ trip, context, act, pending, offline }: TripProps) {
  return (
    <section>
      <h2>What’s changed</h2>
      <ul className="rows">
        {trip.activity.map((a) => (
          <li key={a.id} className="row">
            <span>
              {a.actor && <strong className="inline">{a.actor} </strong>}
              {a.message}
              <small>
                <time dateTime={a.at}>
                  {new Date(a.at).toLocaleString("en-GB", {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </small>
            </span>
            {a.restoreId && (
              <button
                disabled={pending || offline}
                onClick={() => act(() => restoreExpense(context, a.restoreId!))}
              >
                Restore
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
