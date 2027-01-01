import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { marketRates } from "@/db/schema";
import * as service from "@/server/trips";
import { newTrip, rateServiceDown, rateServiceReturns, requireLocalDatabase } from "./helpers";

beforeAll(async () => {
  requireLocalDatabase();
  await getDb().delete(marketRates);
});
afterEach(() => vi.unstubAllGlobals());

describe("expenses", () => {
  it("keeps the locked rate when an expense is edited after the trip rate changes", async () => {
    const { token, ids, save, load } = await newTrip();
    await service.setTripRate(token, ids[0]!, "2.75");
    const id = await save({ rate: { source: "trip" } });
    await service.setTripRate(token, ids[0]!, "3");
    await save({ rate: { source: "trip" }, amount: "1000" }, id, "update");
    expect((await load()).expenses[0]).toMatchObject({ rate: "2.75", homeAmount: 275000 });
  });

  it("falls back to the last known rate, and says so", async () => {
    const { save, load } = await newTrip();
    rateServiceReturns(2.7);
    await save({});
    rateServiceDown();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await save({ spentOn: "2026-01-11" });
    const { expenses } = await load();
    expect(expenses.map((e) => [e.rateSource, e.homeAmount])).toEqual([
      ["last_known", 810000],
      ["market", 810000],
    ]);
  });

  it("uses the exact amount from a card statement", async () => {
    const { save, load } = await newTrip();
    await save({ rate: { source: "statement", homeAmount: "8,283.17" } });
    expect((await load()).expenses[0]!.homeAmount).toBe(828317);
  });

  it("adds an expense once even if the request is retried", async () => {
    const { save, load } = await newTrip();
    const id = await save({ currency: "INR" });
    await save({ currency: "INR" }, id);
    expect((await load()).expenses).toHaveLength(1);
  });

  it("rejects custom amounts that don't add up", async () => {
    const { ids, save } = await newTrip();
    const shares = [{ memberId: ids[0]!, amount: "10" }];
    await expect(save({ currency: "INR", split: { type: "custom", shares } })).rejects.toThrow(
      "add up",
    );
  });

  it("can restore a deleted expense", async () => {
    const { token, ids, save, load } = await newTrip();
    const id = await save({ currency: "INR" });
    await service.setExpenseDeleted(token, ids[0]!, id, true);
    let trip = await load();
    expect(trip.expenses).toHaveLength(0);
    expect(trip.activity[0]!.restoreId).toBe(id);
    await service.setExpenseDeleted(token, ids[0]!, id, false);
    trip = await load();
    expect(trip.expenses[0]!.shares).toHaveLength(4);
  });
});

describe("trip links", () => {
  it("can't read or change another trip's expenses or use its people", async () => {
    const mine = await newTrip();
    const theirs = await newTrip();
    const id = await theirs.save({ currency: "INR" });
    const theirPeople = { type: "equal" as const, memberIds: theirs.ids };

    await expect(mine.save({ currency: "INR" }, id, "update")).rejects.toThrow("deleted");
    await expect(service.setExpenseDeleted(mine.token, null, id, true)).rejects.toThrow("exist");
    await expect(mine.save({ currency: "INR", split: theirPeople })).rejects.toThrow(
      "on this trip",
    );
    await mine.save({ currency: "INR", description: "Overwrite" }, id);

    expect((await mine.load()).expenses).toHaveLength(0);
    expect((await theirs.load()).expenses[0]!.description).toBe("Dinner");
  });

  it("lets only the creator replace the link, and the old one stops working", async () => {
    const { token, creatorKey } = await newTrip();
    await expect(service.replaceLink(token, null, "wrong")).rejects.toThrow("Only the browser");
    const next = await service.replaceLink(token, null, creatorKey);
    expect(await service.loadTrip(token)).toBeNull();
    expect((await service.loadTrip(next))!.name).toBe("Thailand");
  });

  it("never sends the creator key to the page", async () => {
    const { load } = await newTrip();
    expect(JSON.stringify(await load())).not.toContain("creatorKey");
  });
});
