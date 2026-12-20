
import { test, expect } from "@playwright/test";

test("Relay application loads successfully", async ({ page }) => {
  const errors = [];

  page.on("pageerror", error => {
    errors.push(error.message);
  });

  const response = await page.goto("/");

  expect(response.status()).toBe(200);

  await expect(page).toHaveTitle(/Relay/i);

  await page.screenshot({
    path: "test-results/relay-baseline.png",
    fullPage: true
  });

  expect(errors).toEqual([]);
});

test("FlytBase simulator is available", async ({ request }) => {
  const response = await request.get(
    "http://localhost:4000/api/health"
  );

  expect(response.ok()).toBeTruthy();

  const data = await response.json();

  expect(data.simulator).toBe("connected");
  expect(data.video).toBe("up");
});
