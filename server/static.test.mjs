import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import staticPlugin from "@fastify/static";
import { randomUUID } from "node:crypto";
import { buildApp } from "./app.mjs";
import { openTestDatabase } from "./test-support/database.mjs";
import {
  isLearningPage,
  learningPages,
  learningShellView,
} from "../src/platform/learningRoutes.ts";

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

test("unknown learning routes show the not-found view before the signed-out fallback", async () => {
  for (const loggedIn of [false, true])
    for (const ready of [false, true])
      assert.equal(
        learningShellView("nonexistent", { demo: false, ready, loggedIn }),
        "not-found",
        `signedIn=${loggedIn} ready=${ready}`,
      );
  assert.equal(isLearningPage("nonexistent"), false);
  for (const mode of ["", "courses", "course", "account", "admin", "security"])
    assert.equal(isLearningPage(mode), true, mode);
  // Known, non-public workspace pages keep the existing signed-out prompt.
  for (const mode of ["", "courses", "account"])
    assert.equal(
      learningShellView(mode, { demo: false, ready: true, loggedIn: false }),
      "signed-out",
      mode,
    );
  assert.equal(
    learningShellView("", { demo: false, ready: true, loggedIn: true }),
    "content",
  );
  assert.equal(
    learningShellView("nonexistent", {
      demo: true,
      ready: false,
      loggedIn: true,
    }),
    "not-found",
  );
  const platform = await readFile("src/platform/Platform.tsx", "utf8");
  const notFound = platform.indexOf('shellView === "not-found"');
  const signedOut = platform.indexOf(": !logged ? (");
  assert.ok(
    notFound !== -1 && signedOut !== -1 && notFound < signedOut,
    "Platform must render the not-found view before the signed-out fallback",
  );
});

// Workspace routes the learning client renders. The client list is imported so
// a new client page cannot silently become a server 404 (jathleteb #144).
test("learning routes: known pages return 200, unknown pages and missing files return 404", async (t) => {
  const learningFile = path.join("dist", "learn", "index.html");
  let createdFixture = false;
  try {
    await readFile(learningFile);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await mkdir(path.dirname(learningFile), { recursive: true });
    await writeFile(
      learningFile,
      '<!doctype html><title>Learning fixture</title><div id="root"></div>',
    );
    createdFixture = true;
  }
  const learningPage = await readFile(learningFile, "utf8");
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-learn-"));
  const db = await openTestDatabase();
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
    if (createdFixture) await rm(learningFile, { force: true });
    await rm(directory, { recursive: true, force: true });
  });

  const modes = [...learningPages];
  const expectedModes = [
    "",
    "courses",
    "course",
    "account",
    "trial",
    "login",
    "register",
    "verify",
    "reset",
    "forgot",
    "assistant",
    "workouts",
    "progress",
    "checkins",
    "training",
    "admin",
    "security",
  ];
  assert.deepEqual(
    [...modes].sort(),
    [...expectedModes].sort(),
    "client learning routes match the expected page list",
  );
  const known = [
    "/learn",
    "/learn/",
    "/learn/course/beginner",
    `/learn/course/${randomUUID()}`,
    "/learn/verify?token=fixture",
    "/learn/account?checkout=success",
    "/learn/courses/",
    "/learn/demo",
    "/learn/demo/course/beginner",
    ...modes.flatMap((mode) =>
      mode ? [`/learn/${mode}`, `/learn/demo/${mode}`] : [],
    ),
  ];
  for (const url of known) {
    const response = await app.inject(url);
    assert.equal(response.statusCode, 200, url);
    assert.match(response.headers["content-type"], /text\/html/, url);
    assert.equal(response.body, learningPage, url);
    const head = await app.inject({ url, method: "HEAD" });
    assert.equal(head.statusCode, 200, `HEAD ${url}`);
    assert.equal(head.body, "", `HEAD ${url}`);
  }

  // Unknown pages still load the learning app, whose fallback view shows the
  // not-found message, but the status tells crawlers the page does not exist.
  for (const url of [
    "/learn/nonexistent",
    "/learn/nonexistent/",
    "/learn/nonexistent?x=1",
    "/learn/demo/nonexistent",
    "/learn/demonstration",
    "/learn/demo/demo",
    "/learn/Courses",
    "/learnmore",
  ]) {
    const response = await app.inject(url);
    assert.equal(response.statusCode, 404, url);
    assert.match(response.headers["content-type"], /text\/html/, url);
    if (url !== "/learnmore") assert.equal(response.body, learningPage, url);
    const head = await app.inject({ url, method: "HEAD" });
    assert.equal(head.statusCode, 404, `HEAD ${url}`);
    assert.equal(head.body, "", `HEAD ${url}`);
  }

  for (const url of [
    "/learn/assets/missing.js",
    "/learn/missing.css",
    "/learn/courses/missing.png",
    "/learn/demo/assets/missing.woff2",
  ]) {
    const response = await app.inject(url);
    assert.equal(response.statusCode, 404, url);
    assert.doesNotMatch(response.headers["content-type"] ?? "", /html/, url);
    assert.notEqual(response.body, learningPage, url);
    const head = await app.inject({ url, method: "HEAD" });
    assert.equal(head.statusCode, 404, `HEAD ${url}`);
    assert.equal(head.body, "", `HEAD ${url}`);
  }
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

test("website responses carry the vercel.json cache policy: immutable hashed assets, cached images, no-store HTML and API", async (t) => {
  const website = JSON.parse(
    await readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  );
  const ruleHeader = (source, key) =>
    website.headers
      .find((rule) => rule.source === source)
      .headers.find((header) => header.key === key).value;
  const assetPolicy = ruleHeader("/assets/(.*)", "Cache-Control");
  const imagePolicy = ruleHeader("/images/(.*)", "Cache-Control");
  assert.equal(assetPolicy, "public, max-age=31536000, immutable");
  assert.equal(
    imagePolicy,
    "public, max-age=86400, stale-while-revalidate=604800",
  );
  const securityHeaders = website.headers.find(
    (rule) => rule.source === "/(.*)",
  ).headers;

  // Serve a built-site fixture from its own folder so the real dist/ is untouched.
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-cache-"));
  const dist = path.join(directory, "dist");
  for (const folder of [
    "assets",
    "images",
    "learn",
    "terms",
    "privacy",
    "copyright",
  ])
    await mkdir(path.join(dist, folder), { recursive: true });
  const page = (title) => `<!doctype html><title>${title}</title>`;
  await writeFile(path.join(dist, "index.html"), page("Home fixture"));
  await writeFile(path.join(dist, "404.html"), page("Missing fixture"));
  await writeFile(
    path.join(dist, "learn", "index.html"),
    page("Learn fixture"),
  );
  for (const policy of ["terms", "privacy", "copyright"])
    await writeFile(path.join(dist, policy, "index.html"), page(policy));
  const hashed = [
    "/assets/index-B3x9kQ2a.js",
    "/assets/index-Dq_7-Lm0.css",
    "/assets/FlexCarousel-hskr_vig.css",
    "/assets/manrope-latin-400-normal-C3Kj8n2P.woff2",
  ];
  const unhashed = [
    "/assets/site.css",
    "/assets/logo.svg",
    "/assets/app-v2.js",
  ];
  for (const url of [...hashed, ...unhashed])
    await writeFile(path.join(dist, url), "fixture");
  await writeFile(path.join(dist, "images", "hero.webp"), "fixture");

  const db = await openTestDatabase();
  const previous = process.cwd();
  process.chdir(directory);
  let app;
  try {
    app = await buildApp({
      db,
      config: {
        origin: "http://127.0.0.1:5173",
        production: true,
        serveWebsite: true,
        devMail: true,
        mediaDirectory: path.join(directory, "media"),
      },
      sendMail: async () => {},
    });
  } finally {
    process.chdir(previous);
  }
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });

  const expectSecurityHeaders = (response, url) => {
    for (const { key, value } of securityHeaders)
      assert.equal(
        response.headers[key.toLowerCase()],
        value,
        `${key} on ${url}`,
      );
  };
  const check = async (url, expected, status = 200) => {
    for (const method of ["GET", "HEAD"]) {
      const response = await app.inject({ url, method });
      assert.equal(response.statusCode, status, `${method} ${url}`);
      assert.equal(
        response.headers["cache-control"],
        expected,
        `${method} ${url}`,
      );
      expectSecurityHeaders(response, `${method} ${url}`);
    }
  };

  for (const url of hashed) await check(url, assetPolicy);
  await check("/images/hero.webp", imagePolicy);
  // Immutable is only safe for content-hashed names; others must revalidate.
  for (const url of unhashed) await check(url, "private, no-store");
  for (const url of [
    "/",
    "/learn",
    "/learn/course",
    "/terms",
    "/privacy",
    "/copyright",
  ])
    await check(url, "private, no-store");
  await check("/assets/missing-B3x9kQ2a.js", "private, no-store", 404);
  await check("/images/missing.webp", "private, no-store", 404);
  await check("/api/health", "private, no-store");
  await check("/api/missing", "private, no-store", 404);
});
