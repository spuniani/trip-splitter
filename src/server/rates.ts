import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { marketRates, type RateSource } from "@/db/schema";
import type { Currency } from "@/lib/currency";
import { parseRate, trimRate } from "@/lib/money";

const responseSchema = z.object({ rates: z.record(z.string(), z.number().positive()) });
const RECENT_MS = 6 * 60 * 60 * 1000;

/** European Central Bank rates. On weekends it returns the last working day's rate. */
async function fetchRate(base: Currency, quote: Currency, date: string): Promise<string | null> {
  const api = process.env.RATES_API_URL || "https://api.frankfurter.dev/v1";
  try {
    const response = await fetch(`${api}/${date}?base=${base}&symbols=${quote}`, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const rate = responseSchema.parse(await response.json()).rates[quote];
    return rate === undefined ? null : parseRate(trimRate(rate));
  } catch (error) {
    console.error("Exchange rate lookup failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

export type MarketRate = { rate: string; source: Extract<RateSource, "market" | "last_known"> };

/** The market rate for a date, or the last known one if the rate service is down. */
export async function getMarketRate(
  base: Currency,
  quote: Currency,
  requestedDate: string,
): Promise<MarketRate | null> {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const date = requestedDate > today ? today : requestedDate;
  const pair = and(eq(marketRates.base, base), eq(marketRates.quote, quote));

  const [cached] = await db
    .select()
    .from(marketRates)
    .where(and(pair, eq(marketRates.date, date)));
  // A rate fetched on its own day may be updated later that day; older ones are final.
  if (cached) {
    const fetchedLater = cached.fetchedAt.toISOString().slice(0, 10) > date;
    const isRecent = Date.now() - cached.fetchedAt.getTime() < RECENT_MS;
    if (fetchedLater || isRecent) return { rate: trimRate(Number(cached.rate)), source: "market" };
  }

  const rate = await fetchRate(base, quote, date);
  if (rate) {
    const fetchedAt = new Date();
    await db
      .insert(marketRates)
      .values({ base, quote, date, rate, fetchedAt })
      .onConflictDoUpdate({
        target: [marketRates.base, marketRates.quote, marketRates.date],
        set: { rate, fetchedAt },
      });
    return { rate, source: "market" };
  }

  const [last] = await db
    .select()
    .from(marketRates)
    .where(pair)
    .orderBy(desc(marketRates.date))
    .limit(1);
  return last ? { rate: trimRate(Number(last.rate)), source: "last_known" } : null;
}
