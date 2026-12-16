// Issue #151: the Vercel site proxies /api/* to the Render API so the browser
// stays on one origin. These tests pin the rewrite and record how the Render
// API treats requests that arrive through that proxy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.mjs";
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

async function productionApp(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-proxy-"));
  const db = await openTestDatabase();
  const app = await buildApp({
    db,
    config: {
      origin: renderOrigin,
      production: true,
      devMail: false,
      mediaDirectory: directory,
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
