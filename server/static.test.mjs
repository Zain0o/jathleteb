import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import staticPlugin from "@fastify/static";
import { randomUUID } from "node:crypto";
import { buildApp } from "./app.mjs";
import { openTestDatabase } from "./test-support/database.mjs";

test("fixture databases isolate identical records and clean up only their own schema", async (t) => {
  const left = await openTestDatabase();
  let leftClosed = false;
  t.after(async () => {
    if (!leftClosed) await left.close();
  });
  const right = await openTestDatabase();
  t.after(() => right.close());
  await left.query(
    "INSERT INTO users(id,email,name,password_hash) VALUES('same-fixture-id','fixture@example.invalid','Left fixture','synthetic hash')",
  );
  assert.equal(
    (await right.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
    0,
  );
  await right.query(
    "INSERT INTO users(id,email,name,password_hash) VALUES('same-fixture-id','fixture@example.invalid','Right fixture','synthetic hash')",
  );
  assert.equal(
    (await left.query("SELECT name FROM users WHERE id='same-fixture-id'"))
      .rows[0].name,
    "Left fixture",
  );
  assert.equal(
    (await right.query("SELECT name FROM users WHERE id='same-fixture-id'"))
      .rows[0].name,
    "Right fixture",
  );
  if (process.env.PLATFORM_TEST_DATABASE_URL) {
    const leftSchema = (await left.query("SELECT current_schema() AS name"))
      .rows[0].name;
    const rightSchema = (await right.query("SELECT current_schema() AS name"))
      .rows[0].name;
    assert.notEqual(leftSchema, rightSchema);
    assert.match(leftSchema, /^platform_test_[a-f0-9]{32}$/);
    await left.close();
    leftClosed = true;
    assert.equal(
      (
        await right.query(
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname=$1",
          [leftSchema],
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (await right.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
      1,
    );
  }
});

test("fixture connection guard rejects remote hosts and URL overrides before connecting", async () => {
  const previous = process.env.PLATFORM_TEST_DATABASE_URL;
  try {
    for (const url of [
      "postgres://example.invalid/test",
      "https://localhost/test",
      "postgres://localhost/test?host=example.invalid",
      "postgres://localhost/test?options=unsafe",
      "postgres://localhost/test#fragment",
    ]) {
      process.env.PLATFORM_TEST_DATABASE_URL = url;
      await assert.rejects(openTestDatabase(), /disposable local PostgreSQL/);
    }
  } finally {
    if (previous === undefined) delete process.env.PLATFORM_TEST_DATABASE_URL;
    else process.env.PLATFORM_TEST_DATABASE_URL = previous;
  }
});

test("the application static server ignores hidden files in its public root", async (t) => {
  const warnings = [];
  const onWarning = (warning) => {
    if (warning.name === "MaxListenersExceededWarning") warnings.push(warning);
  };
  process.on("warning", onWarning);
  t.after(() => process.off("warning", onWarning));
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-hidden-"));
  const db = await openTestDatabase();
  const filename = `.private-fixture-${randomUUID()}`;
  await mkdir("dist", { recursive: true });
  await writeFile(path.join("dist", filename), "Hidden application fixture");
  const app = await buildApp({
    db,
    config: {
      origin: "http://127.0.0.1:5173",
      serveWebsite: true,
      devMail: true,
      mediaDirectory: directory,
    },
    sendMail: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(path.join("dist", filename), { force: true });
    await rm(directory, { recursive: true, force: true });
  });
  const response = await app.inject(`/${filename}`);
  assert.notEqual(response.statusCode, 200);
  assert.doesNotMatch(response.body, /Hidden application fixture/);
  for (const url of ["/missing.css", "/another-missing-page"]) {
    const missing = await app.inject(url);
    assert.equal(missing.statusCode, 404);
    assert.match(missing.headers["content-type"], /text\/html/);
    const head = await app.inject({ url, method: "HEAD" });
    assert.equal(head.statusCode, 404);
    assert.equal(head.body, "");
  }
  const api = await app.inject("/api/missing");
  assert.equal(api.statusCode, 404);
  assert.equal(api.json().error, "Route not found.");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    warnings.length,
    0,
    "Not-found responses must not accumulate response listeners",
  );
});

// Exercise both the normal static handler and its dependency-backed glob walk.
for (const wildcard of [true, false]) {
  test(`static assets remain contained and deliver correctly (wildcard=${wildcard})`, async (t) => {
    const directory = await mkdtemp(
      path.join(os.tmpdir(), "jathleteb-static-"),
    );
    const root = path.join(directory, "public");
    await mkdir(path.join(root, "assets"), { recursive: true });
    await writeFile(
      path.join(root, "index.html"),
      "<!doctype html><title>Local static fixture</title>",
    );
    await writeFile(
      path.join(root, "assets", "site.css"),
      "body { color: lime; }",
    );
    await writeFile(path.join(root, ".private-fixture"), "Hidden fixture");
    await writeFile(
      path.join(directory, "private.txt"),
      "Outside public root fixture",
    );
    const app = Fastify();
    t.after(async () => {
      await app.close();
      await rm(directory, { recursive: true, force: true });
    });
    await app.register(staticPlugin, {
      root,
      wildcard,
      serveDotFiles: false,
      dotfiles: "ignore",
    });
    const index = await app.inject("/");
    assert.equal(index.statusCode, 200);
    assert.match(index.body, /Local static fixture/);
    const css = await app.inject("/assets/site.css");
    assert.equal(css.statusCode, 200);
    assert.match(css.headers["content-type"], /text\/css/);
    assert.equal(css.body, "body { color: lime; }");
    const head = await app.inject({ url: "/assets/site.css", method: "HEAD" });
    assert.equal(head.statusCode, 200);
    assert.equal(head.body, "");
    for (const url of [
      "/.private-fixture",
      "/missing.css",
      "/%2e%2e/private.txt",
      "/assets/%2e%2e/%2e%2e/private.txt",
    ]) {
      const response = await app.inject(url);
      assert.notEqual(response.statusCode, 200, url);
      assert.doesNotMatch(
        response.body,
        /Hidden fixture|Outside public root fixture/,
      );
    }
  });
}
