import { CURRENCIES, type Currency } from "./currency";

/**
 * Money is always an integer in the currency's smallest unit (paise, satang, yen).
 * Rates are decimal strings: home-currency units per one unit of the spent currency.
 * Nothing here uses floating-point arithmetic on money.
 */

export const MAX_MINOR = 1_000_000_000_000;
const RATE_DECIMALS = 8;

/** Parses "3,000.50" into minor units. Returns null for anything ambiguous or invalid. */
export function parseAmount(text: string, currency: Currency): number | null {
  const value = text.trim();
  const plain = /^\d+(\.\d+)?$/.test(value);
  // Accepts both 100,000 and 1,00,000, but not "1,50", which may mean 1.50.
  const grouped = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(value);
  if (!plain && !grouped) return null;

  const { decimals } = CURRENCIES[currency];
  const [whole = "", fraction = ""] = value.replaceAll(",", "").split(".");
  if (fraction.length > decimals) return null;
  const minor = Number(whole + fraction.padEnd(decimals, "0"));
  return minor <= MAX_MINOR ? minor : null;
}

/** Minor units as a plain decimal string, for inputs and CSV. */
export function toDecimal(minor: number, currency: Currency): string {
  const { decimals } = CURRENCIES[currency];
  const digits = String(Math.abs(minor)).padStart(decimals + 1, "0");
  const sign = minor < 0 ? "-" : "";
  if (decimals === 0) return sign + digits;
  return `${sign}${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}

export function formatMoney(minor: number, currency: Currency): string {
  const { symbol, decimals, locale } = CURRENCIES[currency];
  const isWhole = minor % 10 ** decimals === 0;
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: isWhole ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(minor) / 10 ** decimals);
  return `${minor < 0 ? "−" : ""}${symbol}${number}`;
}

/** A positive decimal with at most 8 places, or null. */
export function parseRate(text: string): string | null {
  const value = text.trim();
  if (!/^\d{1,7}(\.\d{1,8})?$/.test(value) || Number(value) === 0) return null;
  return value;
}

/** Converts with exact integer arithmetic, rounding half up. */
export function convert(minor: number, from: Currency, to: Currency, rate: string): number {
  if (!parseRate(rate)) throw new Error("Invalid exchange rate");
  const [whole = "0", fraction = ""] = rate.split(".");
  const scaledRate = BigInt(whole + fraction.padEnd(RATE_DECIMALS, "0"));
  const numerator = BigInt(minor) * scaledRate * 10n ** BigInt(CURRENCIES[to].decimals);
  const denominator = 10n ** BigInt(RATE_DECIMALS + CURRENCIES[from].decimals);
  return Number((numerator * 2n + denominator) / (denominator * 2n));
}

/** The rate implied by paying `home` for `spent`; for display, since both amounts are stored. */
export function impliedRate(spent: number, from: Currency, home: number, to: Currency): string {
  const rate = home / 10 ** CURRENCIES[to].decimals / (spent / 10 ** CURRENCIES[from].decimals);
  return trimRate(rate);
}

export function trimRate(rate: number): string {
  return rate.toFixed(RATE_DECIMALS).replace(/\.?0+$/, "");
}

/**
 * Splits `total` in proportion to `weights` so the parts always add up to exactly `total`.
 * Leftover units go to the largest remainders, earliest first on ties.
 */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + BigInt(b), 0n);
  if (sum <= 0n || weights.some((w) => w < 0)) throw new Error("Weights must be positive");
  const parts = weights.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight);
    return { index, share: Number(product / sum), remainder: product % sum };
  });
  let leftover = total - parts.reduce((a, p) => a + p.share, 0);
  const byRemainder = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of byRemainder) {
    if (leftover === 0) break;
    part.share += 1;
    leftover -= 1;
  }
  return parts.map((p) => p.share);
}

export type Share = { memberId: string; amount: number; homeAmount: number };

/** Converts first, then splits, so shares add up in both currencies. */
export function splitExpense(
  amount: number,
  homeAmount: number,
  split:
    | { type: "equal"; memberIds: string[] }
    | { type: "custom"; shares: { memberId: string; amount: number }[] },
): Share[] {
  if (split.type === "equal") {
    const weights = split.memberIds.map(() => 1);
    const amounts = allocate(amount, weights);
    const homeAmounts = allocate(homeAmount, weights);
    return split.memberIds.map((memberId, i) => ({
      memberId,
      amount: amounts[i]!,
      homeAmount: homeAmounts[i]!,
    }));
  }
  const shares = split.shares.filter((s) => s.amount > 0);
  if (shares.reduce((a, s) => a + s.amount, 0) !== amount) {
    throw new Error("Shares must add up to the total");
  }
  const homeAmounts = allocate(
    homeAmount,
    shares.map((s) => s.amount),
  );
  return shares.map((s, i) => ({ ...s, homeAmount: homeAmounts[i]! }));
}

type LedgerExpense = { paidBy: string; homeAmount: number; shares: Omit<Share, "amount">[] };
export type Transfer = { from: string; to: string; amount: number };

/** Positive: the group owes them. Negative: they owe the group. Always sums to zero. */
export function balances(
  memberIds: string[],
  expenses: LedgerExpense[],
  settlements: Transfer[],
): Map<string, number> {
  const result = new Map(memberIds.map((id) => [id, 0]));
  const add = (id: string, amount: number) => result.set(id, (result.get(id) ?? 0) + amount);
  for (const expense of expenses) {
    add(expense.paidBy, expense.homeAmount);
    for (const share of expense.shares) add(share.memberId, -share.homeAmount);
  }
  for (const s of settlements) {
    add(s.from, s.amount);
    add(s.to, -s.amount);
  }
  return result;
}

/** A short list of payments that clears every balance (at most one fewer than the people). */
export function suggestTransfers(balance: Map<string, number>): Transfer[] {
  const creditors = [...balance].filter(([, b]) => b > 0).map(([id, left]) => ({ id, left }));
  const debtors = [...balance].filter(([, b]) => b < 0).map(([id, b]) => ({ id, left: -b }));
  creditors.sort((a, b) => b.left - a.left);
  debtors.sort((a, b) => b.left - a.left);

  const transfers: Transfer[] = [];
  let c = 0;
  let d = 0;
  while (c < creditors.length && d < debtors.length) {
    const creditor = creditors[c]!;
    const debtor = debtors[d]!;
    const amount = Math.min(creditor.left, debtor.left);
    transfers.push({ from: debtor.id, to: creditor.id, amount });
    creditor.left -= amount;
    debtor.left -= amount;
    if (creditor.left === 0) c += 1;
    if (debtor.left === 0) d += 1;
  }
  return transfers;
}
