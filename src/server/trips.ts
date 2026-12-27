import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "@/db";
import {
  activity,
  expenses,
  expenseShares,
  members,
  settlements,
  trips,
  type RateSource,
} from "@/db/schema";
import type { Currency } from "@/lib/currency";
import {
  convert,
  formatMoney,
  impliedRate,
  MAX_MINOR,
  parseAmount,
  parseRate,
  splitExpense,
  trimRate,
} from "@/lib/money";
import {
  MAX_MEMBERS,
  tokenSchema,
  type expenseSchema,
  type newTripSchema,
  type settlementSchema,
} from "@/lib/validation";
import { UserError } from "./errors";
import { getMarketRate } from "./rates";

type Trip = typeof trips.$inferSelect;
type Member = typeof members.$inferSelect;
type Expense = typeof expenses.$inferSelect;
type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** 128 random bits, so trip links cannot be guessed. */
const newToken = () => randomBytes(16).toString("base64url");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function createTrip(input: z.output<typeof newTripSchema>) {
  const token = newToken();
  const creatorKey = newToken();
  const id = await getDb().transaction(async (tx) => {
    const { members: names, ...details } = input;
    const [trip] = await tx
      .insert(trips)
      .values({ ...details, token, creatorKeyHash: hash(creatorKey) })
      .returning({ id: trips.id });
    await tx
      .insert(members)
      .values(names.map((name, position) => ({ tripId: trip!.id, name, position })));
    await log(tx, trip!.id, null, "The trip was created");
    return trip!.id;
  });
  return { id, token, creatorKey };
}

export async function findTrip(token: string): Promise<Trip | null> {
  if (!tokenSchema.safeParse(token).success) return null;
  const [trip] = await getDb().select().from(trips).where(eq(trips.token, token));
  return trip ?? null;
}

export async function requireTrip(token: string): Promise<Trip> {
  const trip = await findTrip(token);
  if (!trip) throw new UserError("This trip link no longer works. Ask for the new one.");
  return trip;
}

export function isCreator(trip: Trip, creatorKey: string | undefined): boolean {
  if (!creatorKey) return false;
  return timingSafeEqual(Buffer.from(hash(creatorKey)), Buffer.from(trip.creatorKeyHash));
}

/** Everything the trip page shows, without any secrets beyond the link itself. */
export async function loadTrip(token: string) {
  const trip = await findTrip(token);
  if (!trip) return null;
  const db = getDb();
  const [memberRows, expenseRows, shareRows, settlementRows, activityRows] = await Promise.all([
    listMembers(trip.id),
    db
      .select()
      .from(expenses)
      .where(eq(expenses.tripId, trip.id))
      .orderBy(desc(expenses.spentOn), desc(expenses.createdAt)),
    db
      .select({
        expenseId: expenseShares.expenseId,
        memberId: expenseShares.memberId,
        amount: expenseShares.amount,
        homeAmount: expenseShares.homeAmount,
      })
      .from(expenseShares)
      .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
      .where(and(eq(expenses.tripId, trip.id), isNull(expenses.deletedAt))),
    db
      .select()
      .from(settlements)
      .where(and(eq(settlements.tripId, trip.id), isNull(settlements.deletedAt)))
      .orderBy(desc(settlements.createdAt)),
    db
      .select()
      .from(activity)
      .where(eq(activity.tripId, trip.id))
      .orderBy(desc(activity.createdAt))
      .limit(200),
  ]);

  const deletedIds = new Set(expenseRows.filter((e) => e.deletedAt).map((e) => e.id));
  // Offer "Restore" once per deleted expense, on its latest entry.
  const restorable = new Set<string>();
  return {
    id: trip.id,
    token: trip.token,
    name: trip.name,
    homeCurrency: trip.homeCurrency,
    defaultCurrency: trip.defaultCurrency,
    tripRate: trip.tripRate && trimRate(Number(trip.tripRate)),
    members: memberRows.map(({ id, name }) => ({ id, name })),
    expenses: expenseRows
      .filter((e) => !e.deletedAt)
      .map((e) => ({
        id: e.id,
        description: e.description,
        paidBy: e.paidBy,
        amount: e.amount,
        currency: e.currency,
        rate: trimRate(Number(e.rate)),
        rateSource: e.rateSource,
        homeAmount: e.homeAmount,
        splitType: e.splitType,
        spentOn: e.spentOn,
        shares: shareRows
          .filter((s) => s.expenseId === e.id)
          .map(({ memberId, amount, homeAmount }) => ({ memberId, amount, homeAmount })),
      })),
    settlements: settlementRows.map(({ id, from, to, amount }) => ({ id, from, to, amount })),
    activity: activityRows.map((a) => {
      const canRestore =
        a.expenseId !== null && deletedIds.has(a.expenseId) && !restorable.has(a.expenseId);
      if (canRestore) restorable.add(a.expenseId!);
      return {
        id: a.id,
        actor: a.actor,
        message: a.message,
        at: a.createdAt.toISOString(),
        restoreId: canRestore ? a.expenseId : null,
      };
    }),
  };
}
export type TripView = NonNullable<Awaited<ReturnType<typeof loadTrip>>>;

function listMembers(tripId: string) {
  return getDb()
    .select()
    .from(members)
    .where(eq(members.tripId, tripId))
    .orderBy(asc(members.position));
}

/** Names come from our own records, never from the browser. */
function nameOf(memberList: Member[], id: string | null): string {
  return memberList.find((m) => m.id === id)?.name ?? "Someone";
}

async function log(
  tx: Tx,
  tripId: string,
  actor: string | null,
  message: string,
  expenseId?: string,
) {
  await tx.insert(activity).values({ tripId, actor: actor ?? "", message, expenseId });
}

function requireMembers(memberList: Member[], ids: string[]) {
  const known = new Set(memberList.map((m) => m.id));
  if (!ids.every((id) => known.has(id))) throw new UserError("That person isn't on this trip");
  if (new Set(ids).size !== ids.length) throw new UserError("Someone is listed twice");
}

function readAmount(text: string, currency: Currency, label = "Enter a valid amount"): number {
  const amount = parseAmount(text, currency);
  if (!amount) throw new UserError(label);
  return amount;
}

type ExpenseData = z.output<typeof expenseSchema>;

async function resolveRate(
  trip: Trip,
  input: ExpenseData,
  amount: number,
  existing: Expense | undefined,
): Promise<{ rate: string; rateSource: RateSource; homeAmount: number }> {
  const { currency } = input;
  const home = trip.homeCurrency;
  if (currency === home) return { rate: "1", rateSource: "same", homeAmount: amount };

  if (input.rate.source === "statement") {
    const homeAmount = readAmount(
      input.rate.homeAmount,
      home,
      `Enter the ${home} amount from your statement`,
    );
    const rate = impliedRate(amount, currency, homeAmount, home);
    if (!parseRate(rate)) throw new UserError("Those two amounts don't look right together");
    return { rate, rateSource: "statement", homeAmount };
  }

  const locked = (rate: string, rateSource: RateSource) => ({
    rate,
    rateSource,
    homeAmount: convert(amount, currency, home, rate),
  });

  // Fixing a typo in the name or amount must not change the exchange rate.
  if (existing && existing.currency === currency) {
    const kind = existing.rateSource === "last_known" ? "market" : existing.rateSource;
    const sameDate = existing.spentOn === input.spentOn;
    if (kind === input.rate.source && (kind === "trip" || sameDate)) {
      return locked(trimRate(Number(existing.rate)), existing.rateSource);
    }
  }

  if (input.rate.source === "trip") {
    if (!trip.tripRate || currency !== trip.defaultCurrency) {
      throw new UserError("This trip has no rate set for that currency");
    }
    return locked(trimRate(Number(trip.tripRate)), "trip");
  }

  const market = await getMarketRate(currency, home, input.spentOn);
  if (!market) {
    throw new UserError(
      `Couldn't get the exchange rate. Choose "Card statement" and enter the ${home} amount.`,
    );
  }
  return locked(market.rate, market.source);
}

/** Creates an expense, or updates it, depending on `mode`. */
export async function saveExpense(
  token: string,
  actorId: string | null,
  id: string,
  input: ExpenseData,
  mode: "create" | "update",
) {
  const trip = await requireTrip(token);
  const memberList = await listMembers(trip.id);
  const split = input.split;
  const splitIds =
    split.type === "equal" ? split.memberIds : split.shares.map((share) => share.memberId);
  requireMembers(memberList, [input.paidBy]);
  requireMembers(memberList, splitIds);
  if (splitIds.length === 0) throw new UserError("Choose who to split it between");

  let existing: Expense | undefined;
  if (mode === "update") {
    [existing] = await getDb().select().from(expenses).where(activeExpense(trip.id, id));
    if (!existing) throw new UserError("That expense was deleted");
  }

  const amount = readAmount(input.amount, input.currency);
  const { rate, rateSource, homeAmount } = await resolveRate(trip, input, amount, existing);
  if (homeAmount < 1 || homeAmount > MAX_MINOR) throw new UserError("That amount is out of range");

  const customShares =
    split.type === "custom"
      ? split.shares.map(({ memberId, amount: text }) => {
          const share = text.trim() === "" ? 0 : parseAmount(text, input.currency);
          if (share === null) throw new UserError("Check the custom amounts");
          return { memberId, amount: share };
        })
      : [];
  if (split.type === "custom" && customShares.reduce((a, s) => a + s.amount, 0) !== amount) {
    throw new UserError("The custom amounts don't add up to the total");
  }
  const shares = splitExpense(
    amount,
    homeAmount,
    split.type === "equal" ? split : { type: "custom", shares: customShares },
  );

  const values = {
    description: input.description,
    paidBy: input.paidBy,
    amount,
    currency: input.currency,
    rate,
    rateSource,
    homeAmount,
    splitType: split.type,
    spentOn: input.spentOn,
  };
  const actor = nameOf(memberList, actorId);
  const money = formatMoney(amount, input.currency);

  await getDb().transaction(async (tx) => {
    if (existing) {
      const updated = await tx
        .update(expenses)
        .set(values)
        .where(activeExpense(trip.id, id))
        .returning({ id: expenses.id });
      if (updated.length === 0) throw new UserError("That expense was deleted");
      await tx.delete(expenseShares).where(eq(expenseShares.expenseId, id));
      const before = formatMoney(existing.amount, existing.currency);
      const change = before === money ? money : `${before} → ${money}`;
      await log(tx, trip.id, actor, `edited ${input.description} (${change})`, id);
    } else {
      // The browser picks the id, so retrying on a bad connection can't add it twice.
      const inserted = await tx
        .insert(expenses)
        .values({ ...values, id, tripId: trip.id })
        .onConflictDoNothing()
        .returning({ id: expenses.id });
      if (inserted.length === 0) return;
      await log(tx, trip.id, actor, `added ${input.description} (${money})`, id);
    }
    await tx.insert(expenseShares).values(shares.map((share) => ({ ...share, expenseId: id })));
  });
}

/** Every lookup includes the trip, so one trip's link can't touch another trip's data. */
function activeExpense(tripId: string, id: string) {
  return and(eq(expenses.id, id), eq(expenses.tripId, tripId), isNull(expenses.deletedAt));
}

export async function setExpenseDeleted(
  token: string,
  actorId: string | null,
  id: string,
  deleted: boolean,
) {
  const trip = await requireTrip(token);
  const actor = nameOf(await listMembers(trip.id), actorId);
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.tripId, trip.id)))
      .for("update");
    if (!row) throw new UserError("That expense doesn't exist");
    if ((row.deletedAt !== null) === deleted) return;
    await tx
      .update(expenses)
      .set({ deletedAt: deleted ? new Date() : null })
      .where(eq(expenses.id, id));
    const verb = deleted ? "deleted" : "restored";
    const money = formatMoney(row.amount, row.currency);
    await log(tx, trip.id, actor, `${verb} ${row.description} (${money})`, id);
  });
}

export async function addSettlement(
  token: string,
  actorId: string | null,
  id: string,
  input: z.output<typeof settlementSchema>,
) {
  const trip = await requireTrip(token);
  const memberList = await listMembers(trip.id);
  if (input.from === input.to) throw new UserError("Choose two different people");
  requireMembers(memberList, [input.from, input.to]);
  const amount = readAmount(input.amount, trip.homeCurrency);
  await getDb().transaction(async (tx) => {
    const inserted = await tx
      .insert(settlements)
      .values({ id, tripId: trip.id, from: input.from, to: input.to, amount })
      .onConflictDoNothing()
      .returning({ id: settlements.id });
    if (inserted.length === 0) return;
    const [from, to] = [nameOf(memberList, input.from), nameOf(memberList, input.to)];
    const message = `recorded that ${from} paid ${to} ${formatMoney(amount, trip.homeCurrency)}`;
    await log(tx, trip.id, nameOf(memberList, actorId), message);
  });
}

export async function removeSettlement(token: string, actorId: string | null, id: string) {
  const trip = await requireTrip(token);
  const memberList = await listMembers(trip.id);
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(settlements)
      .set({ deletedAt: new Date() })
      .where(
        and(eq(settlements.id, id), eq(settlements.tripId, trip.id), isNull(settlements.deletedAt)),
      )
      .returning();
    if (!row) return;
    const [from, to] = [nameOf(memberList, row.from), nameOf(memberList, row.to)];
    const message = `removed the payment from ${from} to ${to} (${formatMoney(row.amount, trip.homeCurrency)})`;
    await log(tx, trip.id, nameOf(memberList, actorId), message);
  });
}

/** Adds a person, or renames one when `memberId` is given. */
export async function saveMember(
  token: string,
  actorId: string | null,
  memberId: string | null,
  name: string,
) {
  const trip = await requireTrip(token);
  await getDb().transaction(async (tx) => {
    // Lock the trip so two people can't add the same name at once.
    await tx.select().from(trips).where(eq(trips.id, trip.id)).for("update");
    const memberList = await tx.select().from(members).where(eq(members.tripId, trip.id));
    const clash = memberList.some(
      (m) => m.id !== memberId && m.name.toLowerCase() === name.toLowerCase(),
    );
    if (clash) throw new UserError(`${name} is already on this trip`);
    const actor = nameOf(memberList, actorId);
    if (memberId) {
      requireMembers(memberList, [memberId]);
      await tx.update(members).set({ name }).where(eq(members.id, memberId));
      await log(tx, trip.id, actor, `renamed ${nameOf(memberList, memberId)} to ${name}`);
    } else {
      if (memberList.length >= MAX_MEMBERS) throw new UserError("This trip is full");
      await tx.insert(members).values({ tripId: trip.id, name, position: memberList.length });
      await log(tx, trip.id, actor, `added ${name} to the trip`);
    }
  });
}

export async function setTripRate(token: string, actorId: string | null, rate: string | null) {
  const trip = await requireTrip(token);
  const actor = nameOf(await listMembers(trip.id), actorId);
  await getDb().transaction(async (tx) => {
    await tx.update(trips).set({ tripRate: rate }).where(eq(trips.id, trip.id));
    const message = rate
      ? `set the trip rate to ${trimRate(Number(rate))} ${trip.homeCurrency} per ${trip.defaultCurrency}`
      : "removed the trip rate";
    await log(tx, trip.id, actor, message);
  });
}

/** Swaps the secret in the link, which stops the old link working at once. */
export async function replaceLink(
  token: string,
  actorId: string | null,
  creatorKey: string | undefined,
): Promise<string> {
  const trip = await requireTrip(token);
  if (!isCreator(trip, creatorKey)) {
    throw new UserError("Only the browser that created the trip can replace its link");
  }
  const actor = nameOf(await listMembers(trip.id), actorId);
  const next = newToken();
  await getDb().transaction(async (tx) => {
    await tx.update(trips).set({ token: next }).where(eq(trips.id, trip.id));
    await log(tx, trip.id, actor, "replaced the trip link");
  });
  return next;
}
