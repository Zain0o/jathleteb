import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertChromeVersion,
  assertSandboxArguments,
  browserEnvironment,
  fixtureOrigin,
} from "./browser-policy.mjs";

test("browser patch floor rejects old bundled Chromium and malformed versions", () => {
  for (const version of [
    "156.0.8078.4",
    "155.9.9999.999",
    "unknown",
    "156.0.8078.80 beta",
  ])
    assert.throws(() => assertChromeVersion(version));
  for (const version of ["156.0.8078.79", "156.0.8078.80", "157.0.1.0"])
    assert.doesNotThrow(() => assertChromeVersion(version));
});

test("fixture rejects remote, credential-bearing and non-HTTP URLs", () => {
  assert.equal(
    fixtureOrigin("http://127.0.0.1:5173/"),
    "http://127.0.0.1:5173",
  );
  for (const value of [
    "file://localhost/tmp/x",
    "https://localhost",
    "http://user:pass@localhost",
    "http://example.com",
    "http://localhost/path",
    "http://localhost/?q=x",
  ])
    assert.throws(() => fixtureOrigin(value));
});

test("browser subprocess gets no inherited provider credentials or injection overrides", () => {
  assert.deepEqual(
    browserEnvironment({
      PATH: "/bin",
      HOME: "/fixture",
      STRIPE_SECRET_KEY: "secret",
      NODE_OPTIONS: "--require=evil",
      DYLD_INSERT_LIBRARIES: "evil",
    }),
    { HOME: "/fixture", PATH: "/bin" },
  );
});

test("runtime rejects sandbox-disabling browser arguments", () => {
  assert.doesNotThrow(() =>
    assertSandboxArguments([
      "/chrome",
      "--headless",
      "--remote-debugging-pipe",
    ]),
  );
  for (const arg of [
    "--no-sandbox",
    "--no-sandbox=true",
    "--disable-gpu-sandbox",
    "--disable-setuid-sandbox",
  ])
    assert.throws(() => assertSandboxArguments(["/chrome", arg]));
});
