import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${port}`, trace: "on-first-retry" },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
  webServer: [
    { command: "node e2e/mock-rates.mjs", url: "http://localhost:4010" },
    {
      command: `npm run db:migrate && npm run build && npm start -- --port ${port}`,
      url: `http://localhost:${port}`,
      env: { RATES_API_URL: "http://localhost:4010" },
      timeout: 180_000,
    },
  ],
});
