import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  browserEnvironment,
  assertChromeVersion,
  assertSandboxArguments,
  fixtureOrigin,
} from "./browser-policy.mjs";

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
    let verified = false;
    const posted = [];
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      let data = {};
      if (url.pathname === "/api/session")
        data = {
          csrf: verified ? "fixture" : null,
          user: verified
            ? {
                id: "fixture",
                role: "student",
                verified: true,
                name: "Student",
                email: "test@example.invalid",
              }
            : null,
        };
      if (url.pathname === "/api/auth/login") {
        verified = true;
        data = {
          csrf: "fixture",
          user: {
            id: "fixture",
            role: "student",
            verified: true,
            name: "Student",
            email: "test@example.invalid",
          },
        };
      }
      if (url.pathname === "/api/courses") data = { courses: [] };
      if (
        url.pathname === "/api/support" &&
        route.request().method() === "POST"
      ) {
        posted.push(route.request().postDataJSON());
        data = { id: "fixture" };
      }
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    await page.goto(origin + "/learn/assistant");
    // Neutral name, no "Josh's assistant".
    await expect(
      page.getByRole("heading", { name: /ASK JATHLETEB/ }),
    ).toBeVisible();
    assert.doesNotMatch(await page.title(), /Josh.s assistant/i);
    // Guide questions: unpaid visitors see the neutral line, never guide text.
    await page.getByLabel("What would you like to know?").fill("pull-up form");
    await page.getByRole("button", { name: "Find an answer" }).click();
    await expect(
      page.getByText(/covered in the programme guides/),
    ).toBeVisible();
    assert.doesNotMatch(await page.content(), /overhand grip/);
    // Zero reps: Beginner with assisted or negative reps, no handoff wording.
    await page
      .getByLabel("What would you like to know?")
      .fill("I can't do a pull-up yet");
    await page.getByRole("button", { name: "Find an answer" }).click();
    await expect(
      page.getByText(/start in Beginner, using assisted or negative reps/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Which package suits me?" }).click();
    await page
      .getByRole("button", { name: "I want a personalised PDF" })
      .click();
    await expect(page.getByText(/Josh builds a 7-day split/)).toBeVisible();
    assert.equal(posted.length, 0);

    await page
      .getByLabel("What would you like to know?")
      .fill("Can I change my plan?");
    await page.getByRole("button", { name: "Find an answer" }).click();
    await expect(
      page.getByText(
        /Send this question below and you.ll hear back within 48 hours/,
      ),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Sign in to send this question" })
      .click();
    await page.getByLabel("Email").fill("test@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("fixture-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(origin + "/learn/assistant");
    await expect(
      page.getByRole("heading", { name: "Can I change my plan?" }),
    ).toBeVisible();

    assert.equal(posted.length, 0);
    await page
      .getByRole("button", { name: "Send this question to Josh" })
      .click();
    await expect(
      page.getByRole("link", { name: "Read his reply in your account" }),
    ).toBeVisible();
    assert.equal(posted.length, 1);
    assert.equal(posted[0].source, "assistant");
    assert.equal(posted[0].message, "Can I change my plan?");
    await page.goto(origin + "/learn/demo/assistant");
    await page.getByRole("button", { name: "Can I try it free?" }).click();
    await expect(
      page.getByRole("link", { name: "Open the free trial" }),
    ).toHaveAttribute("href", "/learn/demo/trial");
    await expect(
      page.getByRole("button", { name: "Send this question to Josh" }),
    ).toHaveCount(0);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.close();
    console.log("Assistant passed at " + width + "px.");
  }
} finally {
  await browser.close();
}
