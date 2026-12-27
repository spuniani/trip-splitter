"use client";

import { formatMoney } from "@/lib/money";
import type { TripView } from "@/server/trips";
import type { TripProps } from "./TripApp";

type Expense = TripView["expenses"][number];

/** Formats a plain date without shifting it between time zones. */
function dayLabel(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function ExpensesTab({
  trip,
  context,
  nameOf,
  onEdit,
}: TripProps & { onEdit: (expense: Expense) => void }) {
  if (trip.expenses.length === 0) {
    return (
      <section className="empty">
        <h2>No expenses yet</h2>
        <p>Add the first one, like flights or last night’s dinner.</p>
      </section>
    );
  }
  const isMe = (id: string) => id === context.actorId;
  const days = [...new Set(trip.expenses.map((e) => e.spentOn))];
  return days.map((day) => (
    <section key={day}>
      <h2>{dayLabel(day)}</h2>
      <ul className="rows">
        {trip.expenses
          .filter((e) => e.spentOn === day)
          .map((e) => {
            const everyone = e.shares.length === trip.members.length;
            return (
              <li key={e.id}>
                <button className="row" onClick={() => onEdit(e)}>
                  <span>
                    <strong>{e.description}</strong>
                    <small>
                      {isMe(e.paidBy) ? "You" : nameOf(e.paidBy)} paid, for{" "}
                      {everyone
                        ? "everyone"
                        : e.shares
                            .map((s) => (isMe(s.memberId) ? "you" : nameOf(s.memberId)))
                            .join(", ")}
                    </small>
                  </span>
                  <span className="amount">
                    <strong>{formatMoney(e.homeAmount, trip.homeCurrency)}</strong>
                    {e.currency !== trip.homeCurrency && (
                      <small>{formatMoney(e.amount, e.currency)}</small>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </section>
  ));
}
