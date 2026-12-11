// Smoke test: the page loads, its landmarks render, and the browser logs no errors.
import { expect, test } from "@playwright/test";

test("War Room loads with its landmarks and no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  const res = await page.goto("/");
  expect(res?.status()).toBe(200);

  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "War Room" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Build loop · SDLC" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("region", { name: "War Room" })).toBeVisible();
  // Payoff: fixture history has 6 Factory and 6 before PRs on war-room, so the comparison renders.
  await expect(page.getByRole("region", { name: "Payoff · is the Factory faster?" }).getByRole("table").first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Agents" }).locator("> li")).toHaveCount(8);
  // Fixture search answers 3 merged PRs per watched repo (8 repos), less the 5 on hold in the settings fixture.
  await expect(page.getByText("PRs merged", { exact: true })).toBeVisible();
  await expect(page.locator("footer dd").first()).toHaveText("9");
  // The kill switch, from the recorded decision log: on, with its reason.
  await expect(page.getByRole("banner").getByText("Kill switch ON")).toBeVisible();
  // Fixture mode always says it is showing sample data.
  await expect(page.getByRole("banner").getByText("Demo · sample data, not live")).toBeVisible();
  // Projects on hold: a closed disclosure that opens from the keyboard.
  const onHold = page.getByText("Projects on hold (5)");
  await onHold.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("list", { name: "Projects on hold" })).toContainText("benchmark");
  await expect(page.getByText(/quiet project/)).toHaveCount(0);
  // Settings: read-only (no form, no controls). The mode, today's builds against its cap, and the repos on hold.
  const settings = page.getByRole("region", { name: "Settings · mode and repos" });
  await expect(settings.getByText("Human in the loop: you approve every merge")).toBeVisible();
  await expect(settings.getByText(/\/ 6 mode cap/)).toBeVisible();
  await expect(settings.getByText("On hold (5)")).toBeVisible();
  await expect(settings.getByRole("link", { name: "ops/factory-settings.md" })).toBeVisible();
  await expect(settings.locator("form, input, button, select, textarea")).toHaveCount(0);
  // Fixture data, not the "unavailable" notice: the loop lists its six stages.
  await expect(page.getByRole("list", { name: "Build loop" }).locator("> li")).toHaveCount(6);
  await expect(page.getByText(/unavailable/)).toHaveCount(0);

  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});
