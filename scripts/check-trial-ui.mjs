import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  browserEnvironment,
  assertChromeVersion,
  assertSandboxArguments,
  fixtureOrigin,
} from "./browser-policy.mjs";
import { trialProgramme } from "../server/trial.mjs";

// Drives the public free trial against a local frontend. The API is mocked
// with the real server-side trial builder, so locked content is genuinely absent.
const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5191",
);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-automation"],
  chromiumSandbox: true,
  headless: true,
  env: browserEnvironment(),
});
assertChromeVersion(browser.version());
const session = await browser.newBrowserCDPSession();
try {
  const { arguments: args } = await session.send(
    "Browser.getBrowserCommandLine",
  );
  assertSandboxArguments(args);
} finally {
  await session.detach();
}
try {
  for (const width of [393, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      serviceWorkers: "block",
    });
    const requested = [];
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      let response = {};
      if (url.pathname === "/api/session")
        response = { csrf: "fixture", user: null };
      if (url.pathname === "/api/courses") response = { courses: [] };
      const trial = /^\/api\/programmes\/([a-z0-9-]+)\/trial$/.exec(
        url.pathname,
      );
      if (trial) {
        requested.push(trial[1]);
        response = { programme: trialProgramme(trial[1]) };
      }
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(response),
      });
    });
    await page.goto(`${origin}/learn/trial`);
    await expect(
      page.getByText(/Free trial · Most of this programme is locked/),
    ).toBeVisible();
    await expect(page.getByLabel("Week", { exact: true })).toHaveValue("1");
    // An unlocked exercise opens with its video area.
    await page
      .getByRole("button", { name: /^Pull-ups/ })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: "Pull-ups", level: 2 }),
    ).toBeVisible();
    await expect(page.getByText("Technique video coming soon")).toBeVisible();
    // The open examples exist in week 1 only; week 2 is fully locked.
    await page.getByLabel("Week", { exact: true }).selectOption("2");
    await expect(page.getByRole("button", { name: /^Pull-ups/ })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: /^Locked exercise/ }).first(),
    ).toBeVisible();
    await page.getByLabel("Week", { exact: true }).selectOption("1");
    // A locked exercise says to purchase, and shows only placeholders.
    await page
      .getByRole("button", { name: /^Locked exercise \d+, purchase to see$/ })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: "Purchase to see" }),
    ).toBeVisible();
    await expect(page.locator("#programme-exercise-title")).toHaveText("XXX");
    // The check-in area accepts typing but never sends.
    await page.getByLabel("Try it").fill("Can I swap dips for bench dips?");
    await expect(
      page.getByRole("button", {
        name: "Sending is available with the programme",
      }),
    ).toBeDisabled();
    await expect(
      page.getByText(/The 12-week programme is a complete plan/),
    ).toBeVisible();
    // Choosing another programme loads that trial; beginner stays bodyweight only.
    await page.getByLabel("Level").selectOption("advanced");
    await page.getByLabel("Days a week").selectOption("5");
    await page.getByLabel("Version").selectOption("weighted");
    await expect.poll(() => requested.at(-1)).toBe("advanced-5-day-weighted");
    await page.getByLabel("Level").selectOption("beginner");
    await expect.poll(() => requested.at(-1)).toBe("beginner-5-day-bodyweight");
    await expect(page.getByLabel("Version")).toBeDisabled();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({
        path: `${process.env.SCREENSHOT_DIR}/trial-${width}.png`,
      });
    await page.close();
    console.log(`Free trial passed at ${width}px.`);
  }
} finally {
  await browser.close();
}
