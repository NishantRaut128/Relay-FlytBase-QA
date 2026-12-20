import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 90000,
  expect: { timeout: 10000 },
  workers: 1,

  reporter: [
    ["list"],
    ["html", { open: "never" }],
    ["json", { outputFile: "qa-results.json" }]
  ],

  use: {
    baseURL: process.env.RELAY_URL || "http://localhost:8000",

    launchOptions: {
      executablePath: process.env.RELAY_CHROME
    },

    screenshot: "only-on-failure",
    video: "retain-on-failure",
    trace: "retain-on-failure"
  }
});