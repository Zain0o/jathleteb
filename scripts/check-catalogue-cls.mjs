import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  browserEnvironment,
  assertChromeVersion,
  assertSandboxArguments,
  fixtureOrigin,
} from "./browser-policy.mjs";

// Drives the learning catalogue against a local frontend with delayed API
// fixtures. The loading skeleton must reserve the loaded card height, and the
// browser's layout-shift score must stay at or below 0.1 on /learn/courses.
const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5191",
);
const courses = [
  ["beginner", "Beginner foundations"],
  ["intermediate", "Build your strength"],
  ["advanced", "Own your bodyweight"],
].map(([level, title]) => ({
  id: level,
  title,
  level,
  description:
    "Sample curriculum for exploring the JATHLETEB platform. Final training instruction, videos and PDFs will be supplied and approved by Josh.",
  image: `/images/course-${level}-court-1280.webp`,
  sample: true,
  coaching: true,
  product: "course",
  lesson_count: 4,
  enrolled: false,
  programme: null,
}));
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
  for (const path of ["/learn/courses", "/learn"]) {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        serviceWorkers: "block",
      });
      await page.addInitScript(() => {
        window.catalogueCls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            if (!entry.hadRecentInput) window.catalogueCls += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      let releaseCourses;
      const coursesPending = new Promise((resolve) => {
        releaseCourses = resolve;
      });
      let releaseSession;
      const sessionPending = new Promise((resolve) => {
        releaseSession = resolve;
      });
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        if (url.pathname === "/api/session") {
          await sessionPending;
          return route.fulfill({ json: { csrf: "fixture", user: null } });
        }
        if (url.pathname === "/api/courses") {
          await coursesPending;
          return route.fulfill({ json: { courses } });
        }
        return route.abort();
      });
      try {
        await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
        setTimeout(releaseSession, 200);
        const catalogue = page.locator(".course-catalogue");
        await expect(
          page.getByRole("status", { name: "Loading programmes…" }),
        ).toBeVisible();
        const loading = await catalogue.evaluate((element) => ({
          minHeight: parseFloat(getComputedStyle(element).minHeight),
          height: element.getBoundingClientRect().height,
        }));
        assert.ok(
          loading.minHeight >= 400,
          `${path} at ${width}px must reserve catalogue height while loading (min-height ${loading.minHeight}px)`,
        );
        releaseCourses();
        await expect(page.locator(".course-catalogue article")).toHaveCount(
          courses.length,
        );
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(100);
        const after = await catalogue.evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          cls: window.catalogueCls,
        }));
        assert.ok(
          Math.abs(after.height - loading.height) <= 1,
          `${path} at ${width}px catalogue height changed from ${loading.height}px to ${after.height}px`,
        );
        assert.ok(
          after.cls <= 0.1,
          `${path} at ${width}px CLS ${after.cls.toFixed(3)} exceeds 0.1`,
        );
        console.log(
          `PASS ${path} ${width}px: CLS ${after.cls.toFixed(3)}, loading min-height ${loading.minHeight}px`,
        );
      } finally {
        releaseSession();
        releaseCourses();
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
