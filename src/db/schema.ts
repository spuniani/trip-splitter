import {
  bigint,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Currency } from "@/lib/currency";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const deletedAt = () => timestamp("deleted_at", { withTimezone: true });
const tripId = () =>
  uuid("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" });
const minor = (name: string) => bigint(name, { mode: "number" }).notNull();

export const trips = pgTable("trips", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** The secret in the share link. Can be replaced if a link leaks. */
  token: text("token").notNull().unique(),
  /** Hash of the creator's cookie, which allows replacing the link. */
  creatorKeyHash: text("creator_key_hash").notNull(),
  name: text("name").notNull(),
  homeCurrency: text("home_currency").$type<Currency>().notNull(),
  defaultCurrency: text("default_currency").$type<Currency>().notNull(),
  tripRate: numeric("trip_rate", { precision: 16, scale: 8 }),
  createdAt: createdAt(),
});

export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: tripId(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [index().on(t.tripId)],
);

const memberId = (name: string) =>
  uuid(name)
    .notNull()
    .references(() => members.id, { onDelete: "cascade" });

export type RateSource = "same" | "market" | "last_known" | "trip" | "statement";

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey(),
    tripId: tripId(),
    description: text("description").notNull(),
    paidBy: memberId("paid_by"),
    amount: minor("amount"),
    currency: text("currency").$type<Currency>().notNull(),
    /** Locked in when saved, so balances never drift with the market. */
    rate: numeric("rate", { precision: 16, scale: 8 }).notNull(),
    rateSource: text("rate_source").$type<RateSource>().notNull(),
    homeAmount: minor("home_amount"),
    splitType: text("split_type").$type<"equal" | "custom">().notNull(),
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index().on(t.tripId)],
);

export const expenseShares = pgTable(
  "expense_shares",
  {
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    memberId: memberId("member_id"),
    amount: minor("amount"),
    homeAmount: minor("home_amount"),
  },
  (t) => [primaryKey({ columns: [t.expenseId, t.memberId] })],
);

export const settlements = pgTable(
  "settlements",
  {
    id: uuid("id").primaryKey(),
    tripId: tripId(),
    from: memberId("from_member"),
    to: memberId("to_member"),
    amount: minor("amount"),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index().on(t.tripId)],
);

export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: tripId(),
    /** The name picked on that phone. A label, not a verified identity. */
    actor: text("actor").notNull(),
    message: text("message").notNull(),
    expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.tripId, t.createdAt)],
);

export const marketRates = pgTable(
  "market_rates",
  {
    base: text("base").$type<Currency>().notNull(),
    quote: text("quote").$type<Currency>().notNull(),
    date: date("date", { mode: "string" }).notNull(),
    rate: numeric("rate", { precision: 16, scale: 8 }).notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.base, t.quote, t.date] })],
);
