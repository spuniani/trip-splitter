import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("friends split a trip using only a link", async ({ page: asha, browser }, info) => {
  await test.step("Asha creates the trip", async () => {
    await asha.goto("/");
    await asha.getByLabel("Trip name").fill("Thailand");
    for (const [i, name] of ["Asha", "Ben", "Chen", "Dev"].entries()) {
      await asha.getByLabel(`Person ${i + 1}`).fill(name);
    }
    await asha.getByRole("button", { name: "Create trip" }).click();
    await asha.getByRole("button", { name: "Asha" }).click();
    await expect(asha.getByRole("heading", { name: "Your trip is ready" })).toBeVisible();
  });

  const context = await browser.newContext(info.project.use);
  const ben = await context.newPage();
  let oldUrl = "";

  await test.step("Ben opens the link and adds dinner in baht", async () => {
    await ben.goto(asha.url());
    await ben.getByRole("button", { name: "Ben" }).click();
    await expect(ben.getByText("Hi Ben")).toBeVisible();
    await ben.getByRole("button", { name: "Add expense" }).click();
    await ben.getByLabel("Amount", { exact: true }).fill("3000");
    await ben.getByLabel("What for").fill("Dinner");
    await expect(ben.getByTestId("preview")).toHaveText("₹8,100 total, ₹2,025 each");
    await ben.getByRole("button", { name: "Save expense" }).click();
    await expect(ben.getByRole("button", { name: /Dinner/ })).toContainText(
      "You paid, for everyone",
    );
    await expect(ben.getByRole("button", { name: /Dinner/ })).toContainText("฿3,000");
    await expect(ben.getByTestId("my-balance")).toHaveText("₹6,075");
  });

  await test.step("Asha sees it and pays Ben back", async () => {
    await asha.reload();
    await expect(asha.getByTestId("my-balance")).toHaveText("₹2,025");
    await asha.getByRole("button", { name: "Settle up" }).click();
    const debt = asha.getByTestId("transfer").filter({ hasText: "You pay Ben" });
    await expect(debt).toContainText("₹2,025");
    await debt.getByRole("button", { name: "Mark as paid" }).click();
    await asha.getByRole("button", { name: "Record payment" }).click();
    await expect(asha.getByTestId("my-balance")).toHaveText("All square");
  });

  await test.step("a deleted expense can be restored", async () => {
    await ben.getByRole("button", { name: /Dinner/ }).click();
    await ben.getByRole("button", { name: "Delete expense" }).click();
    await expect(ben.getByRole("heading", { name: "No expenses yet" })).toBeVisible();
    await ben.getByRole("button", { name: "Activity" }).click();
    await ben.getByRole("button", { name: "Restore" }).click();
    await expect(ben.getByTestId("my-balance")).toHaveText("₹4,050");
  });

  await test.step("the CSV backup has the expense", async () => {
    await ben.getByRole("button", { name: "Trip", exact: true }).click();
    const download = ben.waitForEvent("download");
    await ben.getByRole("link", { name: "Download CSV" }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    expect(csv).toContain("Dinner,Ben,3000,THB,2.7,8100,2025,2025,2025,2025");
  });

  await test.step("only Asha can replace the link, and the old one stops working", async () => {
    await expect(ben.getByRole("button", { name: "Replace link" })).toHaveCount(0);
    oldUrl = asha.url();
    await asha.getByRole("button", { name: "Trip", exact: true }).click();
    await asha.getByRole("button", { name: "Replace link" }).click();
    await asha.getByRole("button", { name: "Yes, replace it" }).click();
    await expect(asha).not.toHaveURL(oldUrl);
    await expect(asha.getByRole("heading", { name: "Thailand" })).toBeVisible();
    await ben.goto(oldUrl);
    await expect(ben.getByRole("heading", { name: "This link doesn’t work" })).toBeVisible();
  });

  await test.step("the old link's saved copy is gone from Ben's phone", async () => {
    await context.setOffline(true);
    await ben.goto(oldUrl);
    await expect(ben.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  });
  await context.close();
});
