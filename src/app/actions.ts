"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  expenseSchema,
  idSchema,
  memberNameSchema,
  newTripSchema,
  settlementSchema,
  tokenSchema,
  tripRateSchema,
  type ExpenseInput,
  type NewTrip,
  type SettlementInput,
} from "@/lib/validation";
import { UserError } from "@/server/errors";
import * as service from "@/server/trips";

export type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Server actions are public endpoints, so every argument is validated here,
 * and only messages written for people are sent back.
 */
async function run<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    if (error instanceof z.ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Check the form and try again" };
    }
    console.error("Action failed:", error);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

const contextSchema = z.object({ token: tokenSchema, actorId: idSchema.nullable() });
export type Context = z.input<typeof contextSchema>;

async function change(context: Context, work: (c: Context) => Promise<void>): Promise<Result> {
  return run(async () => {
    const parsed = contextSchema.parse(context);
    await work(parsed);
    revalidatePath(`/t/${parsed.token}`);
    return null;
  });
}

const creatorCookie = (tripId: string) => `creator_${tripId}`;

export async function createTrip(input: NewTrip): Promise<Result<{ token: string }>> {
  return run(async () => {
    const { id, token, creatorKey } = await service.createTrip(newTripSchema.parse(input));
    (await cookies()).set(creatorCookie(id), creatorKey, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return { token };
  });
}

export async function addExpense(context: Context, id: string, input: ExpenseInput) {
  return change(context, (c) =>
    service.saveExpense(
      c.token,
      c.actorId,
      idSchema.parse(id),
      expenseSchema.parse(input),
      "create",
    ),
  );
}

export async function updateExpense(context: Context, id: string, input: ExpenseInput) {
  return change(context, (c) =>
    service.saveExpense(
      c.token,
      c.actorId,
      idSchema.parse(id),
      expenseSchema.parse(input),
      "update",
    ),
  );
}

export async function deleteExpense(context: Context, id: string) {
  return change(context, (c) =>
    service.setExpenseDeleted(c.token, c.actorId, idSchema.parse(id), true),
  );
}

export async function restoreExpense(context: Context, id: string) {
  return change(context, (c) =>
    service.setExpenseDeleted(c.token, c.actorId, idSchema.parse(id), false),
  );
}

export async function addSettlement(context: Context, id: string, input: SettlementInput) {
  return change(context, (c) =>
    service.addSettlement(c.token, c.actorId, idSchema.parse(id), settlementSchema.parse(input)),
  );
}

export async function removeSettlement(context: Context, id: string) {
  return change(context, (c) => service.removeSettlement(c.token, c.actorId, idSchema.parse(id)));
}

export async function saveMember(context: Context, memberId: string | null, name: string) {
  return change(context, (c) =>
    service.saveMember(
      c.token,
      c.actorId,
      idSchema.nullable().parse(memberId),
      memberNameSchema.parse(name),
    ),
  );
}

export async function setTripRate(context: Context, rate: string) {
  return change(context, (c) =>
    service.setTripRate(c.token, c.actorId, tripRateSchema.parse(rate)),
  );
}

export async function replaceLink(context: Context): Promise<Result<{ token: string }>> {
  return run(async () => {
    const { token, actorId } = contextSchema.parse(context);
    const trip = await service.requireTrip(token);
    const key = (await cookies()).get(creatorCookie(trip.id))?.value;
    return { token: await service.replaceLink(token, actorId, key) };
  });
}
