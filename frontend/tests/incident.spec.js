import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const button = (page, name) => page.getByRole("button", { name, exact: true });
test("guest on a phone, urgent broadcast, acknowledgement, closure and review", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await button(page, "Invite").click();
  const url = await page.locator("dialog input").inputValue();
  await page.keyboard.press("Escape");
  await expect(button(page, "Invite")).toBeFocused();
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(url);
  await mobile.getByLabel("Your name").fill("Riya Shah");
  await mobile.getByLabel("Team or responsibility").fill("Fire");
  await button(mobile, "Join incident").click();
  await button(mobile, "Updates").click();
  await mobile.getByLabel("Update", { exact: true }).fill("Check the roof");
  await button(mobile, "Urgent").click();
  await button(mobile, "Send update").click();
  await expect(page.locator(".notice")).toContainText("Check the roof");
  await page.locator(".notice button").click();
  await expect(mobile.getByText("1 acknowledged")).toBeVisible();
  await button(page, "Incident settings").click();
  await button(page, "End incident").click();
  await button(page, "End incident").click();
  await expect(mobile.getByText(/Access ended/)).toBeVisible();
  await expect(page.getByText("Incident review")).toBeVisible();
  await button(page, "Incident settings").click();
  const review = await page.locator("dialog input").inputValue();
  await mobile.goto(review);

  await button(mobile, "History").click();
  await expect(mobile.getByText("Incident review")).toBeVisible();
  await expect(mobile.locator(".composer")).toHaveCount(0);
  await mobile.close();
});

test("freshness and recovery", async ({ page, context, request }) => {
  await page.goto("/");

  await page.locator(".camera").first().click();

  const dialog = page.locator("dialog");

  await expect(dialog).toContainText("Telemetry: Live");

  await expect(
    dialog.getByText("Stream connected", { exact: true })
  ).toBeVisible({ timeout: 20000 });

  const response = await request.post(
    "http://localhost:4000/api/control/fault",
    {
      data: {
        kind: "socket-refuse",
        seconds: 30
      }
    }
  );

  expect(response.ok()).toBeTruthy();

  await expect(dialog).toContainText(
    /Telemetry:\s*(Disconnected|Stale|Delayed)/i,
    { timeout: 20000 }
  );

  await expect(
    dialog.getByText("Stream connected", { exact: true })
  ).toBeVisible();

  await expect(dialog).toContainText("Telemetry: Live", {
    timeout: 45000
  });

  await page.keyboard.press("Escape");

  await context.setOffline(true);
  await expect(page.locator("header .status"))
    .toHaveText("Disconnected");

  await context.setOffline(false);
  await expect(page.locator("header .status"))
    .toHaveText("Live");
});

test("map annotation, keyboard, motion and accessibility", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await button(page, "Pin").click();
  await page.getByTitle("Add map center").click();
  await button(page, "Finish drawing").click();
  await page.getByLabel("Description").fill("West entrance");
  await button(page, "Share with everyone").click();
  await expect(page.locator("article").getByText(/West entrance/)).toBeVisible();
  await expect(page.locator(".primary").first()).toHaveCSS("transition-duration", "0s");
  for (const colorScheme of ["light", "dark"])
    for (const width of [1360, 768, 390, 320]) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 820 });
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect
        .soft(results.violations.map((v) => [v.id, v.nodes.map((x) => x.target).slice(0, 3)]))
        .toEqual([]);
    }
});
test("new incident, GPS, dynamic telemetry and a scoped owner link", async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 18.656, longitude: 73.83 });
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.goto("/");
  await button(page, "New incident").click();
  await page.getByLabel("Incident name").fill("River search");
  await page.getByLabel("Your name").fill("Aditi");
  await page.getByLabel("Team or responsibility").fill("Pilot");
  await button(page, "Start incident").click();
  await expect(page.locator("header")).toContainText("River search");
  await button(page, "People").click();
  await button(page, "Share my location").click();
  await expect(page.locator("article")).toContainText("Live");
  await page.locator(".camera").last().click();
  await expect(page.locator("dialog")).toContainText("FlytBase");
  await expect(page.locator("dialog")).toContainText("Altitude");
  await expect(page.locator("dialog")).toContainText("Battery");
  await expect(page.locator("dialog")).toContainText("Speed");
  await expect(page.locator("dialog")).toContainText("Satellites");

  await expect(
    page.locator("dialog").getByText("Stream connected", { exact: true })
  ).toBeVisible({ timeout: 20000 });

  await expect(button(page, "Reference telemetry")).toBeVisible();
  await expect(button(page, "Freeze frame")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button(page, "Incident settings").click();
  const owner = await page.locator("dialog input").last().inputValue();
  const restored = await browser.newPage();
  await restored.goto(owner);
  await expect(restored.locator("header")).toContainText("River search");
  await expect(button(restored, "Invite")).toBeVisible();
  await restored.close();
});

test("phase 1: live feeds, quick presets and stable map markers", async ({
  page
}) => {
  await page.goto("/");

  const cameras = page.locator(".camera");

  await expect(cameras).toHaveCount(4);

  for (const camera of await cameras.all()) {
    await expect(camera).toContainText("Stream connected", {
      timeout: 20000
    });
  }

  await expect(
    page.locator(".cameraFoot .metrics").first()
  ).toContainText(":");

  await button(page, "Updates").click();

  await button(page, "Hazard spotted").click();

  await expect(
    page.getByLabel("Update", { exact: true })
  ).toHaveValue("Hazard spotted at my location.");

  const centerMarker = page.locator(
    '.leaflet-marker-icon[data-map-key="Incident center"]'
  );

  await expect(centerMarker.locator(".fire")).toBeVisible();

  const markerHandle = await centerMarker.elementHandle();

  await page.waitForTimeout(2500);

  const sameNode = await centerMarker.evaluate(
    (el, prev) => el === prev,
    markerHandle
  );

  expect(sameNode).toBe(true);
});

test("phase 2: offline outbox auto-flush and low-bandwidth mode", async ({ page, context }) => {
  await page.goto("/");
  await button(page, "Updates").click();
  await context.setOffline(true);
  await expect(page.locator("header .status")).toHaveText("Disconnected");
  await page.getByLabel("Update", { exact: true }).fill("Gas cylinder venting behind C");
  await button(page, "Urgent").click();
  await button(page, "Send update").click();
  await expect(page.getByLabel("Update", { exact: true })).toHaveValue("");
  await expect(page.locator(".queuedItem")).toContainText("Queued");
  await context.setOffline(false);
  await expect(page.locator("header .status")).toHaveText("Live");
  await expect(page.locator(".queuedItem")).toHaveCount(0, { timeout: 10000 });
  await expect(
    page.locator("article").getByText(/Gas cylinder venting behind C/),
  ).toHaveCount(1);
  await button(page, "Incident settings").click();
  await button(page, "Enable low-bandwidth mode").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".bwBar")).toBeVisible();
  await expect(page.locator(".camera video")).toHaveCount(0);

  await expect(page.locator(".cameraPaused").first())
    .toContainText("Low-bandwidth");
  await expect(page.locator(".cameraFoot .metrics").first()).toContainText(":");
  await page.locator(".camera").first().click();
  await expect(button(page, "Load snapshot")).toBeVisible();
  await button(page, "Load snapshot").click();
  await expect(page.locator("dialog"))
    .toContainText("Video paused");
  await page.keyboard.press("Escape");
  for (const colorScheme of ["light", "dark"])
    for (const width of [1360, 390]) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 820 });
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect
        .soft(results.violations.map((v) => [v.id, v.nodes.map((x) => x.target).slice(0, 3)]))
        .toEqual([]);
    }
  await page.setViewportSize({ width: 1360, height: 820 });
  await button(page, "Resume video").click();
  await expect(page.locator(".camera video")).toHaveCount(4);

  for (const cam of await page.locator(".camera").all()) {
    await expect(cam).toContainText("Stream connected", {
      timeout: 20000
    });
  }
});

test("phase 3: drone request lifecycle", async ({ page }) => {
  await page.goto("/");

  await button(page, "People").click();

  await page.getByRole("button", {
    name: "Request overwatch"
  }).first().click();

  await expect(page.locator("dialog"))
    .toContainText("Request drone");

  await button(page, "Send drone request").click();

  await expect(page.locator(".requestQueue")).toBeVisible();

  const accept = page.getByRole("button", {
    name: /Accept.*drone-/i
  }).first();

  await expect(accept).toBeVisible();
  await accept.click();

  await expect(page.locator(".reqStatus"))
    .toContainText(/Accepted.*drone-/i);

  await button(page, "Complete").click();

  await expect(page.locator(".requestQueue")).toHaveCount(0);

  for (const colorScheme of ["light", "dark"]) {
    for (const width of [1360, 390]) {
      await page.emulateMedia({
        colorScheme,
        reducedMotion: "reduce"
      });

      await page.setViewportSize({ width, height: 820 });

      expect(await page.evaluate(
        () => document.documentElement.scrollWidth
      )).toBeLessThanOrEqual(width);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();

      expect.soft(results.violations.map(v => v.id))
        .toEqual([]);
    }
  }
});

test("phase 4: situation brief, updated boundary, review milestones and markdown export", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await button(page, "Area").click();
  const map = page.locator(".mapNode");
  await map.click({ position: { x: 140, y: 140 } });
  await map.click({ position: { x: 240, y: 140 } });
  await map.click({ position: { x: 190, y: 210 } });
  await button(page, "Finish drawing").click();
  await page.getByLabel("Description").fill("North hazard");
  await button(page, "Share with everyone").click();
  await expect(page.locator("article").getByText(/North hazard/)).toBeVisible();
  await page.locator("article").getByText(/North hazard/).click();
  await button(page, "Redraw").click();
  await map.click({ position: { x: 160, y: 150 } });
  await map.click({ position: { x: 270, y: 150 } });
  await map.click({ position: { x: 210, y: 240 } });
  await button(page, "Finish drawing").click();
  await page.getByLabel("Description").fill("North hazard expanded");
  await button(page, "Share with everyone").click();
  await expect(page.locator("article").getByText(/Updated Area/)).toBeVisible();
  await expect(page.locator("path.supersededShape")).toHaveCount(1);
  await button(page, "Invite").click();
  const inviteUrl = await page.locator("dialog input").inputValue();
  await page.keyboard.press("Escape");
  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guest = await guestCtx.newPage();
  await guest.goto(inviteUrl);
  await guest.getByLabel("Your name").fill("Hazmat Lead");
  await guest.getByLabel("Team or responsibility").fill("Hazmat");
  await button(guest, "Join incident").click();
  await button(guest, "Updates").click();
  await expect(guest.locator(".briefCard")).toHaveAttribute("open", "");
  await expect(guest.locator(".briefCard")).toContainText("North hazard expanded");
  await expect(guest.locator(".briefCard")).toContainText("tank farm");
  for (const colorScheme of ["light", "dark"]) {
    await guest.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await guest.waitForTimeout(150);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const results = await new AxeBuilder({ page: guest })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect
      .soft(results.violations.map((v) => [v.id, v.nodes.map((x) => x.target).slice(0, 3)]))
      .toEqual([]);
  }
  await guestCtx.close();
  await button(page, "Incident settings").click();
  await button(page, "End incident").click();
  await button(page, "End incident").click();
  await expect(page.getByText("Incident review")).toBeVisible();
  const milestoneButtons = page.locator(".milestones button");
  expect(await milestoneButtons.count()).toBeGreaterThan(0);
  await milestoneButtons.first().click();
  await expect(milestoneButtons.first()).toHaveAttribute("aria-pressed", "true");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Export summary (.md)").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.md$/);
  const path = await download.path();
  const fs = await import("fs");
  const md = fs.readFileSync(path, "utf8");
  expect(md).toContain("# Incident Report: Warehouse Fire");
  expect(md).toContain("## Participants");
  expect(md).toContain("## Urgent Orders & Acknowledgements");
  expect(md).toContain("## Chronological Key Timeline");
  for (const colorScheme of ["light", "dark"])
    for (const width of [1360, 390]) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 820 });
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect
        .soft(results.violations.map((v) => [v.id, v.nodes.map((x) => x.target).slice(0, 3)]))
        .toEqual([]);
    }
});

test("FlytBase video fault isolation and recovery", async ({
  page,
  request
}) => {
  await page.goto("/");

  const cam1 = page.locator(".camera").filter({
    hasText: "drone-1"
  });

  const cam2 = page.locator(".camera").filter({
    hasText: "drone-2"
  });

  await expect(cam1).toContainText("Stream connected", {
    timeout: 20000
  });

  await expect(cam2).toContainText("Stream connected", {
    timeout: 20000
  });

  const response = await request.post(
    "http://localhost:4000/api/control/fault",
    {
      data: {
        kind: "video-freeze",
        deviceId: "drone-2",
        seconds: 20
      }
    }
  );

  expect(response.ok()).toBeTruthy();

  await expect(cam2).toContainText(/reconnecting/i, {
    timeout: 20000
  });

  await expect(cam1).toContainText("Stream connected");

  await page.screenshot({
    path: "test-results/video-fault.png",
    fullPage: true
  });

  await expect(cam2).toContainText("Stream connected", {
    timeout: 45000
  });

  await page.screenshot({
    path: "test-results/video-recovered.png",
    fullPage: true
  });
});

