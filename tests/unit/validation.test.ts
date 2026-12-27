import { describe, expect, it } from "vitest";
import { newTripSchema, rateQuerySchema, tripRateSchema } from "@/lib/validation";

const trip = { name: "Thailand", homeCurrency: "INR", defaultCurrency: "THB" };

describe("input checks", () => {
  it("accepts a normal trip", () => {
    expect(newTripSchema.safeParse({ ...trip, members: ["Asha", "Ben"] }).success).toBe(true);
  });
  it("rejects duplicate names, one-person trips and unknown currencies", () => {
    expect(newTripSchema.safeParse({ ...trip, members: ["Asha", "asha "] }).success).toBe(false);
    expect(newTripSchema.safeParse({ ...trip, members: ["Asha"] }).success).toBe(false);
    expect(
      newTripSchema.safeParse({ ...trip, homeCurrency: "XXX", members: ["A", "B"] }).success,
    ).toBe(false);
  });
  it("rejects impossible dates", () => {
    expect(rateQuerySchema.safeParse({ currency: "THB", date: "2026-02-30" }).success).toBe(false);
  });
  it("treats an empty trip rate as unset", () => {
    expect(tripRateSchema.parse("")).toBeNull();
    expect(tripRateSchema.safeParse("0").success).toBe(false);
  });
});
