"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { Context, Result } from "@/app/actions";
import { balances, formatMoney } from "@/lib/money";
import type { TripView } from "@/server/trips";
import { ActivityTab } from "./ActivityTab";
import { ExpenseDialog } from "./ExpenseDialog";
import { ExpensesTab } from "./ExpensesTab";
import { ErrorText } from "./fields";
import { SettleTab } from "./SettleTab";
import { rememberTrip, store, useStored } from "./storage";
import { ShareButton, TripTab } from "./TripTab";

const TABS = ["Expenses", "Settle up", "Activity", "Trip"] as const;
type Tab = (typeof TABS)[number];
type Expense = TripView["expenses"][number];

export type TripProps = {
  trip: TripView;
  context: Context;
  nameOf: (id: string) => string;
  /** Runs a server action, shows any error, and reports whether it worked. */
  act: (action: () => Promise<Result>) => Promise<boolean>;
  pending: boolean;
};

export function TripApp({ trip, canReplaceLink }: { trip: TripView; canReplaceLink: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Expenses");
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const storedMe = useStored(`me:${trip.id}`);
  const justCreated = useStored("just-created") === trip.token;
  const me = trip.members.find((m) => m.id === storedMe) ?? null;
  const context: Context = { token: trip.token, actorId: me?.id ?? null };

  useEffect(() => {
    rememberTrip({ id: trip.id, token: trip.token, name: trip.name });
  }, [trip.id, trip.token, trip.name]);

  // Pick up what friends added when someone comes back to the page.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);

  const balance = useMemo(
    () =>
      balances(
        trip.members.map((m) => m.id),
        trip.expenses,
        trip.settlements,
      ),
    [trip],
  );
  const total = trip.expenses.reduce((sum, e) => sum + e.homeAmount, 0);
  const mine = me ? (balance.get(me.id) ?? 0) : 0;

  const act: TripProps["act"] = (action) =>
    new Promise((resolve) => {
      setError(null);
      startTransition(async () => {
        try {
          const result = await action();
          if (!result.ok) setError(result.error);
          resolve(result.ok);
        } catch {
          setError("Couldn’t reach the server. Check your connection and try again.");
          resolve(false);
        }
      });
    });

  const props: TripProps = {
    trip,
    context,
    nameOf: (id) => trip.members.find((m) => m.id === id)?.name ?? "Someone",
    act,
    pending,
  };

  if (storedMe !== undefined && !me) {
    return (
      <main className="wrap message">
        <h1>{trip.name}</h1>
        <p>Which one are you? This phone will remember.</p>
        <div className="stack">
          {trip.members.map((m) => (
            <button key={m.id} onClick={() => store(`me:${trip.id}`, m.id)}>
              {m.name}
            </button>
          ))}
        </div>
        <p className="hint">Not listed? Pick anyone, add yourself in the Trip tab, then switch.</p>
      </main>
    );
  }

  return (
    <>
      <header className="band">
        <div className="wrap">
          <h1>{trip.name}</h1>
          {me && <p>Hi {me.name}</p>}
          <dl>
            <div>
              <dt>Trip total</dt>
              <dd>{formatMoney(total, trip.homeCurrency)}</dd>
            </div>
            <div hidden={!me}>
              <dt>{mine > 0 ? "You’re owed" : mine < 0 ? "You owe" : "Your balance"}</dt>
              <dd data-testid="my-balance">
                {mine === 0 ? "All square" : formatMoney(Math.abs(mine), trip.homeCurrency)}
              </dd>
            </div>
          </dl>
        </div>
      </header>
      <nav aria-label="Trip sections">
        <div className="wrap">
          {TABS.map((t) => (
            <button key={t} aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
      </nav>
      <main className="wrap">
        {justCreated && (
          <section className="notice">
            <h2>Your trip is ready</h2>
            <p>Send this link to your group. Anyone who has it can see and edit the trip.</p>
            <ShareButton trip={trip} />
            <button className="quiet" onClick={() => store("just-created", "")}>
              Hide this
            </button>
          </section>
        )}
        {!editing && <ErrorText>{error}</ErrorText>}
        {tab === "Expenses" && <ExpensesTab {...props} onEdit={setEditing} />}
        {tab === "Settle up" && <SettleTab {...props} balance={balance} error={error} />}
        {tab === "Activity" && <ActivityTab {...props} />}
        {tab === "Trip" && <TripTab {...props} canReplaceLink={canReplaceLink} />}
      </main>
      {tab === "Expenses" && (
        <div className="add">
          <button
            className="primary"
            onClick={() => {
              setError(null);
              setEditing("new");
            }}
          >
            Add expense
          </button>
        </div>
      )}
      {editing && (
        <ExpenseDialog
          {...props}
          key={editing === "new" ? "new" : editing.id}
          expense={editing === "new" ? null : editing}
          error={error}
          onClose={() => {
            setError(null);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
