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

// Each digit of the code must sit inside its own cell of the six-cell frame
// and be centred in it. Inputs do not expose text nodes, so each digit box is
// derived from the text start, the measured digit advance and letter-spacing.
async function assertDigitsInCells(input, context) {
  const measured = await input.evaluate((element) => {
    const style = getComputedStyle(element);
    const frame = element.parentElement;
    const frameStyle = getComputedStyle(frame);
    const frameRect = frame.getBoundingClientRect();
    const left = frameRect.left + Number.parseFloat(frameStyle.borderLeftWidth);
    const width =
      frameRect.width -
      Number.parseFloat(frameStyle.borderLeftWidth) -
      Number.parseFloat(frameStyle.borderRightWidth);
    const cell = width / 6;
    const rect = element.getBoundingClientRect();
    const textStart =
      rect.left +
      Number.parseFloat(style.borderLeftWidth) +
      Number.parseFloat(style.paddingLeft) +
      (Number.parseFloat(style.textIndent) || 0);
    const spacing = Number.parseFloat(style.letterSpacing) || 0;
    const span = document.createElement("span");
    span.style.fontFamily = style.fontFamily;
    span.style.fontSize = style.fontSize;
    span.style.fontWeight = style.fontWeight;
    span.style.fontStyle = style.fontStyle;
    span.style.fontVariantNumeric = style.fontVariantNumeric;
    span.style.letterSpacing = "0px";
    span.style.position = "absolute";
    span.style.whiteSpace = "pre";
    document.body.appendChild(span);
    const digits = [...element.value].map((char, index) => {
      span.textContent = char;
      const glyph = span.getBoundingClientRect().width;
      const start = textStart + index * (glyph + spacing);
      return { char, start, end: start + glyph, centre: start + glyph / 2 };
    });
    span.remove();
    return {
      left,
      cell,
      scrollLeft: element.scrollLeft + frame.scrollLeft,
      digits,
    };
  });
  assert.equal(measured.digits.length, 6, context + ": expected six digits");
  assert.equal(measured.scrollLeft, 0, context + ": the code field scrolled");
  measured.digits.forEach((digit, index) => {
    const cellStart = measured.left + index * measured.cell;
    const cellEnd = cellStart + measured.cell;
    assert.ok(
      digit.start >= cellStart - 0.5 && digit.end <= cellEnd + 0.5,
      context +
        ": digit " +
        (index + 1) +
        " spans " +
        digit.start.toFixed(1) +
        "-" +
        digit.end.toFixed(1) +
        ", outside cell " +
        (index + 1) +
        " " +
        cellStart.toFixed(1) +
        "-" +
        cellEnd.toFixed(1),
    );
    const offset = digit.centre - (cellStart + measured.cell / 2);
    assert.ok(
      Math.abs(offset) <= 2,
      context +
        ": digit " +
        (index + 1) +
        " is " +
        offset.toFixed(1) +
        "px off the centre of cell " +
        (index + 1),
    );
  });
  return measured;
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
          status: 400,
          body: {
            error: "That security code is invalid or has already been used.",
          },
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

    // Digit alignment: every digit sits centred in its own cell at desktop and
    // phone widths, and typing, paste and autofill give the same positions.
    const positions = {};
    for (const [name, viewport] of [
      ["desktop 1440", { width: 1440, height: 900 }],
      ["phone 390", { width: 390, height: 844 }],
    ]) {
      await page.setViewportSize(viewport);
      const centres = {};
      for (const method of ["type", "paste", "autofill"]) {
        const waiting = deferred();
        gate = waiting.promise;
        submitted.length = 0;
        await page.reload();
        await expect(
          page.getByRole("heading", { name: "ONE MORE CHECK." }),
        ).toBeVisible();
        const field = page.getByLabel(labelText, { exact: true });
        await expect(field).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const emptyBox = await field.boundingBox();
        if (method === "type") {
          await field.focus();
          await page.keyboard.type("123456");
        } else if (method === "paste") {
          await dispatchPaste(field, "123 456");
        } else {
          await field.evaluate((element) => {
            const setter = Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            ).set;
            setter.call(element, "123-456");
            element.dispatchEvent(new Event("input", { bubbles: true }));
          });
        }
        await expect(field).toHaveValue("123456");
        const filledBox = await field.boundingBox();
        assert.deepEqual(
          filledBox,
          emptyBox,
          name + " " + method + ": the code field moved or resized when filled",
        );
        const measured = await assertDigitsInCells(
          field,
          label + " " + name + " " + method,
        );
        centres[method] = measured.digits.map((digit) => digit.centre);
        waiting.resolve();
        gate = Promise.resolve();
      }
      for (const method of ["paste", "autofill"]) {
        centres[method].forEach((centre, index) => {
          assert.ok(
            Math.abs(centre - centres.type[index]) <= 0.5,
            name +
              ": " +
              method +
              " digit " +
              (index + 1) +
              " differs from typed position",
          );
        });
      }
      positions[name] = centres.type.map((c) => c.toFixed(1)).join(",");
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    console.log(
      "PASS " +
        label +
        ": each digit is centred in its own cell (" +
        Object.entries(positions)
          .map(([name, value]) => name + ": " + value)
          .join("; ") +
        ")",
    );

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
