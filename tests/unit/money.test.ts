import { describe, expect, it } from "vitest";
import {
  allocate,
  balances,
  convert,
  formatMoney,
  impliedRate,
  parseAmount,
  parseRate,
  splitExpense,
  suggestTransfers,
  toDecimal,
} from "@/lib/money";

const sum = (values: Iterable<number>) => [...values].reduce((a, b) => a + b, 0);

/** Small seeded generator, so a failing random case can be reproduced. */
function random(seed: number) {
  return (max: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % max;
  };
}

describe("parseAmount", () => {
  it.each([
    ["3000", "THB", 300000],
    ["3,000.50", "THB", 300050],
    ["1,00,000", "INR", 10000000],
    ["100,000", "INR", 10000000],
    ["0.1", "INR", 10],
    [" 12 ", "JPY", 12],
  ] as const)("reads %s %s", (text, currency, expected) => {
    expect(parseAmount(text, currency)).toBe(expected);
  });

  it.each(["", "-5", "abc", "1,50", "1.234", "1e5", "1.2.3", "99999999999999"])(
    "rejects %j",
    (text) => {
      expect(parseAmount(text, "INR")).toBeNull();
    },
  );

  it("rejects decimals for currencies without them", () => {
    expect(parseAmount("12.5", "JPY")).toBeNull();
  });
});

describe("formatting", () => {
  it("uses Indian grouping for rupees and hides empty paise", () => {
    expect(formatMoney(12345600, "INR")).toBe("₹1,23,456");
    expect(formatMoney(-202550, "INR")).toBe("−₹2,025.50");
    expect(formatMoney(300000, "THB")).toBe("฿3,000");
  });

  it("round-trips through plain decimals", () => {
    for (const minor of [0, 1, 10, 99, 100, 123456]) {
      expect(parseAmount(toDecimal(minor, "INR"), "INR")).toBe(minor);
      expect(parseAmount(toDecimal(minor, "JPY"), "JPY")).toBe(minor);
    }
  });
});

describe("convert", () => {
  it("converts baht to rupees", () => {
    expect(convert(300000, "THB", "INR", "2.7")).toBe(810000);
  });
  it("rounds half a paisa up", () => {
    expect(convert(1, "THB", "INR", "2.5")).toBe(3);
    expect(convert(1, "THB", "INR", "2.49999999")).toBe(2);
  });
  it("handles currencies with different decimal places", () => {
    expect(convert(1000, "JPY", "INR", "0.55")).toBe(55000);
    expect(convert(55000, "INR", "JPY", "1.81818182")).toBe(1000);
  });
  it("works out the rate from a card statement", () => {
    expect(impliedRate(300000, "THB", 828000, "INR")).toBe("2.76");
  });
  it.each(["0", "-1", "abc", "1.123456789", ""])("rejects rate %j", (rate) => {
    expect(parseRate(rate)).toBeNull();
  });
});

describe("splitting", () => {
  it("gives leftover paise to specific people", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
  });

  it("always adds up, for any amount and weights", () => {
    const next = random(42);
    for (let i = 0; i < 2000; i++) {
      const total = next(100_000_000);
      const weights = Array.from({ length: 1 + next(12) }, () => 1 + next(1_000_000));
      const parts = allocate(total, weights);
      expect(sum(parts)).toBe(total);
      expect(parts.every((p) => p >= 0)).toBe(true);
    }
  });

  it("splits dinner between all four", () => {
    const shares = splitExpense(300000, 810000, { type: "equal", memberIds: ["a", "b", "c", "d"] });
    expect(shares.map((s) => s.homeAmount)).toEqual([202500, 202500, 202500, 202500]);
  });

  it("leaves out people who were not part of it", () => {
    const shares = splitExpense(300, 810, { type: "equal", memberIds: ["a", "b", "c"] });
    expect(shares.find((s) => s.memberId === "d")).toBeUndefined();
    expect(shares.map((s) => s.homeAmount)).toEqual([270, 270, 270]);
  });

  it("converts custom shares in proportion and drops zero shares", () => {
    const shares = splitExpense(100, 271, {
      type: "custom",
      shares: [
        { memberId: "a", amount: 70 },
        { memberId: "b", amount: 30 },
        { memberId: "c", amount: 0 },
      ],
    });
    expect(shares.map((s) => s.memberId)).toEqual(["a", "b"]);
    expect(sum(shares.map((s) => s.homeAmount))).toBe(271);
  });

  it("rejects custom shares that miss the total", () => {
    const shares = [{ memberId: "a", amount: 99 }];
    expect(() => splitExpense(100, 270, { type: "custom", shares })).toThrow("add up");
  });
});

describe("balances and settling up", () => {
  it("shows three people owing the payer", () => {
    const ids = ["asha", "ben", "chen", "dev"];
    const shares = splitExpense(300000, 810000, { type: "equal", memberIds: ids });
    const result = balances(ids, [{ paidBy: "ben", homeAmount: 810000, shares }], []);
    expect(result.get("ben")).toBe(607500);
    expect(suggestTransfers(result)).toEqual([
      { from: "asha", to: "ben", amount: 202500 },
      { from: "chen", to: "ben", amount: 202500 },
      { from: "dev", to: "ben", amount: 202500 },
    ]);
  });

  it("sums to zero and is cleared by the suggested payments, for random trips", () => {
    const next = random(7);
    for (let trip = 0; trip < 300; trip++) {
      const ids = Array.from({ length: 2 + next(8) }, (_, i) => `m${i}`);
      const expenses = Array.from({ length: next(20) }, () => {
        const amount = 1 + next(1_000_000);
        const homeAmount = convert(amount, "THB", "INR", `2.${1 + next(99999)}`);
        const present = ids.filter(() => next(3) > 0);
        const memberIds = present.length ? present : ids;
        return {
          paidBy: ids[next(ids.length)]!,
          homeAmount,
          shares: splitExpense(amount, homeAmount, { type: "equal", memberIds }),
        };
      });
      const before = balances(ids, expenses, []);
      expect(sum(before.values())).toBe(0);

      const transfers = suggestTransfers(before);
      expect(transfers.length).toBeLessThan(ids.length);
      const after = balances(ids, expenses, transfers);
      expect([...after.values()].every((b) => b === 0)).toBe(true);
    }
  });
});
