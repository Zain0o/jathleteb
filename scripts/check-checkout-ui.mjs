import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  browserEnvironment,
  assertChromeVersion,
  assertSandboxArguments,
  fixtureOrigin,
} from "./browser-policy.mjs";
import { cataloguePrices } from "../src/data.ts";

// Drives the checkout return states, the paid programme card price and the
// unverified purchase warning against a local production preview with the API
// mocked by fixtures. It never creates accounts, orders or payments.
const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5191",
);
const ORDER_ID = "123e4567-e89b-42d3-a456-426614174000";
const NIL_ORDER_ID = "00000000-0000-0000-0000-000000000000";

const courses = [
  {
    id: "sandbox-programme",
    title: "Sandbox test programme",
    level: "intermediate",
    description: "Rehearsal content for test payments.",
    image: "/images/course-intermediate-court-1280.webp",
    sample: false,
    coaching: false,
    product: "course",
    lesson_count: 12,
  },
  {
    id: "beginner",
    title: "Beginner foundations",
    level: "beginner",
    description: "Sample curriculum.",
    image: "/images/course-beginner-court-1280.webp",
    sample: true,
    coaching: true,
    lesson_count: 4,
  },
  {
    id: "intermediate-5-day-weighted",
    title: "Intermediate 12-week programme · 5 days · Weighted",
    level: "intermediate",
    description: "Twelve weeks of structured training.",
    image: "/images/course-intermediate-court-1280.webp",
    sample: false,
    product: "programme",
  },
  {
    id: "routine-beginner",
    title: "Beginner weekly programme (PDF)",
    level: "beginner",
    description: "A 7-day routine PDF.",
    image: "/images/course-beginner-court-1280.webp",
    sample: false,
    product: "routine",
  },
  {
    id: "customised-plan",
    title: "Customised 7-day plan",
    level: "any",
    description: "A plan built around your answers.",
    image: "/images/course-intermediate-court-1280.webp",
    sample: false,
    product: "customised",
  },
];
const paidCourse = {
  id: ORDER_ID,
  course_id: "sandbox-programme",
  title: "Sandbox test programme",
  product: "course",
  amount: 25000,
  currency: "gbp",
  status: "paid",
  created_at: "2026-12-15T10:00:00.000Z",
};
const pendingCourse = { ...paidCourse, status: "pending", amount: null };
const paidCoaching = {
  id: ORDER_ID,
  plan: "four-week",
  amount: 20000,
  currency: "gbp",
  status: "paid",
  confirmed_at: "2026-12-15T10:01:00.000Z",
  created_at: "2026-12-15T10:00:00.000Z",
  recurring: false,
};
const pendingCoaching = {
  ...paidCoaching,
  status: "pending",
  confirmed_at: null,
};

const user = (verified) => ({
  id: "fixture-student",
  name: "Fixture Student",
  email: "fixture@example.test",
  role: "student",
  verified,
});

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

async function fixturePage({
  signedIn = true,
  verified = true,
  visibleCourses = courses,
  orders = [],
  coachingOrders = [],
  width = 1280,
  height = 900,
  colorScheme = "dark",
  fastTimers = false,
} = {}) {
  const page = await browser.newPage({
    viewport: { width, height },
    serviceWorkers: "block",
    colorScheme,
  });
  const counts = { dashboard: 0, coaching: 0 };
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  if (fastTimers)
    await page.addInitScript(() => {
      const nativeSetInterval = window.setInterval;
      window.setInterval = (callback, delay, ...args) =>
        nativeSetInterval(callback, Math.min(Number(delay) || 0, 100), ...args);
    });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    let data;
    if (url.pathname === "/api/session")
      data = {
        csrf: signedIn ? "fixture-csrf" : null,
        user: signedIn ? user(verified) : null,
      };
    else if (url.pathname === "/api/courses")
      data = { courses: visibleCourses };
    else if (url.pathname === "/api/dashboard") {
      counts.dashboard++;
      data = {
        courses: [],
        workouts: [],
        skills: [],
        checkins: [],
        orders,
      };
    } else if (url.pathname === "/api/coaching") {
      counts.coaching++;
      data = {
        checkout: "not-connected",
        orders: coachingOrders,
        full: false,
        waitlist: false,
      };
    } else if (url.pathname === "/api/retests") data = { retests: [] };
    else if (url.pathname === "/api/support") data = { requests: [] };
    else throw new Error(`Unexpected fixture request: ${url.pathname}`);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  return { page, counts, errors };
}

function courseArticle(page, title) {
  return page
    .locator(".course-catalogue article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function waitForIdle(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}

try {
  // --- #139: every paid card shows its catalogue price above consent --------
  for (const width of [1440, 390]) {
    const { page, errors } = await fixturePage({ width });
    await page.goto(`${origin}/learn/courses`);
    await expect(
      page.getByRole("heading", { name: "FIND YOUR NEXT LEVEL." }),
    ).toBeVisible();
    const expected = [
      ["Sandbox test programme", `£${cataloguePrices.course}`],
      [
        "Intermediate 12-week programme · 5 days · Weighted",
        `£${cataloguePrices.programme}`,
      ],
      ["Beginner weekly programme (PDF)", `£${cataloguePrices.routine}`],
      ["Customised 7-day plan", `£${cataloguePrices.customised}`],
    ];
    for (const [title, price] of expected) {
      const card = courseArticle(page, title);
      await expect(card).toBeVisible();
      await expect(card.locator(".course-price")).toHaveText(price);
      const positions = await card.evaluate((element) => {
        const top = (selector) =>
          element.querySelector(selector)?.getBoundingClientRect().top;
        return {
          price: top(".course-price"),
          consent: top(".purchase-consent"),
          button: top(".academy-button"),
        };
      });
      assert.ok(
        positions.price < positions.consent &&
          positions.price < positions.button,
        `${title} price must appear above the consent box and purchase button`,
      );
    }
    const sample = courseArticle(page, "Beginner foundations");
    await expect(sample.locator(".course-price")).toHaveCount(0);
    await expect(sample).toContainText("free preview");
    assert.deepEqual(errors, []);
    console.log(`PASS catalogue price cards at ${width}px`);
    await page.close();
  }

  // --- #138: unverified buyers see the warning before any click -----------
  for (const width of [1440, 390]) {
    const unverified = await fixturePage({ verified: false, width });
    const { page } = unverified;
    await page.goto(`${origin}/learn/courses`);
    const card = courseArticle(page, "Sandbox test programme");
    await expect(card).toBeVisible();
    const warning = card.locator(".purchase-verification");
    await expect(warning).toBeVisible();
    await expect(warning).toContainText("Verify your email before purchasing");
    await expect(
      warning.getByRole("link", { name: "Go to your account" }),
    ).toHaveAttribute("href", "/learn/account");
    const button = card.getByRole("button", {
      name: "Purchase programme · Sandbox test programme",
    });
    await expect(button).toBeDisabled();
    const warningId = await warning.getAttribute("id");
    assert.ok(warningId);
    assert.ok(
      (await button.getAttribute("aria-describedby"))
        ?.split(/\s+/)
        .includes(warningId),
      "the purchase button must reference the verification reason",
    );
    const tops = await card.evaluate((element) => ({
      warning: element
        .querySelector(".purchase-verification")
        ?.getBoundingClientRect().top,
      consent: element
        .querySelector(".purchase-consent")
        ?.getBoundingClientRect().top,
    }));
    assert.ok(
      tops.warning < tops.consent,
      "warning must appear before consent",
    );
    assert.deepEqual(unverified.errors, []);
    await page.close();

    const verified = await fixturePage({ verified: true, width });
    await verified.page.goto(`${origin}/learn/courses`);
    const verifiedCard = courseArticle(verified.page, "Sandbox test programme");
    await expect(verifiedCard.locator(".purchase-verification")).toHaveCount(0);
    const verifiedButton = verifiedCard.getByRole("button", {
      name: "Purchase programme · Sandbox test programme",
    });
    await expect(verifiedButton).toBeDisabled();
    assert.ok(
      !(await verifiedButton.getAttribute("aria-describedby"))?.includes(
        "verify-",
      ),
    );
    await verifiedCard.getByRole("checkbox").check();
    await expect(verifiedButton).toBeEnabled();
    assert.deepEqual(verified.errors, []);
    console.log(`PASS unverified and verified purchase states at ${width}px`);
    await verified.page.close();
  }

  // --- #140: cancelled checkout notice, query cleared, not replayed --------
  for (const signedIn of [true, false]) {
    for (const width of [1440, 390]) {
      const { page, errors } = await fixturePage({ signedIn, width });
      await page.goto(
        `${origin}/learn/courses?checkout=cancelled&level=beginner#routine-beginner`,
      );
      const notice = page
        .getByRole("status")
        .filter({ hasText: "Checkout cancelled. You haven't been charged." });
      await expect(notice).toBeVisible();
      await expect
        .poll(() => new URL(page.url()).search)
        .toBe("?level=beginner");
      assert.equal(new URL(page.url()).hash, "#routine-beginner");
      await page.reload();
      await expect(
        page.getByText("Checkout cancelled. You haven't been charged."),
      ).toHaveCount(0);
      await expect(
        page.locator('.academy-filters button[aria-pressed="true"]'),
      ).toContainText(/beginner/i);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(
      `PASS cancelled return (${signedIn ? "signed in" : "signed out"})`,
    );
  }

  // --- #141/#148: account return states for courses and coaching -----------
  async function accountCase({
    label,
    search,
    orders = [],
    coachingOrders = [],
    timed,
  }) {
    for (const width of [1440, 390]) {
      const fixture = await fixturePage({
        width,
        orders,
        coachingOrders,
        fastTimers: Boolean(timed),
      });
      const { page, counts } = fixture;
      await page.goto(`${origin}/learn/account${search}`);
      await timed(page, counts);
      await expect
        .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
        .toBe("/learn/account");
      assert.deepEqual(fixture.errors, []);
      await page.close();
    }
    console.log(`PASS ${label} at 1440 and 390px`);
  }

  const statusText = (page) => page.locator(".payment-return");

  await accountCase({
    label: "course paid return",
    search: `?checkout=success&order=${ORDER_ID}`,
    orders: [paidCourse],
    timed: async (page) => {
      const banner = statusText(page);
      await expect(banner).toContainText(
        "Payment confirmed. Sandbox test programme is unlocked.",
      );
      await expect(banner).toHaveClass(/academy-success/);
      await expect(
        banner.getByRole("link", { name: "Open programme" }),
      ).toHaveAttribute("href", "/learn/course/sandbox-programme");
    },
  });

  await accountCase({
    label: "course pending return waits then still confirming",
    search: `?checkout=success&order=${ORDER_ID}`,
    orders: [pendingCourse],
    timed: async (page) => {
      const banner = statusText(page);
      await expect(banner).toContainText(
        "Checkout complete. Waiting for Stripe to confirm your payment.",
      );
      await expect(banner).toContainText("Still confirming your payment.", {
        timeout: 8000,
      });
      await expect(banner).not.toContainText("not confirmed yet");
    },
  });

  await accountCase({
    label: "course unknown order is not found and stops",
    search: `?checkout=success&order=${NIL_ORDER_ID}`,
    orders: [],
    timed: async (page, counts) => {
      const banner = statusText(page);
      await expect(banner).toContainText("Order not found");
      await expect(banner).not.toContainText("Waiting for Stripe");
      await expect(banner).not.toContainText("not confirmed yet");
      await waitForIdle(page);
      const dashboardRequests = counts.dashboard;
      assert.ok(
        dashboardRequests <= 2,
        `expected at most one refresh, saw ${dashboardRequests} dashboard requests`,
      );
      await page.waitForTimeout(200);
      assert.equal(counts.dashboard, dashboardRequests);
    },
  });

  await accountCase({
    label: "course malformed order is not found without refreshing",
    search: "?checkout=success&order=bogus",
    orders: [],
    timed: async (page, counts) => {
      const banner = statusText(page);
      await expect(banner).toContainText("Order not found");
      await expect(banner).not.toContainText("Waiting for Stripe");
      await waitForIdle(page);
      await page.waitForTimeout(200);
      assert.equal(
        counts.dashboard,
        1,
        "a malformed order id must not refresh or poll",
      );
    },
  });

  await accountCase({
    label: "coaching paid return",
    search: `?coaching=confirmation-pending&order=${ORDER_ID}`,
    coachingOrders: [paidCoaching],
    timed: async (page) => {
      const banner = statusText(page);
      await expect(banner).toContainText("Coaching payment confirmed.");
      await expect(banner).toHaveClass(/academy-success/);
      await expect(
        banner.getByRole("link", { name: "Go to check-ins" }),
      ).toHaveAttribute("href", "/learn/checkins");
    },
  });

  await accountCase({
    label: "coaching pending return waits then still confirming",
    search: `?coaching=confirmation-pending&order=${ORDER_ID}`,
    coachingOrders: [pendingCoaching],
    timed: async (page) => {
      const banner = statusText(page);
      await expect(banner).toContainText(
        "Checkout complete. Waiting for Stripe to confirm your payment.",
      );
      await expect(banner).toContainText("Still confirming your payment.", {
        timeout: 8000,
      });
    },
  });

  await accountCase({
    label: "coaching unknown order is not found and stops",
    search: `?coaching=confirmation-pending&order=${NIL_ORDER_ID}`,
    coachingOrders: [],
    timed: async (page, counts) => {
      const banner = statusText(page);
      await expect(banner).toContainText("Order not found");
      await expect(banner).not.toContainText("Waiting for Stripe");
      await expect(banner).not.toContainText("not confirmed yet");
      await waitForIdle(page);
      const coachingRequests = counts.coaching;
      await page.waitForTimeout(200);
      assert.equal(counts.coaching, coachingRequests);
    },
  });

  await accountCase({
    label: "coaching malformed order is not found",
    search: "?coaching=confirmation-pending&order=bogus",
    coachingOrders: [],
    timed: async (page) => {
      const banner = statusText(page);
      await expect(banner).toContainText("Order not found");
      await expect(banner).not.toContainText("Waiting for Stripe");
    },
  });

  // --- Screenshots at 1440/390, light and dark -----------------------------
  if (process.env.SCREENSHOT_DIR) {
    const directory = process.env.SCREENSHOT_DIR;
    for (const colorScheme of ["dark", "light"]) {
      for (const width of [1440, 390]) {
        const suffix = `${width}-${colorScheme}`;
        const verified = await fixturePage({ width, colorScheme });
        await verified.page.goto(`${origin}/learn/courses`);
        const sandbox = courseArticle(verified.page, "Sandbox test programme");
        await expect(sandbox).toBeVisible();
        await sandbox.scrollIntoViewIfNeeded();
        await verified.page.evaluate(() => document.fonts.ready);
        await verified.page.screenshot({
          path: `${directory}/courses-price-${suffix}.png`,
        });
        await verified.page.close();

        const unverified = await fixturePage({
          width,
          colorScheme,
          verified: false,
        });
        await unverified.page.goto(`${origin}/learn/courses`);
        const sandboxUnverified = courseArticle(
          unverified.page,
          "Sandbox test programme",
        );
        await expect(sandboxUnverified).toBeVisible();
        await sandboxUnverified.scrollIntoViewIfNeeded();
        await unverified.page.screenshot({
          path: `${directory}/courses-unverified-${suffix}.png`,
        });
        await unverified.page.close();

        const cancelled = await fixturePage({ width, colorScheme });
        await cancelled.page.goto(
          `${origin}/learn/courses?checkout=cancelled&level=beginner`,
        );
        await expect(
          cancelled.page.getByText(
            "Checkout cancelled. You haven't been charged.",
          ),
        ).toBeVisible();
        await cancelled.page.screenshot({
          path: `${directory}/courses-cancelled-${suffix}.png`,
        });
        await cancelled.page.close();

        const account = await fixturePage({ width, colorScheme });
        await account.page.goto(
          `${origin}/learn/account?checkout=success&order=${NIL_ORDER_ID}`,
        );
        await expect(statusText(account.page)).toContainText("Order not found");
        await account.page.screenshot({
          path: `${directory}/account-order-not-found-${suffix}.png`,
        });
        await account.page.close();
      }
    }
    console.log(`Screenshots saved to ${directory}`);
  }
} finally {
  await browser.close();
}
