import { z } from "zod";
import { CURRENCY_CODES } from "./currency";
import { parseRate } from "./money";

const name = z.string().trim().min(1, "Enter a name").max(40, "Keep names under 40 characters");
const currency = z.enum(CURRENCY_CODES);
const amountText = z.string().max(30);
const isDate = z.iso
  .date("Enter a valid date")
  .refine((d) => d >= "2000-01-01" && d < "2100-01-01", {
    message: "Enter a valid date",
  });

export const MAX_MEMBERS = 30;

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export const newTripSchema = z.object({
  name: z.string().trim().min(1, "Give the trip a name").max(80),
  homeCurrency: currency,
  defaultCurrency: currency,
  members: z
    .array(name)
    .min(2, "Add at least two people")
    .max(MAX_MEMBERS, `A trip can have up to ${MAX_MEMBERS} people`)
    .refine((all) => new Set(all.map((n) => n.toLowerCase())).size === all.length, {
      message: "Two people have the same name. Add an initial to tell them apart",
    }),
});
export type NewTrip = z.input<typeof newTripSchema>;

export const expenseSchema = z.object({
  description: z.string().trim().min(1, "Say what it was for").max(120),
  amount: amountText,
  currency,
  paidBy: z.uuid(),
  spentOn: isDate,
  rate: z.discriminatedUnion("source", [
    z.object({ source: z.literal("market") }),
    z.object({ source: z.literal("trip") }),
    z.object({ source: z.literal("statement"), homeAmount: amountText }),
  ]),
  split: z.discriminatedUnion("type", [
    z.object({ type: z.literal("equal"), memberIds: z.array(z.uuid()).max(MAX_MEMBERS) }),
    z.object({
      type: z.literal("custom"),
      shares: z.array(z.object({ memberId: z.uuid(), amount: amountText })).max(MAX_MEMBERS),
    }),
  ]),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

export const settlementSchema = z.object({
  from: z.uuid(),
  to: z.uuid(),
  amount: amountText,
});
export type SettlementInput = z.input<typeof settlementSchema>;

export const memberNameSchema = name;
export const tripRateSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || parseRate(v) !== null, "Enter a rate such as 2.75")
  .transform((v) => (v === "" ? null : v));
export const idSchema = z.uuid();
export const rateQuerySchema = z.object({ currency, date: isDate });
