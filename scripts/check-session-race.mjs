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
    for (const action of ["login", "register"]) {
      const page = await browser.newPage({
        viewport: { width: 393, height: 852 },
        serviceWorkers: "block",
      });
      await page.context().route("**/*", async (route) => {
        if (new URL(route.request().url()).origin !== origin)
          return route.abort("blockedbyclient");
        // route.continue() can follow redirects without routing the new URL.
        // This fixture needs no redirects: reject them before they are followed.
        const response = await route.fetch({ maxRedirects: 0 });
        if (response.status() >= 300 && response.status() < 400)
          return route.abort("blockedbyclient");
        return route.fulfill({ response });
      });
      await page.context().routeWebSocket(/.*/, (route) => route.close());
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
        await page
          .getByLabel("Password", { exact: true })
          .fill("Private local fixture password!");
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
  } finally {
    await browser.close();
  }
}
