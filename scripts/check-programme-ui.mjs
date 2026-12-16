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

  const routineTitles = {
    beginner: "Beginner weekly programme (PDF)",
    intermediate: "Intermediate weekly programme (PDF)",
    advanced: "Advanced weekly programme (PDF)",
  };
  const routineCourse = (level) => ({
    id: `routine-${level}`,
    title: routineTitles[level],
    level,
    description: "Fixture PDF",
    image: "/images/training-bars.webp",
    sample: false,
    product: "routine",
  });
  const customisedCourse = {
    id: "customised-plan",
    title: "Customised 7-day plan",
    level: "any",
    description: "Fixture plan",
    image: "/images/training-bars.webp",
    sample: false,
    product: "customised",
  };
  const levels = ["beginner", "intermediate", "advanced"];
  const publishedCatalogue = [
    course,
    ...levels.map(routineCourse),
    customisedCourse,
  ];
  const unpublishedCatalogue = [course];

  async function openFixture(signedIn, courses) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      serviceWorkers: "block",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      let response = {};
      if (url.pathname === "/api/session")
        response = signedIn
          ? {
              csrf: "fixture",
              user: {
                id: "student",
                name: "Fixture",
                email: "fixture@example.test",
                verified: true,
                role: "student",
              },
            }
          : { user: null, csrf: null };
      if (url.pathname === "/api/courses") response = { courses };
      if (url.pathname === "/api/dashboard")
        response = {
          courses: [],
          workouts: [],
          skills: [],
          checkins: [],
          orders: [],
        };
      if (url.pathname === "/api/coaching")
        response = { checkout: "not-connected", orders: [] };
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(response),
      });
    });
    return { page, errors };
  }

  for (const signedIn of [false, true]) {
    for (const isPublished of [false, true]) {
      const label = `${signedIn ? "signed in" : "signed out"}, ${isPublished ? "published" : "unpublished"}`;
      const { page, errors } = await openFixture(
        signedIn,
        isPublished ? publishedCatalogue : unpublishedCatalogue,
      );
      try {
        const coursesResponse = page.waitForResponse(
          (response) => new URL(response.url()).pathname === "/api/courses",
        );
        await page.goto(origin);
        await (await coursesResponse).finished();
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        if (isPublished) {
          for (const level of levels) {
            if (level !== "beginner")
              await page
                .getByRole("tab", { name: new RegExp(level, "i") })
                .click();
            await expect(
              page.getByRole("link", { name: "Buy the PDF", exact: true }),
            ).toHaveAttribute(
              "href",
              `/learn/courses?level=${level}#routine-${level}`,
            );
            await expect(
              page.getByRole("link", {
                name: "Buy a customised plan",
                exact: true,
              }),
            ).toHaveAttribute("href", "/learn/courses#customised-plan");
            await expect(page.locator(".offer-pdf .price")).toHaveText(
              /From £25/,
            );
            await expect(page.locator(".offer-customised .price")).toHaveText(
              /£50/,
            );
          }
          for (const level of levels) {
            await page.goto(
              `${origin}/learn/courses?level=${level}#routine-${level}`,
            );
            await expect(
              page.getByRole("heading", { name: routineTitles[level] }),
            ).toBeFocused();
          }
          await page.goto(`${origin}/learn/courses#customised-plan`);
          await expect(
            page.getByRole("heading", { name: customisedCourse.title }),
          ).toBeFocused();
        } else {
          await expect(
            page.getByRole("link", { name: "Buy the PDF", exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByRole("link", {
              name: "Buy a customised plan",
              exact: true,
            }),
          ).toHaveCount(0);
          await expect(
            page.locator('a[href^="/learn/courses"][href*="#routine-"]'),
          ).toHaveCount(0);
          await expect(
            page.locator('a[href="/learn/courses#customised-plan"]'),
          ).toHaveCount(0);
          await expect(page.locator(".offer-pdf .price")).toHaveCount(0);
          await expect(page.locator(".offer-customised .price")).toHaveCount(0);
          await expect(page.getByText(/From £25/)).toHaveCount(0);
          await expect(page.getByText(/£50(?!\d)/)).toHaveCount(0);
          await expect(page.getByText("Not on sale yet").first()).toBeVisible();
          await page.goto(
            `${origin}/learn/courses?level=beginner#routine-beginner`,
          );
          const routineNotice = page.locator("#routine-beginner");
          await expect(routineNotice).toContainText(
            "This PDF is not on sale yet",
          );
          await expect(routineNotice).toBeFocused();
          await expect(routineNotice).toHaveAttribute("role", "status");
          await page.goto(`${origin}/learn/courses#customised-plan`);
          const customNotice = page.locator("#customised-plan");
          await expect(customNotice).toContainText(
            "The customised plan is not on sale yet",
          );
          await expect(customNotice).toBeFocused();
          await expect(customNotice).toHaveAttribute("role", "status");
        }
        assert.deepEqual(errors, []);
        console.log(`Home product links passed (${label}).`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
