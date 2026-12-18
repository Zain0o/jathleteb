import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  assertLoopbackDatabaseUrl,
  assertLoopbackOrigin,
} from "./check-signin-limits.mjs";

const script = fileURLToPath(
  new URL("./check-signin-limits.mjs", import.meta.url),
);

test("sign-in limit check accepts only loopback database targets", () => {
  for (const url of [
    "postgres://postgres:disposable_ci_only@127.0.0.1:5432/jathleteb_ci",
    "postgresql://postgres@localhost:5432/jathleteb_ci",
    "postgres://postgres@127.0.0.2:5432/jathleteb_ci",
    "postgres://postgres@[::1]:5432/jathleteb_ci",
  ])
    assert.ok(assertLoopbackDatabaseUrl(url));
  for (const url of [
    "postgres://postgres:secret@db.example.com:5432/jathleteb_ci",
    "postgres://postgres@127.0.0.1.evil.test:5432/jathleteb_ci",
    "postgres://postgres@10.0.0.5:5432/jathleteb_ci",
    "postgres://postgres@0.0.0.0:5432/jathleteb_ci",
    "postgres://postgres@[::ffff:127.0.0.1]:5432/jathleteb_ci",
    "postgres://postgres@127.0.0.1:5432/jathleteb_ci?options=remote",
    "postgres://postgres@127.0.0.1:5432/jathleteb_ci#fragment",
    "mysql://postgres@127.0.0.1:3306/jathleteb_ci",
    "not a url",
  ])
    assert.throws(() => assertLoopbackDatabaseUrl(url), /Refusing/);
});

test("sign-in limit check accepts only loopback HTTP origins", () => {
  for (const origin of [
    "http://127.0.0.1:3001",
    "http://127.0.0.9:65535",
    "http://localhost:3001",
    "http://[::1]:3001",
  ]) {
    assert.equal(new URL(origin).protocol, "http:");
    assert.ok(assertLoopbackOrigin(origin));
  }
  for (const origin of [
    "https://127.0.0.1:3001",
    "http://jathleteb-platform.onrender.com",
    "http://127.0.0.1.evil.test:3001",
    "http://0.0.0.0:3001",
    "http://user:pass@127.0.0.1:3001",
    "http://127.0.0.1:3001/path",
    "http://127.0.0.1:3001?query=1",
    "not a url",
  ])
    assert.throws(() => assertLoopbackOrigin(origin), /Refusing/);
});

test("CLI refuses a non-loopback database before starting a server", () => {
  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      DATABASE_URL:
        "postgres://postgres:secret@db.example.com:5432/jathleteb_ci",
    },
    timeout: 10_000,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /Refusing non-loopback database target/);
  assert.doesNotMatch(result.stdout, /passed/);
});
