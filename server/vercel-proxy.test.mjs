// Issue #151: the Vercel site proxies /api/* to the Render API so the browser
// stays on one origin. These tests pin the rewrite and record how the Render
// API treats requests that arrive through that proxy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.mjs";
import { parseAllowedOrigins } from "./origins.mjs";
import { passwordHash } from "./security.mjs";
import { openTestDatabase } from "./test-support/database.mjs";

const renderOrigin = "https://jathleteb-platform.onrender.com";
const vercelOrigin = "https://jathleteb-site.vercel.app";
const vercel = JSON.parse(
  await readFile(new URL("../vercel.json", import.meta.url), "utf8"),
);

test("vercel.json proxies /api/* to the Render API and keeps connect-src 'self'", () => {
  const rewrites = vercel.rewrites;
  const api = rewrites.findIndex((rule) => rule.source === "/api/:path*");
  assert.notEqual(api, -1, "missing the /api/:path* rewrite");
  assert.equal(rewrites[api].destination, `${renderOrigin}/api/:path*`);
  const learn = rewrites.findIndex((rule) => rule.source === "/learn/:path*");
  assert.notEqual(learn, -1, "the /learn/:path* rewrite must stay");
  assert.equal(rewrites[learn].destination, "/learn/index.html");
  assert.ok(api < learn, "the /api rewrite must come before /learn");
  // Unknown paths outside /learn must still reach Vercel's 404 page, so no
  // rewrite may catch every path, and only /api leaves this deployment.
  assert.deepEqual(rewrites.map((rule) => rule.source).sort(), [
    "/api/:path*",
    "/learn/:path*",
  ]);
  const csp = vercel.headers
    .find((rule) => rule.source === "/(.*)")
    .headers.find((header) => header.key === "Content-Security-Policy").value;
  const connect = csp
    .split(";")
    .map((part) => part.trim().split(/\s+/))
    .find(([name]) => name === "connect-src");
  assert.deepEqual(connect, ["connect-src", "'self'"]);
  assert.ok(!csp.includes("onrender.com"), "do not widen the CSP");
});

async function productionApp(t, overrides = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-proxy-"));
  const db = await openTestDatabase();
  const app = await buildApp({
    db,
    config: {
      origin: renderOrigin,
      production: true,
      devMail: false,
      mediaDirectory: directory,
      ...overrides,
    },
    sendMail: async () => {},
    writeError: () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { app, db };
}

test("proxied API reads stay JSON and private, no-store", async (t) => {
  const { app } = await productionApp(t);
  for (const url of [
    "/api/session",
    "/api/courses",
    "/api/coaching",
    "/api/health",
  ]) {
    // What a browser on the Vercel page sends: its own origin, same-origin.
    const response = await app.inject({
      method: "GET",
      url,
      headers: {
        "sec-fetch-site": "same-origin",
        host: "jathleteb-site.vercel.app",
      },
    });
    assert.equal(response.statusCode, 200, url);
    assert.match(response.headers["content-type"], /^application\/json/, url);
    assert.equal(response.headers["cache-control"], "private, no-store", url);
  }
});

test("proxied sign-in sets a __Host- cookie with no Domain", async (t) => {
  const { app, db } = await productionApp(t);
  const password = "correct horse battery staple";
  await db.query(
    "INSERT INTO users(id,email,name,password_hash) VALUES('proxy-user','proxy@example.invalid','Proxy fixture',$1)",
    [await passwordHash(password)],
  );
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: renderOrigin, "sec-fetch-site": "same-origin" },
    payload: { email: "proxy@example.invalid", password },
  });
  assert.equal(response.statusCode, 200);
  const cookie = [response.headers["set-cookie"]].flat().join("\n");
  assert.match(cookie, /^__Host-jathleteb=/);
  const attributes = cookie
    .split(";")
    .slice(1)
    .map((part) => part.trim().toLowerCase());
  assert.ok(attributes.includes("path=/"));
  assert.ok(attributes.includes("secure"));
  assert.ok(attributes.includes("httponly"));
  assert.ok(attributes.includes("samesite=lax"));
  assert.ok(!attributes.some((part) => part.startsWith("domain=")));
});

test("POSTs from the Vercel origin fail the APP_ORIGIN check while it names Render", async (t) => {
  const { app } = await productionApp(t);
  for (const url of ["/api/auth/login", "/api/auth/register"]) {
    const response = await app.inject({
      method: "POST",
      url,
      headers: { origin: vercelOrigin, "sec-fetch-site": "same-origin" },
      payload: { email: "proxy@example.invalid", password: "x".repeat(16) },
    });
    assert.equal(response.statusCode, 403, url);
    assert.equal(response.json().error, "The request origin is not allowed.");
  }
});

test("APP_ALLOWED_ORIGINS accepts only exact HTTPS origins and defaults off", () => {
  assert.deepEqual(parseAllowedOrigins(undefined), []);
  assert.deepEqual(parseAllowedOrigins(""), []);
  assert.deepEqual(parseAllowedOrigins(" , "), []);
  assert.deepEqual(
    parseAllowedOrigins(
      ` ${vercelOrigin},${vercelOrigin} , https://example.invalid`,
    ),
    [vercelOrigin, "https://example.invalid"],
  );
  for (const value of [
    "*",
    "https://*.vercel.app",
    "http://jathleteb-site.vercel.app",
    "https://jathleteb-site.vercel.app/",
    "https://jathleteb-site.vercel.app/learn",
    "jathleteb-site.vercel.app",
    "https://user@jathleteb-site.vercel.app",
    "https://jathleteb-site.vercel.app?x=1",
    "https://jathleteb-site.vercel.app#x",
  ])
    assert.throws(
      () => parseAllowedOrigins(value),
      /APP_ALLOWED_ORIGINS must list exact HTTPS origins/,
      value,
    );
  const invalid = spawnSync(process.execPath, ["server/index.mjs"], {
    env: {
      PATH: process.env.PATH,
      APP_ALLOWED_ORIGINS: "https://*.vercel.app",
    },
    encoding: "utf8",
  });
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /APP_ALLOWED_ORIGINS/);
});

test("the exact allowed Vercel origin can sign in and load its session through the proxy", async (t) => {
  const { app, db } = await productionApp(t, {
    allowedOrigins: [vercelOrigin],
  });
  const password = "correct horse battery staple";
  await db.query(
    "INSERT INTO users(id,email,name,password_hash) VALUES('proxy-allowed','allowed@example.invalid','Proxy fixture',$1)",
    [await passwordHash(password)],
  );
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: {
      origin: vercelOrigin,
      host: "jathleteb-site.vercel.app",
      "sec-fetch-site": "same-origin",
    },
    payload: { email: "allowed@example.invalid", password },
  });
  assert.equal(login.statusCode, 200);
  assert.equal(login.json().user.id, "proxy-allowed");
  assert.ok(login.json().csrf);
  const cookie = [login.headers["set-cookie"]].flat().join("\n");
  assert.match(cookie, /^__Host-jathleteb=/);
  assert.ok(!/;\s*domain=/i.test(cookie));
  const session = await app.inject({
    method: "GET",
    url: "/api/session",
    headers: {
      host: "jathleteb-site.vercel.app",
      "sec-fetch-site": "same-origin",
      cookie: cookie.split(";")[0],
    },
  });
  assert.equal(session.statusCode, 200);
  assert.equal(session.json().user.id, "proxy-allowed");
  assert.equal(session.json().csrf, login.json().csrf);
  const saved = await app.inject({
    method: "PATCH",
    url: "/api/profile",
    headers: {
      origin: vercelOrigin,
      host: "jathleteb-site.vercel.app",
      "sec-fetch-site": "same-origin",
      cookie: cookie.split(";")[0],
      "x-csrf-token": login.json().csrf,
    },
    payload: { name: "Proxy Saved" },
  });
  assert.equal(saved.statusCode, 200);
  assert.equal(saved.json().user.name, "Proxy Saved");
  for (const origin of [
    "https://jathleteb-site-git-el-15.vercel.app",
    "https://jathleteb-site.vercel.app.evil.example",
    "http://jathleteb-site.vercel.app",
    undefined,
  ]) {
    const blocked = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: {
        ...(origin ? { origin } : {}),
        host: "jathleteb-site.vercel.app",
        "sec-fetch-site": "same-origin",
      },
      payload: { email: "allowed@example.invalid", password },
    });
    assert.equal(blocked.statusCode, 403, String(origin));
    assert.equal(blocked.json().error, "The request origin is not allowed.");
  }
  const crossSite = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: {
      origin: vercelOrigin,
      host: "jathleteb-site.vercel.app",
      "sec-fetch-site": "cross-site",
    },
    payload: { email: "allowed@example.invalid", password },
  });
  assert.equal(crossSite.statusCode, 403);
  assert.equal(crossSite.json().error, "Cross-site requests are not allowed.");
});
