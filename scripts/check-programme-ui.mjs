import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import {
  browserEnvironment,
  assertChromeVersion,
  assertSandboxArguments,
  fixtureOrigin,
} from "./browser-policy.mjs";

// Drives the 12-week programme view against a local frontend with the API
// mocked by the real imported programme content.
const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5191",
);
const key = "intermediate-5-day-weighted";
const { source: _source, ...programme } = JSON.parse(
  readFileSync(new URL(`../server/programmes/${key}.json`, import.meta.url)),
);
const course = {
  id: key,
  title: "Intermediate 12-week programme · 5 days · Weighted",
  level: "intermediate",
  description: "Fixture",
  image: "/images/course-intermediate-court-1280.webp",
  sample: false,
};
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
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      let response = {};
      if (url.pathname === "/api/session")
        response = {
          csrf: "fixture",
          user: {
            id: "student",
            name: "Fixture",
            email: "fixture@example.test",
            verified: true,
            role: "student",
          },
        };
      if (url.pathname === "/api/courses") response = { courses: [course] };
      if (url.pathname === "/api/dashboard")
        response = {
          courses: [],
          workouts: [],
          skills: [],
          checkins: [],
          orders: [],
        };
      if (url.pathname === `/api/courses/${key}`)
        response = {
          course,
          programme,
          lessons: [],
          progressRevision: 0,
        };
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(response),
      });
    });
    await page.goto(`${origin}/learn/course/${key}`);
    const week = page.getByLabel("Week", { exact: true });
    await expect(week).toHaveValue("1");
    await expect(
      page.getByRole("heading", { name: "Monday · Push and pull" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Pull-ups 8–10 sets × 7–8 reps/ }),
    ).toBeVisible();
    // Week 3 is inside the repeated weeks 1–5 block.
    await week.selectOption("3");
    await expect(page.locator(".programme-phase strong")).toHaveText(
      "Weeks 1–5",
    );
    await week.selectOption("6");
    await expect(page.locator(".programme-phase strong")).toHaveText("Week 6");
    await page.getByRole("button", { name: /^Friday/ }).click();
    await expect(
      page.getByRole("heading", { name: /^Friday · Max test/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Max pull-ups test/ }).click();
    const detail = page.getByRole("heading", {
      name: "Max pull-ups test",
      level: 2,
    });
    await expect(detail).toBeVisible();
    await expect(page.getByText("Technique video coming soon")).toBeVisible();
    // The address keeps the place so a refresh reopens the same exercise.
    await page.reload();
    await expect(detail).toBeVisible();
    await expect(week).toHaveValue("6");
    await page.getByRole("button", { name: /^Next: Max dips test/ }).click();
    await expect(
      page.getByRole("heading", { name: "Max dips test", level: 2 }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Back to Friday", exact: true })
      .click();
    await expect(page.getByText("Technique video coming soon")).toHaveCount(0);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: `${process.env.SCREENSHOT_DIR ?? "/tmp"}/programme-${width}.png`,
      fullPage: false,
    });
    await page.close();
    console.log(`Programme view passed at ${width}px.`);
  }
} finally {
  await browser.close();
}
