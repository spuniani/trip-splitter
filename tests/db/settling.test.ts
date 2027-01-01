import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { marketRates } from "@/db/schema";
import * as service from "@/server/trips";
import { newTrip, rateServiceReturns, requireLocalDatabase } from "./helpers";

beforeAll(async () => {
  requireLocalDatabase();
  await getDb().delete(marketRates);
});
afterEach(() => vi.unstubAllGlobals());

const sum = (values: Iterable<number>) => [...values].reduce((a, b) => a + b, 0);

/** Worked out by hand: Asha owes Ben 6,885, Chen 6,700 and Dev 287.50 before combining debts. */
async function busyTrip() {
  const trip = await newTrip();
  const { asha, ben, chen, dev, spend } = trip;
  await spend(ben, "6700", [asha], "Travel");
  await spend(chen, "6700", [asha], "Travel");
  await spend(dev, "1150", undefined, "Cab");
  await spend(ben, "185", [asha], "Coffee");
  await spend(dev, "855", [chen, dev], "Lunch");
  return trip;
}

describe("who owes whom", () => {
  it("combines debts that pass through several people", async () => {
    const { asha, ben, chen, dev, settleUp } = await busyTrip();
    const { balance, transfers } = await settleUp();
    expect(balance.get(asha)).toBe(-1387250);
    expect(transfers).toEqual([
      { from: asha, to: ben, amount: 659750 },
      { from: asha, to: chen, amount: 598500 },
      { from: asha, to: dev, amount: 129000 },
    ]);
  });

  it("charges the full amount when the payer wasn't part of it", async () => {
    const { asha, ben, spend, settleUp } = await newTrip();
    await spend(ben, "6700", [asha]);
    expect((await settleUp()).transfers).toEqual([{ from: asha, to: ben, amount: 670000 }]);
  });

  it("changes nobody's balance when someone pays only for themselves", async () => {
    const { asha, spend, settleUp } = await newTrip();
    await spend(asha, "500", [asha]);
    const { balance, transfers } = await settleUp();
    expect([...balance.values()]).toEqual([0, 0, 0, 0]);
    expect(transfers).toEqual([]);
  });

  it("balances to the paisa with baht, rupees, a trip rate and a card statement", async () => {
    const { token, asha, chen, dev, load, save, spend, settleUp } = await newTrip();
    rateServiceReturns(2.7394);
    await save({ amount: "333.33" });
    await service.setTripRate(token, asha, "2.7651");
    await save({ amount: "777.77", paidBy: chen, rate: { source: "trip" } });
    await save({
      amount: "100.01",
      paidBy: dev,
      rate: { source: "statement", homeAmount: "281.47" },
    });
    await spend(asha, "1000.01");

    const trip = await load();
    // 333.33 × 2.7394, 777.77 × 2.7651, the statement amount, and the rupees as entered.
    expect(trip.expenses.map((e) => e.homeAmount).sort((a, b) => a - b)).toEqual([
      28147, 91312, 100001, 215061,
    ]);
    for (const e of trip.expenses) {
      expect(sum(e.shares.map((s) => s.homeAmount))).toBe(e.homeAmount);
      expect(sum(e.shares.map((s) => s.amount))).toBe(e.amount);
    }
    expect(sum((await settleUp()).balance.values())).toBe(0);
  });

  it("charges someone who joins mid-trip only for what comes after", async () => {
    const { token, asha, load, spend, settleUp } = await newTrip();
    await spend(asha, "4000");
    await service.saveMember(token, asha, null, "Esha");
    const esha = (await load()).members.find((m) => m.name === "Esha")!.id;
    expect((await settleUp()).balance.get(esha)).toBe(0);
    await spend(asha, "100", [asha, esha]);
    expect((await settleUp()).balance.get(esha)).toBe(-5000);
  });
});

describe("payments", () => {
  it("leaves the rest owing after a part payment, and allows a second one", async () => {
    const { asha, ben, pay, settleUp } = await busyTrip();
    const owedToBen = async () =>
      (await settleUp()).transfers.find((t) => t.from === asha && t.to === ben)?.amount;
    await pay(asha, ben, "3000");
    expect(await owedToBen()).toBe(359750);
    await pay(asha, ben, "3000");
    expect(await owedToBen()).toBe(59750);
  });

  it("turns an overpayment into a debt the other way", async () => {
    const { asha, ben, spend, pay, settleUp } = await newTrip();
    await spend(ben, "1000", [asha]);
    await pay(asha, ben, "1200");
    expect((await settleUp()).transfers).toEqual([{ from: ben, to: asha, amount: 20000 }]);
  });

  it("brings the debt back when a payment is removed", async () => {
    const { token, asha, ben, spend, pay, settleUp } = await newTrip();
    await spend(ben, "1000", [asha]);
    const before = (await settleUp()).transfers;
    const payment = await pay(asha, ben, "1000");
    expect((await settleUp()).transfers).toEqual([]);
    await service.removeSettlement(token, asha, payment);
    expect((await settleUp()).transfers).toEqual(before);
  });

  it("makes everyone square once every suggested payment is made", async () => {
    const { pay, settleUp } = await busyTrip();
    for (const t of (await settleUp()).transfers) await pay(t.from, t.to, String(t.amount / 100));
    const { balance, transfers } = await settleUp();
    expect([...balance.values()]).toEqual([0, 0, 0, 0]);
    expect(transfers).toEqual([]);
  });

  it("records a payment once when a bad connection sends it again", async () => {
    const { asha, ben, load, spend, pay, messages } = await newTrip();
    await spend(ben, "1000", [asha]);
    const id = randomUUID();
    await Promise.all([pay(asha, ben, "1000", id), pay(asha, ben, "1000", id)]);
    await pay(asha, ben, "1000", id);
    expect((await load()).settlements).toHaveLength(1);
    expect((await messages()).filter((m) => m.includes("recorded that"))).toHaveLength(1);
  });

  it("rejects paying yourself, nothing, or a negative amount", async () => {
    const { asha, ben, pay } = await newTrip();
    await expect(pay(asha, asha, "10")).rejects.toThrow("two different people");
    await expect(pay(asha, ben, "0")).rejects.toThrow("valid amount");
    await expect(pay(asha, ben, "-10")).rejects.toThrow("valid amount");
  });
});

describe("changes after settling up", () => {
  /** Ben paid 1,000 for Asha, and Asha has paid it back. */
  async function settled() {
    const trip = await newTrip();
    const id = await trip.spend(trip.ben, "1000", [trip.asha]);
    await trip.pay(trip.asha, trip.ben, "1000");
    return { ...trip, id };
  }

  it("owes only the difference when the amount is corrected", async () => {
    const { asha, ben, id, save, settleUp } = await settled();
    const split = { type: "equal" as const, memberIds: [asha] };
    await save({ amount: "1250", currency: "INR", split }, id, "update");
    expect((await settleUp()).transfers).toEqual([{ from: asha, to: ben, amount: 25000 }]);
  });

  it("owes the money back when the expense is deleted, until it is restored", async () => {
    const { token, asha, ben, id, settleUp } = await settled();
    await service.setExpenseDeleted(token, asha, id, true);
    expect((await settleUp()).transfers).toEqual([{ from: ben, to: asha, amount: 100000 }]);
    await service.setExpenseDeleted(token, asha, id, false);
    expect((await settleUp()).transfers).toEqual([]);
  });

  it("moves the debt when the payer or the split is corrected", async () => {
    const { asha, ben, chen, dev, save, spend, settleUp } = await newTrip();
    const id = await spend(ben, "1000", [asha]);
    const only = (memberIds: string[]) => ({ type: "equal" as const, memberIds });
    await save(
      { amount: "1000", currency: "INR", paidBy: chen, split: only([asha]) },
      id,
      "update",
    );
    expect((await settleUp()).transfers).toEqual([{ from: asha, to: chen, amount: 100000 }]);
    await save({ amount: "1000", currency: "INR", paidBy: chen, split: only([dev]) }, id, "update");
    expect((await settleUp()).transfers).toEqual([{ from: dev, to: chen, amount: 100000 }]);
  });
});
