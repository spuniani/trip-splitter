import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import { balances, suggestTransfers } from "@/lib/money";
import { expenseSchema, type ExpenseInput } from "@/lib/validation";
import * as service from "@/server/trips";

/** Call from beforeAll. These tests write data, so they only run against a local database. */
export function requireLocalDatabase() {
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unset").hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) {
    throw new Error("Point DATABASE_URL at a local test database");
  }
}

export const rateServiceReturns = (rate: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ rates: { INR: rate } })),
  );

export const rateServiceDown = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Promise.reject(new Error("offline"))),
  );

/** A Thailand trip for Asha, Ben, Chen and Dev, with shortcuts for using it. */
export async function newTrip() {
  const { token, creatorKey } = await service.createTrip({
    name: "Thailand",
    homeCurrency: "INR",
    defaultCurrency: "THB",
    members: ["Asha", "Ben", "Chen", "Dev"],
  });
  const load = async () => (await service.loadTrip(token))!;
  const ids = (await load()).members.map((m) => m.id);
  const [asha, ben, chen, dev] = ids as [string, string, string, string];

  const save = async (changes: Partial<ExpenseInput>, id = randomUUID(), mode?: "update") => {
    const input = expenseSchema.parse({
      description: "Dinner",
      amount: "3000",
      currency: "THB",
      paidBy: ben,
      spentOn: "2026-01-10",
      rate: { source: "market" },
      split: { type: "equal", memberIds: ids },
      ...changes,
    });
    await service.saveExpense(token, asha, id, input, mode ?? "create");
    return id;
  };

  /** Adds a rupee expense split equally between the people listed. */
  const spend = (paidBy: string, amount: string, memberIds = ids, description = "Dinner") =>
    save({ description, amount, currency: "INR", paidBy, split: { type: "equal", memberIds } });

  const pay = async (from: string, to: string, amount: string, id = randomUUID()) => {
    await service.addSettlement(token, asha, id, { from, to, amount });
    return id;
  };

  /** What the Settle up tab shows, in paise, calculated from what is stored. */
  const settleUp = async () => {
    const trip = await load();
    const people = trip.members.map((m) => m.id);
    const balance = balances(people, trip.expenses, trip.settlements);
    return { balance, transfers: suggestTransfers(balance) };
  };

  const messages = async () => (await load()).activity.map((a) => `${a.actor} ${a.message}`.trim());

  return {
    token,
    creatorKey,
    ids,
    asha,
    ben,
    chen,
    dev,
    load,
    save,
    spend,
    pay,
    settleUp,
    messages,
  };
}
