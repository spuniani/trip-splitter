"use client";

import { useState } from "react";
import { addSettlement, removeSettlement } from "@/app/actions";
import { formatMoney, suggestTransfers, toDecimal, type Transfer } from "@/lib/money";
import { Dialog, ErrorText, MemberSelect } from "./fields";
import type { TripProps } from "./TripApp";

export function SettleTab(
  props: TripProps & { balance: Map<string, number>; error: string | null },
) {
  const { trip, context, nameOf, act, pending, offline, balance } = props;
  const [paying, setPaying] = useState<Transfer | null>(null);
  const home = trip.homeCurrency;
  const isMe = (id: string) => id === context.actorId;
  const payer = (id: string) => (isMe(id) ? "You" : nameOf(id));
  const payee = (id: string) => (isMe(id) ? "you" : nameOf(id));
  const owes = (id: string, amount: number) =>
    amount > 0 ? (isMe(id) ? "Are owed" : "Is owed") : isMe(id) ? "Owe" : "Owes";
  const transfers = suggestTransfers(balance);

  return (
    <>
      <section>
        <h2>{transfers.length > 0 ? "Who pays whom" : "Everyone is square"}</h2>
        {transfers.length === 0 ? (
          <p>Nobody owes anything right now.</p>
        ) : (
          <ul className="rows">
            {transfers.map((t) => (
              <li key={t.from + t.to} className="row" data-testid="transfer">
                <span>
                  <strong>
                    {payer(t.from)} {isMe(t.from) ? "pay" : "pays"} {payee(t.to)}
                  </strong>
                  <small>{formatMoney(t.amount, home)}</small>
                </span>
                <button disabled={offline} onClick={() => setPaying(t)}>
                  Mark as paid
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Balances</h2>
        <ul className="rows">
          {trip.members.map((m) => {
            const amount = balance.get(m.id) ?? 0;
            const tone = amount > 0 ? "positive" : amount < 0 ? "negative" : "";
            return (
              <li key={m.id} className="row">
                <span>{payer(m.id)}</span>
                <span className={`amount ${tone}`}>
                  {amount === 0
                    ? "Square"
                    : `${owes(m.id, amount)} ${formatMoney(Math.abs(amount), home)}`}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      {trip.settlements.length > 0 && (
        <section>
          <h2>Payments made</h2>
          <ul className="rows">
            {trip.settlements.map((s) => (
              <li key={s.id} className="row">
                <span>
                  {payer(s.from)} paid {payee(s.to)}
                  <small>{formatMoney(s.amount, home)}</small>
                </span>
                <button
                  className="quiet"
                  disabled={pending || offline}
                  onClick={() => act(() => removeSettlement(context, s.id))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {paying && <PaymentDialog {...props} transfer={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

function PaymentDialog(
  props: TripProps & { transfer: Transfer; error: string | null; onClose: () => void },
) {
  const { trip, transfer, context, act, pending, offline, onClose } = props;
  const [id] = useState(() => crypto.randomUUID());
  const [from, setFrom] = useState(transfer.from);
  const [to, setTo] = useState(transfer.to);
  const [amount, setAmount] = useState(toDecimal(transfer.amount, trip.homeCurrency));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (await act(() => addSettlement(context, id, { from, to, amount }))) onClose();
  }

  return (
    <Dialog title="Record a payment" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="hint">This only records it. Pay each other however you like, such as UPI.</p>
        <div className="pair">
          <div>
            <label htmlFor="from">From</label>
            <MemberSelect id="from" value={from} members={trip.members} onChange={setFrom} />
          </div>
          <div>
            <label htmlFor="to">To</label>
            <MemberSelect id="to" value={to} members={trip.members} onChange={setTo} />
          </div>
        </div>
        <div>
          <label htmlFor="paid">Amount ({trip.homeCurrency})</label>
          <input
            id="paid"
            className="big"
            inputMode="decimal"
            autoComplete="off"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <ErrorText>{props.error}</ErrorText>
        <button className="primary" disabled={pending || offline}>
          {pending ? "Saving…" : "Record payment"}
        </button>
      </form>
    </Dialog>
  );
}
