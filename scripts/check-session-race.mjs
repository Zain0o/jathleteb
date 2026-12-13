import assert from "node:assert/strict";
import { chromium, webkit, expect } from "@playwright/test";
import {
  assertChromeVersion,
  assertSandboxArguments,
  browserEnvironment,
  fixtureOrigin,
} from "./browser-policy.mjs";

const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5173",
);
async function restrictFixture(page) {
  await page.context().route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== origin)
      return route.abort("blockedbyclient");
    try {
      const response = await route.fetch({ maxRedirects: 0 });
      if (response.status() >= 300 && response.status() < 400)
        return route.abort("blockedbyclient");
      return await route.fulfill({ response });
    } catch (error) {
      // Reloading or closing a page cancels its in-flight requests and
      // disposes their fetched responses. Nothing is waiting for those, and a
      // request the app does need still fails the assertions that follow.
      if (!page.isClosed() && !/disposed/i.test(error.message)) throw error;
    }
  });
  await page.context().routeWebSocket(/.*/, (route) => route.close());
}
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({
    ...(engine === chromium
      ? {
          channel: "chrome",
          args: ["--enable-automation"],
          // Playwright's Chromium sandbox defaults to off. Keep browser
          // content inside Chromium's OS sandbox during local QA.
          chromiumSandbox: true,
        }
      : {}),
    headless: true,
    env: browserEnvironment(),
  });
  try {
    if (engine === chromium) {
      // Check before loading application content. Never fall back to the older
      // bundled Chromium if Chrome is absent, outdated, or fails to launch.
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
    }
    console.log(
      `Browser QA: ${engine === chromium ? "installed Chrome" : "WebKit"} ${browser.version()}`,
    );
    const demoPage = await browser.newPage({
      viewport: { width: 393, height: 852 },
      serviceWorkers: "block",
    });
    await restrictFixture(demoPage);
    let releaseDemoSession;
    const demoSession = new Promise((resolve) => {
      releaseDemoSession = resolve;
    });
    const demoErrors = [];
    const demoWrites = [];
    demoPage.on("pageerror", (error) => demoErrors.push(error.message));
    await demoPage.route("**/api/**", async (route) => {
      const request = route.request();
      if (request.method() !== "GET") demoWrites.push(request.url());
      if (new URL(request.url()).pathname === "/api/session") {
        await demoSession;
        return route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({ user: null, csrf: null }),
        });
      }
      return route.abort("failed");
    });
    try {
      await demoPage.goto(`${origin}/learn/demo`);
      await expect(
        demoPage.getByRole("heading", { name: "MAKE EVERY REP COUNT." }),
      ).toBeVisible();
      await demoPage.evaluate(() => document.fonts.ready);
      const start = demoPage.locator(".continue-course .academy-button");
      const bounds = await start.boundingBox();
      const navigation = await demoPage
        .locator(".workspace-mobile-nav")
        .boundingBox();
      assert.ok(
        bounds &&
          navigation &&
          bounds.y >= 0 &&
          bounds.y + bounds.height <= navigation.y,
        "The first lesson action must be visible above the mobile navigation",
      );
      await demoPage.getByRole("link", { name: /Start learning/ }).click();
      await demoPage
        .getByRole("button", { name: "Continue", exact: true })
        .click();
      await expect(
        demoPage.getByRole("heading", { name: "The push-up." }),
      ).toBeVisible();
      // Use normal in-app navigation so the temporary sample state survives.
      await demoPage
        .getByRole("link", { name: "Workout log", exact: true })
        .click();
      await demoPage
        .getByLabel("Session name", { exact: true })
        .fill("Showcase session");
      await demoPage.getByLabel("Exercise 1", { exact: true }).fill("Rows");
      await demoPage
        .getByRole("button", { name: "Save workout", exact: true })
        .click();
      await expect(
        demoPage.getByRole("heading", { name: "Showcase session" }),
      ).toBeVisible();
      releaseDemoSession();
      await demoPage.waitForLoadState("networkidle");
      await expect(
        demoPage.getByRole("heading", { name: "Showcase session" }),
      ).toBeVisible();
      assert.deepEqual(
        demoWrites,
        [],
        "Sample interactions must not write to the API",
      );
      assert.deepEqual(demoErrors, []);
      await demoPage.reload();
      await expect(
        demoPage.getByText(
          "No sessions yet. Your first workout is the starting point.",
        ),
      ).toBeVisible();
      await demoPage
        .getByRole("link", { name: "Create an account", exact: true })
        .click();
      await expect(
        demoPage.getByRole("heading", { name: "YOUR NEXT REP STARTS HERE." }),
      ).toBeVisible();
      console.log(
        `PASS ${engine.name()} sample: usable with a pending session; local changes survive its reply and reset on reload`,
      );
    } finally {
      releaseDemoSession();
      await demoPage.close();
    }
    const catalogue = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
    });
    let releaseCatalogue;
    const pendingCatalogue = new Promise((resolve) => {
      releaseCatalogue = resolve;
    });
    try {
      await restrictFixture(catalogue);
      await catalogue.route("**/api/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/session")
          return route.fulfill({ json: { user: null, csrf: null } });
        if (path === "/api/courses") {
          await pendingCatalogue;
          return route.fulfill({
            json: {
              courses: ["beginner", "advanced", "any"].map((level) => ({
                id: level,
                title: level,
                level,
                sample: true,
                image: "/images/athlete.webp",
              })),
            },
          });
        }
        return route.abort();
      });
      await catalogue.goto(
        origin + "/learn/courses?level=beginner#customised-plan",
      );
      const unavailable = catalogue.locator("#customised-plan");
      await expect(
        catalogue.getByRole("status", { name: "Loading programmes…" }),
      ).toBeVisible();
      await expect(unavailable).toHaveCount(0);
      releaseCatalogue();
      await expect(unavailable).toContainText(
        "The customised plan is unavailable",
      );
      await expect(unavailable).toBeFocused();
      await expect(
        catalogue.getByRole("button", {
          name: "Create an account to preview · beginner",
          exact: true,
        }),
      ).toBeVisible();
      await expect(catalogue.locator(".course-catalogue article")).toHaveCount(
        2,
      );
      await expect(catalogue.locator("h1")).toHaveCount(1);
      const filters = catalogue.getByRole("group", {
        name: "Filter programmes",
      });
      for (const [level, count] of [
        ["Beginner", 2],
        ["Intermediate", 1],
        ["Advanced", 2],
        ["All programmes", 3],
      ]) {
        const filter = filters.getByRole("button", {
          name: new RegExp(`^${level}$`, "i"),
        });
        await filter.click();
        await expect(filter.locator("small")).toHaveText(String(count));
        await expect(
          catalogue.locator(".course-catalogue article"),
        ).toHaveCount(count);
      }
      console.log(
        `PASS ${engine.name()} guest catalogue: loading, unavailable product focus, accessible titles and level counts`,
      );
    } finally {
      releaseCatalogue();
      await catalogue.close();
    }
    for (const action of ["login", "register"]) {
      const page = await browser.newPage({
        viewport: { width: 393, height: 852 },
        serviceWorkers: "block",
      });
      await restrictFixture(page);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let release;
      let releaseProfile;
      let profileStarted;
      const profileRequest = new Promise((resolve) => {
        profileStarted = resolve;
      });
      const profileGate = new Promise((resolve) => {
        releaseProfile = resolve;
      });
      const snapshot = new Promise((resolve) => {
        release = resolve;
      });
      await page.route("**/api/**", async (route) => {
        if (new URL(route.request().url()).origin !== origin)
          return route.abort("blockedbyclient");
        const path = new URL(route.request().url()).pathname;
        let data;
        if (path === "/api/session") {
          await snapshot;
          data = { user: null, csrf: null };
        } else if (path === `/api/auth/${action}`) {
          data = {
            user: {
              id: "fixture",
              name: "Session QA",
              email: "qa@example.invalid",
              role: "student",
              verified: true,
            },
            csrf: "fixture-csrf",
          };
        } else if (path === "/api/profile") {
          profileStarted();
          await profileGate;
          data = {
            user: {
              id: "fixture",
              name: "Late profile",
              email: "qa@example.invalid",
              role: "student",
              verified: true,
            },
          };
        } else if (path === "/api/auth/logout") data = { ok: true };
        else if (path === "/api/courses") data = { courses: [] };
        else if (path === "/api/retests") data = { retests: [] };
        else if (path === "/api/support") data = { requests: [] };
        else if (path === "/api/coaching")
          data = { checkout: "not-connected", orders: [] };
        else if (path === "/api/dashboard")
          data = {
            courses: [],
            workouts: [],
            skills: [],
            checkins: [],
            orders: [],
          };
        else throw new Error(`Unexpected fixture request: ${path}`);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(data),
        });
      });
      try {
        await page.goto(`${origin}/learn/${action}`);
        if (action === "register")
          await page
            .getByLabel("Your name", { exact: true })
            .fill("Session QA");
        await page
          .getByLabel("Email address", { exact: true })
          .fill("qa@example.invalid");
        const password = page.getByLabel("Password", { exact: true });
        await password.fill("Private local fixture password!");
        await page.getByRole("button", { name: "Show password" }).click();
        await expect(password).toHaveAttribute("type", "text");
        await page.getByRole("button", { name: "Hide password" }).click();
        await expect(password).toHaveAttribute("type", "password");
        await expect(password).toHaveValue("Private local fixture password!");
        await page
          .getByRole("button", {
            name: action === "login" ? "Sign in" : "Create account",
            exact: true,
          })
          .click();
        await expect(
          page.getByRole("heading", { name: "MAKE EVERY REP COUNT." }),
        ).toBeVisible();
        const response = page.waitForResponse(
          (r) => new URL(r.url()).pathname === "/api/session",
        );
        release();
        await (await response).finished();
        // Give React the late response, then check the newer identity survived.
        await page.waitForTimeout(300);
        await expect(
          page.getByRole("button", { name: "Sign out", exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "YOUR TRAINING. YOUR SPACE." }),
        ).toHaveCount(0);
        assert.deepEqual(errors, []);
        console.log(
          `PASS ${engine.name()} ${action}: late anonymous session cannot overwrite new sign-in`,
        );
        await page.setViewportSize({ width: 1280, height: 900 });
        await page
          .getByRole("navigation", { name: "Learning navigation" })
          .getByRole("link", { name: "Account", exact: true })
          .click();
        await page.getByLabel("Name", { exact: true }).fill("Late profile");
        await page
          .getByRole("button", { name: "Save profile", exact: true })
          .click();
        await profileRequest;
        await page
          .getByRole("button", { name: "Sign out", exact: true })
          .click();
        await expect(
          page.getByRole("heading", { name: "WELCOME BACK." }),
        ).toBeVisible();
        const lateProfile = page.waitForResponse(
          (r) => new URL(r.url()).pathname === "/api/profile",
        );
        releaseProfile();
        await (await lateProfile).finished();
        await page.waitForTimeout(300);
        await page.goBack();
        await expect(
          page.getByRole("heading", { name: "YOUR TRAINING. YOUR SPACE." }),
        ).toBeVisible();
        await page
          .getByRole("link", {
            name: "Explore sample workspace",
            exact: true,
          })
          .click();
        await expect(
          page.getByRole("button", { name: "Sign out", exact: true }),
        ).toHaveCount(0);
        console.log(
          `PASS ${engine.name()} ${action}: delayed profile cannot restore signed-out identity`,
        );
        const skip = page.getByRole("link", {
          name: "Skip to learning content",
          exact: true,
        });
        await skip.focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#academy-main")).toBeFocused();
        await page.waitForLoadState("networkidle");
        console.log(
          `PASS ${engine.name()} ${action}: keyboard skip link focuses learning content`,
        );
        assert.deepEqual(errors, []);
      } finally {
        release();
        releaseProfile();
        await page.close();
      }
    }
    const verificationPage = await browser.newPage({
      viewport: { width: 393, height: 852 },
      serviceWorkers: "block",
    });
    await restrictFixture(verificationPage);
    let verifiedElsewhere = false,
      sessionReads = 0,
      verificationSends = 0,
      coachId = "coach-fixture",
      rejectSend = false,
      sendGate = Promise.resolve();
    const verificationErrors = [];
    verificationPage.on("pageerror", (error) =>
      verificationErrors.push(error.message),
    );
    await verificationPage.route("**/api/**", async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname;
      if (url.origin !== origin) return route.abort("blockedbyclient");
      let data;
      if (path === "/api/session") {
        sessionReads++;
        data = {
          user: {
            id: coachId,
            name: "Coach",
            email: "coach@example.invalid",
            role: "coach",
            verified: verifiedElsewhere,
            mfa: { required: true, enabled: false, verified: false },
          },
          csrf: "fixture-csrf",
        };
      } else if (path === "/api/courses") data = { courses: [] };
      else if (path === "/api/auth/resend") {
        verificationSends++;
        await sendGate;
        if (rejectSend) {
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ error: "Deliberate email fixture failure" }),
          });
          return;
        }
        data = { message: "A new verification link has been sent." };
      } else
        throw new Error(`Unexpected verification fixture request: ${path}`);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    try {
      await verificationPage.goto(`${origin}/learn/security`);
      await expect(
        verificationPage.getByRole("heading", {
          name: "VERIFY YOUR EMAIL FIRST.",
        }),
      ).toBeVisible();
      await expect(
        verificationPage.getByText(/We’ve sent a verification link/),
      ).toBeVisible();
      assert.equal(verificationSends, 1);
      await verificationPage.reload();
      await expect(
        verificationPage.getByText(/We’ve sent a verification link/),
      ).toBeVisible();
      assert.equal(
        verificationSends,
        1,
        "Reload must reuse the already-sent verification link",
      );
      // Verification in another tab leaves this tab's React state unchanged.
      verifiedElsewhere = true;
      await verificationPage
        .getByRole("button", { name: "I’ve verified my email" })
        .click();
      await expect(
        verificationPage.getByRole("heading", {
          name: "PROTECT YOUR COACH ACCOUNT.",
        }),
      ).toBeVisible();
      assert.ok(sessionReads >= 2);
      await verificationPage.waitForLoadState("networkidle");
      assert.deepEqual(verificationErrors, []);
      console.log(
        `PASS ${engine.name()} coach verification: refresh reloads the server-verified state`,
      );
      coachId = "coach-retry-fixture";
      verifiedElsewhere = false;
      verificationSends = 0;
      let releaseSend;
      sendGate = new Promise((resolve) => {
        releaseSend = resolve;
      });
      rejectSend = true;
      try {
        await verificationPage.goto(`${origin}/learn/security`);
        await expect(
          verificationPage.getByText(/Sending a verification link/),
        ).toBeVisible();
        await expect(
          verificationPage.getByText(/We’ve sent a verification link/),
        ).toHaveCount(0);
        assert.equal(
          verificationSends,
          1,
          "Strict Mode must share an unfinished send",
        );
      } finally {
        releaseSend();
      }
      await expect(
        verificationPage.getByText(/We couldn’t send the verification link/),
      ).toBeVisible();
      assert.equal(
        await verificationPage.evaluate(
          (id) => sessionStorage.getItem(`jathleteb:verification-sent:${id}`),
          coachId,
        ),
        null,
      );
      rejectSend = false;
      await verificationPage
        .getByRole("button", { name: "Send the link", exact: true })
        .click();
      await expect(
        verificationPage.getByText(/We’ve sent a verification link/),
      ).toBeVisible();
      assert.equal(verificationSends, 2);
      console.log(
        `PASS ${engine.name()} coach verification: unfinished and failed sends never claim success; retry works`,
      );
      coachId = "coach-storage-fixture";
      verificationSends = 0;
      await verificationPage.addInitScript(() => {
        Storage.prototype.getItem = () => {
          throw new Error("Fixture storage blocked");
        };
        Storage.prototype.setItem = () => {
          throw new Error("Fixture storage blocked");
        };
      });
      await verificationPage.goto(`${origin}/learn/security`);
      await expect(
        verificationPage.getByText(/We’ve sent a verification link/),
      ).toBeVisible();
      assert.equal(
        verificationSends,
        1,
        "Blocked storage must not duplicate Strict Mode sends",
      );
      await verificationPage
        .getByRole("link", { name: "Sign in again", exact: true })
        .click();
      await expect(
        verificationPage.getByRole("heading", { name: "WELCOME BACK." }),
      ).toBeVisible();
      await verificationPage.goBack();
      await expect(
        verificationPage.getByText(/We’ve sent a verification link/),
      ).toBeVisible();
      assert.equal(
        verificationSends,
        1,
        "Remount must reuse the memory cache when storage is blocked",
      );
      await verificationPage.waitForLoadState("networkidle");
      assert.deepEqual(verificationErrors, []);
      console.log(
        `PASS ${engine.name()} coach verification: automatic send remains deduplicated without browser storage`,
      );
    } finally {
      await verificationPage.close();
    }
  } finally {
    await browser.close();
  }
}
