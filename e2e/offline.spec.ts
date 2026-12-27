import { expect, test, type Page } from "@playwright/test";

/** Resolves once the service worker has saved what it needs to open pages offline. */
const readyForOffline = (page: Page) =>
  page.waitForFunction(async () => {
    const saved = await caches.match("/offline");
    return Boolean(navigator.serviceWorker.controller && saved);
  });

test("a trip can be read, but not changed, without a connection", async ({ page, context }) => {
  await page.goto("/");
  await page.getByLabel("Trip name").fill("Krabi");
  await page.getByLabel("Person 1").fill("Asha");
  await page.getByLabel("Person 2").fill("Ben");
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.getByRole("button", { name: "Asha" }).click();
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByLabel("Amount", { exact: true }).fill("1000");
  await page.getByLabel("What for").fill("Ferry");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("button", { name: /Ferry/ })).toBeVisible();
  await readyForOffline(page);
  const url = page.url();

  await test.step("losing signal with the trip open locks changes", async () => {
    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: "Offline." })).toContainText("today");
    await expect(page.getByRole("button", { name: "Add expense" })).toBeDisabled();
  });

  await test.step("opening it with no signal shows the saved copy", async () => {
    await page.close();
    page = await context.newPage();
    await page.goto(url);
    await expect(page.getByText("Hi Asha")).toBeVisible();
    await expect(page.getByTestId("my-balance")).toHaveText("₹1,350");
    await expect(page.getByRole("status").filter({ hasText: "Offline." })).toContainText("today");
    await page.getByRole("button", { name: /Ferry/ }).click();
    await expect(page.getByLabel("What for")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save expense" })).toBeDisabled();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Settle up" }).click();
    await expect(page.getByTestId("transfer")).toContainText("Ben pays you");
    await expect(page.getByRole("button", { name: "Mark as paid" })).toBeDisabled();
  });

  await test.step("the start page still lists the trip", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: "Krabi" }).click();
    await expect(page.getByText("Hi Asha")).toBeVisible();
  });

  await test.step("it goes back to normal when the signal returns", async () => {
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: "Add expense" })).toBeEnabled();
    await expect(page.getByText("Offline.")).toHaveCount(0);
  });
});

test("the home screen icon opens the trip it was added from", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Trip name").fill("Phuket");
  await page.getByLabel("Person 1").fill("Asha");
  await page.getByLabel("Person 2").fill("Ben");
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.getByRole("button", { name: "Asha" }).click();
  await page.reload();
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await page.request.get(href!)).json();
  expect(manifest).toMatchObject({ name: "Phuket", display: "standalone" });
  expect(manifest.start_url).toBe(new URL(page.url()).pathname);
  for (const icon of manifest.icons) {
    expect((await page.request.get(icon.src)).headers()["content-type"]).toBe("image/png");
  }
});
