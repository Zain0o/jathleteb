// Smoke test for issue #151: the deployed site serves /api/* on its own
// origin (Vercel proxies it to the Render API), so /learn/login can load.
//
//   node scripts/smoke-vercel-api.mjs https://<preview>.vercel.app
//
// Read-only: it signs nobody in and sends only GET requests. Requests to any
// other origin are blocked. Uses installed Google Chrome under the same
// browser policy as the other UI checks.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  assertChromeVersion,
  assertSandboxArguments,
  browserEnvironment,
} from "./browser-policy.mjs";

function baseUrl(value) {
  if (!value)
    throw new Error("Usage: node scripts/smoke-vercel-api.mjs <base URL>");
  const url = new URL(value);
  const local = ["127.0.0.1", "localhost"].includes(url.hostname);
  if (
    !(url.protocol === "https:" || (local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.hash
  )
    throw new Error("Pass an HTTPS origin, such as https://example.vercel.app");
  return url;
}

const target = baseUrl(process.argv[2]);
const origin = target.origin;
const results = [];
function pass(message) {
  results.push(message);
  console.log(`PASS ${message}`);
}

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-automation"],
  chromiumSandbox: true,
  headless: true,
  env: browserEnvironment(),
});
try {
  assertChromeVersion(browser.version());
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { arguments: args } = await cdp.send("Browser.getBrowserCommandLine");
    assertSandboxArguments(args);
  } finally {
    await cdp.detach();
  }
  console.log(
    `Smoke target: ${origin} (installed Chrome ${browser.version()})`,
  );
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort("blockedbyclient"),
  );
  await context.routeWebSocket(/.*/, (route) => route.close());
  // A Vercel share link (?_vercel_share=...) sets the preview access cookie.
  if (target.search) await context.request.get(target.href);

  const page = await context.newPage();
  const session = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/session",
  );
  const document = await page.goto(`${origin}/learn/login`);
  assert.equal(document.status(), 200, "/learn/login status");
  const csp = document.headers()["content-security-policy"] ?? "";
  const connect = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("connect-src"));
  assert.equal(connect, "connect-src 'self'", "/learn/login connect-src");
  pass(`GET /learn/login 200, CSP "${connect}"`);

  const sessionResponse = await session;
  assert.equal(sessionResponse.status(), 200, "/api/session status");
  const sessionType = sessionResponse.headers()["content-type"] ?? "";
  assert.match(sessionType, /^application\/json/, "/api/session type");
  const sessionBody = await sessionResponse.json();
  assert.ok("user" in sessionBody && "csrf" in sessionBody);
  pass(`page load called /api/session: 200 ${sessionType}`);

  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByText(/not connected to this preview/)).toHaveCount(0);
  pass(
    "sign-in form shows email and password fields, no 'not connected' notice",
  );

  // Fetch from inside the page, so the browser's CSP and same-origin rules apply.
  for (const path of [
    "/api/session",
    "/api/courses",
    "/api/coaching",
    "/api/health",
  ]) {
    const result = await page.evaluate(async (url) => {
      const response = await fetch(url, { credentials: "same-origin" });
      return {
        status: response.status,
        type: response.headers.get("content-type") ?? "",
        cache: response.headers.get("cache-control") ?? "",
        json: await response.json().then(
          () => true,
          () => false,
        ),
      };
    }, path);
    assert.equal(result.status, 200, `${path} status`);
    assert.match(result.type, /^application\/json/, `${path} type`);
    assert.ok(result.json, `${path} body is JSON`);
    assert.equal(result.cache, "private, no-store", `${path} cache-control`);
    pass(`GET ${path} 200 ${result.type}, Cache-Control "${result.cache}"`);
  }

  for (const path of [
    "/",
    "/terms",
    "/privacy",
    "/copyright",
    "/learn/courses",
  ]) {
    const response = await context.request.get(`${origin}${path}`, {
      maxRedirects: 0,
    });
    assert.equal(response.status(), 200, `${path} status`);
    assert.match(response.headers()["content-type"] ?? "", /^text\/html/);
    pass(`GET ${path} 200 text/html`);
  }
  const unknown = `/no-such-page-${Date.now()}`;
  const missing = await context.request.get(`${origin}${unknown}`, {
    maxRedirects: 0,
  });
  assert.equal(missing.status(), 404, "unknown path status");
  pass(`GET ${unknown} 404`);
  await context.close();
} finally {
  await browser.close();
}
console.log(`Smoke passed: ${results.length} checks against ${origin}`);
