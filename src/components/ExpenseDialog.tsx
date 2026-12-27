"use client";

import { useEffect, useState } from "react";
import { addExpense, deleteExpense, updateExpense } from "@/app/actions";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { convert, formatMoney, impliedRate, parseAmount, toDecimal } from "@/lib/money";
import type { ExpenseInput } from "@/lib/validation";
import type { TripView } from "@/server/trips";
import { CurrencySelect, Dialog, ErrorText, MemberSelect } from "./fields";
import type { TripProps } from "./TripApp";

type RateChoice = ExpenseInput["rate"]["source"];
type Market = { key: string; rate: string | null; stale: boolean };

/** Rounded for reading only; the full rate is what gets saved. */
const shortRate = (rate: string) => String(Number(Number(rate).toPrecision(5)));

/** Today on this phone's calendar, not in UTC. */
function today() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function ExpenseDialog(
  props: TripProps & {
    expense: TripView["expenses"][number] | null;
    error: string | null;
    onClose: () => void;
  },
) {
  const { trip, context, expense, act, pending, offline, onClose } = props;
  const home = trip.homeCurrency;
  // Created once per form, so pressing Save again after a dropped connection can't add it twice.
  const [id] = useState(() => expense?.id ?? crypto.randomUUID());
  const [amount, setAmount] = useState(expense ? toDecimal(expense.amount, expense.currency) : "");
  const [currency, setCurrency] = useState<Currency>(expense?.currency ?? trip.defaultCurrency);
  const [description, setDescription] = useState(expense?.description ?? "");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? context.actorId ?? "");
  const [spentOn, setSpentOn] = useState(expense?.spentOn ?? today());
  const [splitType, setSplitType] = useState(expense?.splitType ?? "equal");
  const [included, setIncluded] = useState(
    () => new Set(expense?.shares.map((s) => s.memberId) ?? trip.members.map((m) => m.id)),
  );
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      expense?.splitType === "custom"
        ? expense.shares.map((s) => [s.memberId, toDecimal(s.amount, expense.currency)])
        : [],
    ),
  );
  const [statement, setStatement] = useState(
    expense?.rateSource === "statement" ? toDecimal(expense.homeAmount, home) : "",
  );
  const [chosenRate, setChosenRate] = useState<RateChoice>(() => {
    if (expense?.rateSource === "statement") return "statement";
    if (expense?.rateSource === "trip") return "trip";
    if (expense && expense.rateSource !== "same") return "market";
    return trip.tripRate ? "trip" : "market";
  });

  const isForeign = currency !== home;
  const keptTripRate =
    expense?.rateSource === "trip" && expense.currency === currency ? expense.rate : null;
  const tripRate = keptTripRate ?? (currency === trip.defaultCurrency ? trip.tripRate : null);
  const rateChoice: RateChoice = chosenRate === "trip" && !tripRate ? "market" : chosenRate;
  // Matches the server: an edit keeps its locked market rate unless the date or currency changes.
  const keptMarketRate =
    expense &&
    ["market", "last_known"].includes(expense.rateSource) &&
    expense.currency === currency &&
    expense.spentOn === spentOn
      ? expense.rate
      : null;

  const [market, setMarket] = useState<Market | null>(null);
  const marketKey = `${currency} ${spentOn}`;
  const needsMarket = isForeign && rateChoice === "market" && !keptMarketRate && spentOn !== "";
  useEffect(() => {
    if (!needsMarket) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ currency, date: spentOn });
    fetch(`/t/${trip.token}/rate?${query}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { rate: string; source: string } | null) =>
        setMarket({
          key: marketKey,
          rate: data?.rate ?? null,
          stale: data?.source === "last_known",
        }),
      )
      .catch(() => {
        if (!controller.signal.aborted) setMarket({ key: marketKey, rate: null, stale: false });
      });
    return () => controller.abort();
  }, [needsMarket, currency, spentOn, marketKey, trip.token]);
  const currentMarket = market?.key === marketKey ? market : null;

  const minor = parseAmount(amount, currency);
  const statementMinor = parseAmount(statement, home);
  const rate = rateChoice === "trip" ? tripRate : (keptMarketRate ?? currentMarket?.rate ?? null);
  let homeAmount: number | null = null;
  if (minor) {
    if (!isForeign) homeAmount = minor;
    else if (rateChoice === "statement") homeAmount = statementMinor;
    else if (rate) homeAmount = convert(minor, currency, home, rate);
  }

  function rateNote(): string {
    const one = CURRENCIES[currency].symbol.trim() + "1";
    if (rateChoice === "statement") {
      if (!minor || !statementMinor) return "Enter what your bank charged, fees included.";
      return `That’s ${one} = ${shortRate(impliedRate(minor, currency, statementMinor, home))} ${home}.`;
    }
    if (!rate && !currentMarket) return "Getting the rate…";
    if (!rate) return "No rate available right now. Use “Card statement” instead.";
    const stale = rateChoice === "market" && !keptMarketRate && currentMarket?.stale;
    const kept = rateChoice === "trip" ? keptTripRate : keptMarketRate;
    const note = kept ? " Locked in for this expense." : stale ? " Last known rate." : "";
    return `${one} = ${shortRate(rate)} ${home}.${note}`;
  }

  const customTotal = trip.members.reduce(
    (sum, m) => sum + (parseAmount(custom[m.id] ?? "", currency) ?? 0),
    0,
  );
  const customLeft = (minor ?? 0) - customTotal;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const input: ExpenseInput = {
      description,
      amount,
      currency,
      paidBy,
      spentOn,
      rate:
        rateChoice === "statement"
          ? { source: "statement", homeAmount: statement }
          : { source: rateChoice },
      split:
        splitType === "equal"
          ? {
              type: "equal",
              memberIds: trip.members.filter((m) => included.has(m.id)).map((m) => m.id),
            }
          : {
              type: "custom",
              shares: trip.members.map((m) => ({ memberId: m.id, amount: custom[m.id] ?? "" })),
            },
    };
    const save = expense ? updateExpense : addExpense;
    if (await act(() => save(context, id, input))) onClose();
  }

  return (
    <Dialog title={expense ? "Edit expense" : "Add expense"} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <fieldset className="stack" disabled={offline}>
          <div className="money">
            <div>
              <label htmlFor="amount">Amount</label>
              <input
                id="amount"
                className="big"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                required
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="currency">Currency</label>
              <CurrencySelect id="currency" short value={currency} onChange={setCurrency} />
            </div>
          </div>
          <div>
            <label htmlFor="description">What for</label>
            <input
              id="description"
              required
              maxLength={120}
              autoComplete="off"
              placeholder="Dinner"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="pair">
            <div>
              <label htmlFor="paid-by">Paid by</label>
              <MemberSelect
                id="paid-by"
                value={paidBy}
                members={trip.members}
                onChange={setPaidBy}
              />
            </div>
            <div>
              <label htmlFor="date">Date</label>
              <input
                id="date"
                type="date"
                required
                value={spentOn}
                onChange={(e) => setSpentOn(e.target.value)}
              />
            </div>
          </div>

          {isForeign && (
            <fieldset>
              <legend>Exchange rate</legend>
              <div className="choices">
                {tripRate && (
                  <Choice
                    name="rate"
                    label="Trip rate"
                    checked={rateChoice === "trip"}
                    onChange={() => setChosenRate("trip")}
                  />
                )}
                <Choice
                  name="rate"
                  label="Market"
                  checked={rateChoice === "market"}
                  onChange={() => setChosenRate("market")}
                />
                <Choice
                  name="rate"
                  label="Card statement"
                  checked={rateChoice === "statement"}
                  onChange={() => setChosenRate("statement")}
                />
              </div>
              {rateChoice === "statement" && (
                <input
                  aria-label={`Amount charged in ${home}`}
                  placeholder={`Amount charged in ${home}`}
                  inputMode="decimal"
                  autoComplete="off"
                  required
                  value={statement}
                  onChange={(e) => setStatement(e.target.value)}
                />
              )}
              <p className="hint">{rateNote()}</p>
            </fieldset>
          )}

          <fieldset>
            <legend>Split between</legend>
            <div className="choices">
              <Choice
                name="split"
                label="Equally"
                checked={splitType === "equal"}
                onChange={() => setSplitType("equal")}
              />
              <Choice
                name="split"
                label="Custom amounts"
                checked={splitType === "custom"}
                onChange={() => setSplitType("custom")}
              />
            </div>
            <div className="people">
              {trip.members.map((m) =>
                splitType === "equal" ? (
                  <label key={m.id} className="person">
                    <input
                      type="checkbox"
                      checked={included.has(m.id)}
                      onChange={(e) => {
                        const next = new Set(included);
                        if (e.target.checked) next.add(m.id);
                        else next.delete(m.id);
                        setIncluded(next);
                      }}
                    />
                    {m.name}
                  </label>
                ) : (
                  <label key={m.id} className="person">
                    <span>{m.name}</span>
                    <input
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      value={custom[m.id] ?? ""}
                      onChange={(e) => setCustom({ ...custom, [m.id]: e.target.value })}
                    />
                  </label>
                ),
              )}
            </div>
            {splitType === "custom" && minor !== null && customLeft !== 0 && (
              <p className="hint">
                {customLeft > 0
                  ? `${formatMoney(customLeft, currency)} still to assign`
                  : `${formatMoney(-customLeft, currency)} too much assigned`}
              </p>
            )}
          </fieldset>

          {homeAmount !== null && (
            <p className="summary" data-testid="preview">
              <strong>{formatMoney(homeAmount, home)}</strong>
              {splitType === "equal" && included.size > 1 && (
                <> total, {formatMoney(Math.round(homeAmount / included.size), home)} each</>
              )}
            </p>
          )}
          <ErrorText>{props.error}</ErrorText>
          <button className="primary" disabled={pending || offline}>
            {pending ? "Saving…" : "Save expense"}
          </button>
          {expense && (
            <button
              type="button"
              className="danger"
              disabled={pending || offline}
              onClick={async () => {
                if (await act(() => deleteExpense(context, expense.id))) onClose();
              }}
            >
              Delete expense
            </button>
          )}
        </fieldset>
        {offline && <p className="hint">You’re offline, so this can’t be changed right now.</p>}
      </form>
    </Dialog>
  );
}

function Choice(props: { name: string; label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="choice">
      <input type="radio" name={props.name} checked={props.checked} onChange={props.onChange} />
      {props.label}
    </label>
  );
}
