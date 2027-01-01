import { asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as exportCsv } from "@/app/t/[token]/export/route";
import { getDb } from "@/db";
import { activity } from "@/db/schema";
import { formatMoney } from "@/lib/money";
import * as service from "@/server/trips";
import { newTrip, requireLocalDatabase } from "./helpers";

beforeAll(requireLocalDatabase);

const equal = (memberIds: string[]) => ({ type: "equal" as const, memberIds });

describe("activity log", () => {
  it("has one correct entry for each thing that happened", async () => {
    const { token, asha, ben, save, spend, pay, messages } = await newTrip();
    const id = await spend(ben, "1000", [asha]);
    await save({ amount: "1200", currency: "INR", split: equal([asha]) }, id, "update");
    await service.setExpenseDeleted(token, ben, id, true);
    await service.setExpenseDeleted(token, asha, id, false);
    const payment = await pay(asha, ben, "1200");
    await service.removeSettlement(token, ben, payment);
    expect((await messages()).reverse()).toEqual([
      "The trip was created",
      "Asha added Dinner (₹1,000)",
      "Asha edited Dinner (₹1,000 → ₹1,200)",
      "Ben deleted Dinner (₹1,200)",
      "Asha restored Dinner (₹1,200)",
      "Asha recorded that Asha paid Ben ₹1,200",
      "Ben removed the payment from Asha to Ben (₹1,200)",
    ]);
  });

  it("adds no extra entry when the same thing is done twice", async () => {
    const { token, asha, ben, save, spend, pay, messages } = await newTrip();
    const id = await spend(ben, "1000");
    await save({ amount: "1000", currency: "INR" }, id);
    await service.setExpenseDeleted(token, asha, id, true);
    await service.setExpenseDeleted(token, ben, id, true);
    await service.setExpenseDeleted(token, asha, id, false);
    await service.setExpenseDeleted(token, ben, id, false);
    const payment = await pay(asha, ben, "250");
    await service.removeSettlement(token, asha, payment);
    await service.removeSettlement(token, ben, payment);
    // Created, added, deleted, restored, paid, removed.
    expect(await messages()).toHaveLength(6);
  });

  it("says when an edit changed who paid", async () => {
    const { asha, spend, save, messages } = await newTrip();
    const id = await spend(asha, "1000");
    await save({ amount: "1000", currency: "INR" }, id, "update");
    expect((await messages())[0]).toContain("who paid from Asha to Ben");
  });

  it("says when an edit changed who it was split between", async () => {
    const { asha, ben, ids, spend, save, messages } = await newTrip();
    const id = await spend(ben, "1000", ids);
    const split = equal([asha, ben]);
    await save({ amount: "1000", currency: "INR", split }, id, "update");
    expect((await messages())[0]).toMatch(/split.*Asha, Ben/);
  });

  it("matches the trip's expenses and payments when replayed", async () => {
    const { token, ids, load, save, pay } = await newTrip();
    let seed = 11;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    const person = () => ids[next(ids.length)]!;
    const expenseIds: Awaited<ReturnType<typeof save>>[] = [];
    const paymentIds: string[] = [];
    for (let i = 0; i < 120; i++) {
      const amount = String(1 + next(5000));
      const id = expenseIds[next(Math.max(expenseIds.length, 1))];
      const active = id && (await load()).expenses.some((e) => e.id === id);
      const action = next(6);
      if (action === 0 || !id) expenseIds.push(await save({ amount, currency: "INR" }));
      else if (action === 1 && active) await save({ amount, currency: "INR" }, id, "update");
      else if (action === 2) await service.setExpenseDeleted(token, person(), id, true);
      else if (action === 3) await service.setExpenseDeleted(token, person(), id, false);
      else if (action === 4) paymentIds.push(await pay(ids[0]!, ids[1 + next(3)]!, amount));
      else if (paymentIds.length) {
        await service.removeSettlement(token, person(), paymentIds[next(paymentIds.length)]!);
      }
    }

    const trip = await load();
    const log = await getDb()
      .select()
      .from(activity)
      .where(eq(activity.tripId, trip.id))
      .orderBy(asc(activity.createdAt));
    const expenses = new Map<string, string>();
    const deleted = new Set<string>();
    const payments: string[] = [];
    for (const { message, expenseId } of log) {
      const money = /\((?:.* → )?(.+)\)$/.exec(message)?.[1];
      const paid = /^recorded that (\w+) paid (\w+) (.+)$/.exec(message);
      const removed = /^removed the payment from (\w+) to (\w+) /.exec(message);
      if (expenseId) expenses.set(expenseId, money!);
      if (expenseId && message.startsWith("deleted")) deleted.add(expenseId);
      if (expenseId && message.startsWith("restored")) deleted.delete(expenseId);
      if (paid) payments.push(paid.slice(1).join(" "));
      if (removed) {
        const index = payments.indexOf(`${removed[1]} ${removed[2]} ${money}`);
        expect(index).toBeGreaterThanOrEqual(0);
        payments.splice(index, 1);
      }
    }
    deleted.forEach((id) => expenses.delete(id));

    const name = (id: string) => trip.members.find((m) => m.id === id)!.name;
    expect(trip.expenses.length).toBeGreaterThan(3);
    expect(trip.settlements.length).toBeGreaterThan(3);
    expect(Object.fromEntries(expenses)).toEqual(
      Object.fromEntries(trip.expenses.map((e) => [e.id, formatMoney(e.amount, e.currency)])),
    );
    expect(payments.sort()).toEqual(
      trip.settlements
        .map((s) => `${name(s.from)} ${name(s.to)} ${formatMoney(s.amount, "INR")}`)
        .sort(),
    );
  });
});

describe("data safety", () => {
  it("can't touch another trip's payments or people", async () => {
    const mine = await newTrip();
    const theirs = await newTrip();
    const payment = await theirs.pay(theirs.asha, theirs.ben, "100");
    await expect(mine.pay(theirs.asha, theirs.ben, "50")).rejects.toThrow("on this trip");
    await expect(mine.pay(mine.asha, theirs.ben, "50")).rejects.toThrow("on this trip");
    await service.removeSettlement(mine.token, null, payment);
    const rename = service.saveMember(mine.token, null, theirs.asha, "Mallory");
    await expect(rename).rejects.toThrow("on this trip");

    const after = await theirs.load();
    expect(after.settlements).toHaveLength(1);
    expect(after.members[0]!.name).toBe("Asha");
    expect((await mine.load()).settlements).toHaveLength(0);
  });

  it("exports exactly what the app shows", async () => {
    const { token, asha, ben, spend, pay } = await newTrip();
    await spend(ben, "1000", [asha, ben], "Kept");
    const gone = await spend(ben, "77", [asha], "Deleted");
    await service.setExpenseDeleted(token, asha, gone, true);
    await pay(asha, ben, "200");
    await service.removeSettlement(token, asha, await pay(asha, ben, "99"));

    const request = new Request("http://localhost");
    const response = await exportCsv(request, { params: Promise.resolve({ token }) });
    const [, ...rows] = (await response.text()).trim().split("\r\n");
    expect(rows).toEqual([
      "Expense,2026-01-10,Kept,Ben,1000,INR,1,1000,500,500,0,0",
      "Payment,,Payment to Ben,Asha,200,INR,1,200",
    ]);
  });
});
