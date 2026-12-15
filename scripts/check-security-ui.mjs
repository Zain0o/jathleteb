import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, webkit, expect } from "@playwright/test";
import {
  assertChromeVersion,
  assertSandboxArguments,
  browserEnvironment,
  fixtureOrigin,
} from "./browser-policy.mjs";

const origin = fixtureOrigin(
  process.env.BROWSER_TEST_ORIGIN ?? "http://127.0.0.1:5191",
);
const screenshotDirectory = process.env.SCREENSHOT_DIR;
if (screenshotDirectory) mkdirSync(screenshotDirectory, { recursive: true });
const screenshot = async (page, name) => {
  if (screenshotDirectory)
    await page.screenshot({
      path: path.join(screenshotDirectory, `${name}.png`),
    });
};

const coach = {
  id: "coach-mfa-fixture",
  name: "Coach",
  email: "coach@example.invalid",
  role: "coach",
  verified: true,
  mfa: { required: true, enabled: true, verified: false },
};

async function fixturePage(browser, user, handler) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.context().route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== origin)
      return route.abort("blockedbyclient");
    const response = await route.fetch({ maxRedirects: 0 });
    if (response.status() >= 300 && response.status() < 400)
      return route.abort("blockedbyclient");
    return route.fulfill({ response });
  });
  await page.context().routeWebSocket(/.*/, (route) => route.close());
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort("blockedbyclient");
    let status = 200,
      data;
    if (url.pathname === "/api/session")
      data = { user, csrf: user ? "fixture-csrf" : null };
    else if (handler) {
      const result = await handler(url.pathname, route.request());
      if (result && typeof result === "object" && "status" in result) {
        status = result.status;
        data = result.body;
      } else if (result !== undefined) data = result;
    }
    if (data === undefined) {
      if (url.pathname === "/api/courses") data = { courses: [] };
      else if (url.pathname === "/api/dashboard")
        data = { courses: [], workouts: [], skills: [], checkins: [] };
      else throw new Error(`Unexpected fixture request: ${url.pathname}`);
    }
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  return { page, errors };
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function dispatchPaste(input, text) {
  await input.evaluate((element, value) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { getData: () => value },
    });
    element.dispatchEvent(event);
  }, text);
}

async function checkCodeInput(browser, label) {
  const submitted = [];
  let gate = Promise.resolve();
  const { page, errors } = await fixturePage(
    browser,
    coach,
    async (urlPath, request) => {
      if (urlPath === "/api/auth/mfa/verify" && request.method() === "POST") {
        submitted.push(request.postDataJSON());
        await gate;
        return {
          status: 401,
          body: { error: "That code did not match." },
        };
      }
    },
  );
  try {
    await page.goto(`${origin}/learn/security`);
    await expect(
      page.getByRole("heading", { name: "ONE MORE CHECK." }),
    ).toBeVisible();
    const labelText = "Enter the six-digit code from your authenticator app";
    await expect(page.getByText(labelText, { exact: true })).toBeVisible();
    const input = page.getByLabel(labelText, { exact: true });
    await expect(input).toBeVisible();
    assert.equal(await page.locator(".coach-code-input").count(), 1);
    assert.equal(await input.getAttribute("autocomplete"), "one-time-code");
    assert.equal(await input.getAttribute("inputmode"), "numeric");
    assert.equal(await input.getAttribute("maxlength"), "6");

    // Keyboard-only entry still submits on the sixth digit and keeps the
    // server error connected to the field.
    await input.focus();
    await page.keyboard.type("654321");
    await expect
      .poll(() => submitted.map((body) => body.code))
      .toEqual(["654321"]);
    const alert = page.locator("#coach-security-error");
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    assert.equal(
      await input.getAttribute("aria-describedby"),
      "coach-security-error",
    );
    assert.equal(await input.getAttribute("aria-invalid"), "true");
    await expect(input).toHaveValue("");

    // Pasting the common "123 456" format fills all six cells and submits
    // the digits without spaces.
    submitted.length = 0;
    const verifyGate = deferred();
    gate = verifyGate.promise;
    await dispatchPaste(input, "123 456");
    await expect
      .poll(() => submitted.map((body) => body.code))
      .toEqual(["123456"]);
    await expect(input).toHaveValue("123456");
    verifyGate.resolve();
    gate = Promise.resolve();
    await expect(input).toHaveValue("");

    // Browser autofill can insert the whole code at once, including spaces or
    // dashes, so the change handler strips them before the maxlength cut.
    submitted.length = 0;
    await input.evaluate((element) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set;
      setter.call(element, "123-456");
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect
      .poll(() => submitted.map((body) => body.code))
      .toEqual(["123456"]);
    await expect(alert).toBeVisible();
    assert.deepEqual(errors, []);

    if (screenshotDirectory) {
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "ONE MORE CHECK." }),
      ).toBeVisible();
      await input.fill("123");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await screenshot(page, "security-code-desktop");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await screenshot(page, "security-code-desktop-reduced");
      await page.setViewportSize({ width: 393, height: 852 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await screenshot(page, "security-code-phone");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await screenshot(page, "security-code-phone-reduced");
    }
    console.log(
      `PASS ${label}: code input keeps one input, attributes, paste and error association`,
    );
  } finally {
    await page.close();
  }
}

async function checkPressFeedback(browser, label) {
  const { page, errors } = await fixturePage(browser, null);
  try {
    await page.goto(`${origin}/learn/login`);
    await expect(
      page.getByRole("heading", { name: "WELCOME BACK." }),
    ).toBeVisible();
    const button = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();
    await button.scrollIntoViewIfNeeded();
    const layout = () =>
      button.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          width: element.offsetWidth,
          height: element.offsetHeight,
          left: element.offsetLeft,
          top: element.offsetTop,
          transform: style.transform,
          opacity: style.opacity,
          transitionDuration: style.transitionDuration,
        };
      });

    await page.emulateMedia({ reducedMotion: "no-preference" });
    const before = await layout();
    const box = await button.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await screenshot(page, "press-before");
    await page.mouse.down();
    await page.waitForTimeout(160);
    const pressed = await layout();
    assert.match(pressed.transform, /^matrix\(0\.98, 0, 0, 0\.98,/);
    assert.ok(
      Number(pressed.opacity) < 1 && Number(pressed.opacity) >= 0.9,
      `Unexpected pressed opacity ${pressed.opacity}`,
    );
    assert.equal(pressed.width, before.width);
    assert.equal(pressed.height, before.height);
    assert.equal(pressed.left, before.left);
    assert.equal(pressed.top, before.top);
    await screenshot(page, "press-active");
    await page.mouse.up();
    await page.waitForTimeout(160);
    const released = await layout();
    assert.equal(released.transform, "none");
    assert.equal(released.opacity, "1");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.mouse.down();
    await page.waitForTimeout(160);
    const reduced = await layout();
    assert.equal(reduced.transform, "none");
    assert.equal(reduced.opacity, "1");
    assert.equal(reduced.width, before.width);
    assert.equal(reduced.height, before.height);
    assert.equal(reduced.left, before.left);
    assert.equal(reduced.top, before.top);
    assert.ok(
      reduced.transitionDuration
        .split(",")
        .every((value) => Number.parseFloat(value) === 0),
      `Reduced motion must remove transitions: ${reduced.transitionDuration}`,
    );
    await screenshot(page, "press-reduced-active");
    await page.mouse.up();
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${label}: primary button press scales without layout shift and stays still under reduced motion`,
    );
  } finally {
    await page.close();
  }
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({
    ...(engine === chromium
      ? {
          channel: "chrome",
          args: ["--enable-automation"],
          chromiumSandbox: true,
        }
      : {}),
    headless: true,
    env: browserEnvironment(),
  });
  try {
    if (engine === chromium) {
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
    const label = `${engine === chromium ? "installed Chrome" : "WebKit"} ${browser.version()}`;
    console.log(`Browser QA: ${label}`);
    await checkCodeInput(browser, label);
    await checkPressFeedback(browser, label);
  } finally {
    await browser.close();
  }
}
