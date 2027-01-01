import { expect, test, type Browser, type Page } from "@playwright/test";

/** What happens when two friends use the same trip at the same time. */
async function twoPhones(asha: Page, browser: Browser, options: object) {
  await asha.goto("/");
  await asha.getByLabel("Trip name").fill("Thailand");
  await asha.getByLabel("Person 1").fill("Asha");
  await asha.getByLabel("Person 2").fill("Ben");
  await asha.getByRole("button", { name: "Create trip" }).click();
  await asha.getByRole("button", { name: "Asha" }).click();
  await addDinner(asha, "3000");
  const ben = await (await browser.newContext(options)).newPage();
  await ben.goto(asha.url());
  await ben.getByRole("button", { name: "Ben" }).click();
  await expect(ben.getByRole("button", { name: /Dinner/ })).toBeVisible();
  return ben;
}

async function addDinner(page: Page, amount: string) {
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByLabel("Amount", { exact: true }).fill(amount);
  await page.getByLabel("Currency").selectOption("INR");
  await page.getByLabel("What for").fill("Dinner");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("button", { name: /Dinner/ })).toBeVisible();
}

async function openPayment(page: Page) {
  await page.getByRole("button", { name: "Settle up" }).click();
  await page.getByRole("button", { name: "Mark as paid" }).click();
}
const record = (page: Page) => page.getByRole("button", { name: "Record payment" }).click();
const payments = (page: Page) => page.getByRole("button", { name: "Remove" });

test("a payment already marked on another phone isn't counted twice", async ({
  page: asha,
  browser,
}, info) => {
  const ben = await twoPhones(asha, browser, info.project.use);
  await openPayment(asha);
  await openPayment(ben);
  await record(ben);
  await expect(ben.getByTestId("my-balance")).toHaveText("All square");
  await record(asha);
  await expect(asha.getByRole("alert").filter({ hasText: "already marked as paid" })).toBeVisible();
  await asha.reload();
  await expect(asha.getByTestId("my-balance")).toHaveText("All square");
});

test("two people marking a payment at the same moment record it once", async ({
  page: asha,
  browser,
}, info) => {
  const ben = await twoPhones(asha, browser, info.project.use);
  await openPayment(asha);
  await openPayment(ben);
  await Promise.all([record(asha), record(ben)]);
  const refused = (page: Page) =>
    page.getByRole("alert").filter({ hasText: "already marked as paid" });
  await expect(refused(asha).or(payments(asha)).first()).toBeVisible();
  await expect(refused(ben).or(payments(ben)).first()).toBeVisible();
  await asha.reload();
  await asha.getByRole("button", { name: "Settle up" }).click();
  await expect(payments(asha)).toHaveCount(1);
});

test("part payments from two phones both count", async ({ page: asha, browser }, info) => {
  const ben = await twoPhones(asha, browser, info.project.use);
  for (const page of [asha, ben]) {
    await page.reload();
    await openPayment(page);
    await page.getByLabel("Amount (INR)").fill("500");
    await record(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(payments(ben)).toHaveCount(2);
  await expect(ben.getByTestId("my-balance")).toHaveText("₹500");
});

test("an edit doesn't silently replace someone else's", async ({ page: asha, browser }, info) => {
  const ben = await twoPhones(asha, browser, info.project.use);
  for (const page of [asha, ben]) await page.getByRole("button", { name: /Dinner/ }).click();
  await ben.getByLabel("Amount", { exact: true }).fill("3500");
  await ben.getByRole("button", { name: "Save expense" }).click();
  await expect(ben.getByRole("button", { name: /Dinner/ })).toContainText("₹3,500");
  await asha.getByLabel("What for").fill("Dinner at the pier");
  await asha.getByRole("button", { name: "Save expense" }).click();
  await expect(asha.getByRole("alert").filter({ hasText: "changed this expense" })).toBeVisible();
  await ben.reload();
  await expect(ben.getByRole("button", { name: /Dinner/ })).toContainText("₹3,500");
});

test.describe("just after midnight in Thailand", () => {
  test.use({ timezoneId: "Asia/Bangkok" });

  test("a new expense gets the local date", async ({ page }) => {
    // Still 31 December in UTC.
    await page.clock.setFixedTime(new Date("2026-12-31T17:30:00Z"));
    await page.goto("/");
    await page.getByLabel("Trip name").fill("New Year");
    await page.getByLabel("Person 1").fill("Asha");
    await page.getByLabel("Person 2").fill("Ben");
    await page.getByRole("button", { name: "Create trip" }).click();
    await page.getByRole("button", { name: "Asha" }).click();
    await addDinner(page, "100");
    await expect(page.getByRole("heading", { name: "Fri 1 Jan" })).toBeVisible();
  });
});
