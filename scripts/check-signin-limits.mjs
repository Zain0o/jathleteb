import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import net, { isIP } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { openDatabase } from "../server/db.mjs";
import { passwordHash } from "../server/security.mjs";
import { makeUser, seedBuilders } from "../server/test-support/builders.mjs";

// Acceptance criteria from #136 (merged in #161): 12 failures per account,
// 40 sign-in requests per client address, both per 15 minutes.
const ACCOUNT_FAILURE_LIMIT = 12;
const ADDRESS_REQUEST_LIMIT = 40;
const PASSWORD = "Correct horse battery staple!";
const WRONG_PASSWORD = "wrong-password-123";
const WRONG_CREDENTIALS_ERROR = "Email or password is incorrect.";
const RATE_LIMIT_ERROR = /^Rate limit exceeded, retry in \d+ minutes?$/;

const root = fileURLToPath(new URL("../", import.meta.url));

function isLoopbackHostname(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1") return true;
  return isIP(host) === 4 && host.startsWith("127.");
}

// The script only ever talks to a loopback origin and a loopback/disposable
// database. Refuse anything that could resolve to a production host or proxy.
export function assertLoopbackOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Refusing target: ${value} is not a valid URL.`);
  }
  if (
    url.protocol !== "http:" ||
    !isLoopbackHostname(url.hostname) ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      `Refusing non-loopback HTTP target: ${value}. Only plain http:// on 127.0.0.1/localhost/::1 is allowed.`,
    );
  return url;
}

export function assertLoopbackDatabaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Refusing database target: ${value} is not a valid URL.`);
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw new Error(
      `Refusing database target: ${value}. Only local PostgreSQL URLs are allowed.`,
    );
  if (!isLoopbackHostname(url.hostname))
    throw new Error(
      `Refusing non-loopback database target: ${url.hostname}. Only loopback PostgreSQL is allowed.`,
    );
  if (url.search || url.hash)
    throw new Error(
      "Refusing database target with query parameters or fragments; use a disposable loopback URL.",
    );
  return url;
}

async function freeLoopbackPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function seedFixtures(db) {
  seedBuilders(136);
  const hash = await passwordHash(PASSWORD);
  for (const [email, name] of [
    ["account-a@example.test", "Sign-in fixture A"],
    ["account-b@example.test", "Sign-in fixture B"],
    ["account-c@example.test", "Sign-in fixture C"],
  ])
    await makeUser(db, {
      email,
      name,
      password_hash: hash,
      verified: true,
    });
}

async function prepareDisposableDatabase() {
  const rawUrl = process.env.DATABASE_URL;
  if (rawUrl) {
    const url = assertLoopbackDatabaseUrl(rawUrl);
    const schema = `signin_limit_check_${randomUUID().replaceAll("-", "")}`;
    const db = await openDatabase({ url: url.toString(), schema });
    try {
      await seedFixtures(db);
    } finally {
      await db.close();
    }
    return {
      databaseUrl: url.toString(),
      schema,
      async cleanup() {
        const client = new pg.Client({
          connectionString: url.toString(),
          connectionTimeoutMillis: 10000,
          options: "-c lock_timeout=2000 -c statement_timeout=15000",
        });
        try {
          await client.connect();
          await client.query(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
          await client.end();
        }
      },
    };
  }
  // No database URL: use a throwaway PGlite directory instead of any
  // shared/application database.
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "signin-limits-"));
  const pgliteDirectory = path.join(tempRoot, ".platform-data/postgres");
  const db = await openDatabase({ directory: pgliteDirectory });
  try {
    await seedFixtures(db);
  } finally {
    await db.close();
  }
  return {
    databaseUrl: undefined,
    schema: "jathleteb_private",
    pgliteCwd: tempRoot,
    mediaDirectory: path.join(tempRoot, "media"),
    async cleanup() {
      await rm(tempRoot, { recursive: true, force: true });
    },
  };
}

async function startLocalServer({ database, port, cwd, mediaDirectory }) {
  const origin = `http://127.0.0.1:${port}`;
  assertLoopbackOrigin(origin);
  const serverEntry = path.join(root, "server/index.mjs");
  const child = spawn(process.execPath, [serverEntry], {
    cwd,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "development",
      HOST: "127.0.0.1",
      API_PORT: String(port),
      APP_ORIGIN: origin,
      SERVE_WEBSITE: "0",
      MEDIA_DIRECTORY: mediaDirectory,
      ...(database.databaseUrl
        ? {
            DATABASE_URL: database.databaseUrl,
            DATABASE_SCHEMA: database.schema,
          }
        : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.on("data", (chunk) => {
    output += chunk;
  });
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
    timer.unref();
    await once(child, "exit");
    clearTimeout(timer);
  };
  try {
    const deadline = Date.now() + 30_000;
    while (true) {
      if (child.exitCode !== null)
        throw new Error(`Local API exited before becoming healthy.\n${output}`);
      try {
        const response = await fetch(new URL("/api/health", origin), {
          redirect: "error",
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) {
          const health = await response.json();
          assert.equal(health.ok, true);
          // The spawned server must never be in production mode.
          assert.equal(health.mode, "local-preview");
          break;
        }
      } catch (error) {
        if (error.code === "ERR_ASSERTION" || error.message?.includes("exited"))
          throw error;
      }
      if (Date.now() >= deadline)
        throw new Error(`Local API did not become healthy.\n${output}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { origin, stop, output: () => output };
}

function spoofedForwardingHeaders(index) {
  const spoofed = `198.51.100.${(index % 250) + 1}`;
  return {
    "x-forwarded-for": spoofed,
    "cf-connecting-ip": spoofed,
  };
}

async function login(origin, { email, password, index }) {
  assertLoopbackOrigin(origin);
  const response = await fetch(new URL("/api/auth/login", origin), {
    method: "POST",
    redirect: "error",
    headers: {
      origin,
      "content-type": "application/json",
      ...spoofedForwardingHeaders(index),
    },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  return { status: response.status, text, json: JSON.parse(text), response };
}

function assertWrongCredentials(result, label) {
  assert.equal(result.status, 401, `${label}: ${result.text}`);
  assert.deepEqual(result.json, { error: WRONG_CREDENTIALS_ERROR });
}

function assertRateLimited(result, label) {
  assert.equal(result.status, 429, `${label}: ${result.text}`);
  assert.match(result.json.error, RATE_LIMIT_ERROR);
}

// Scenario 1: account A locks after 12 failures from the shared client while
// account B still signs in; known and unknown emails behave identically before
// and after lockout; spoofed forwarding headers never move the account bucket.
// Exactly 40 requests run on this server, so the address backstop is not hit.
async function checkAccountIsolationAndEquivalence(origin) {
  let requestIndex = 0;
  const attempt = (email, password) =>
    login(origin, { email, password, index: requestIndex++ });

  for (let i = 0; i < ACCOUNT_FAILURE_LIMIT; i++)
    assertWrongCredentials(
      await attempt("account-a@example.test", WRONG_PASSWORD),
      `account A failure ${i + 1}`,
    );

  const accountB = await attempt("account-b@example.test", PASSWORD);
  assert.equal(accountB.status, 200, accountB.text);
  assert.equal(accountB.json.user.email, "account-b@example.test");
  assert.match(
    accountB.response.headers.get("set-cookie") ?? "",
    /jathleteb=/,
    "successful sign-in should issue a session cookie",
  );

  assertRateLimited(
    await attempt("account-a@example.test", PASSWORD),
    "account A locked even with correct password and changing forwarding headers",
  );

  const knownWrong = await attempt("account-c@example.test", WRONG_PASSWORD);
  const unknownWrong = await attempt("nobody@example.test", WRONG_PASSWORD);
  assertWrongCredentials(knownWrong, "known email, wrong password");
  assertWrongCredentials(unknownWrong, "unknown email, wrong password");
  assert.equal(unknownWrong.status, knownWrong.status);
  assert.equal(unknownWrong.text, knownWrong.text);

  for (let i = 1; i < ACCOUNT_FAILURE_LIMIT; i++) {
    const known = await attempt("account-c@example.test", WRONG_PASSWORD);
    const unknown = await attempt("nobody@example.test", WRONG_PASSWORD);
    assertWrongCredentials(known, `known email failure ${i + 1}`);
    assertWrongCredentials(unknown, `unknown email failure ${i + 1}`);
    assert.equal(unknown.text, known.text);
  }

  const knownLocked = await attempt("account-c@example.test", PASSWORD);
  const unknownLocked = await attempt("nobody@example.test", PASSWORD);
  assertRateLimited(knownLocked, "known email locked");
  assertRateLimited(unknownLocked, "unknown email locked");
  assert.equal(unknownLocked.status, knownLocked.status);
  assert.equal(unknownLocked.text, knownLocked.text);

  assert.equal(requestIndex, ADDRESS_REQUEST_LIMIT);
}

// Scenario 2: a fresh server process starts with an empty address bucket.
// 40 sign-in attempts with different emails from the single loopback client
// return 401; the 41st is blocked with 429 even for a valid account/password
// and even when both forwarding headers change on every request.
async function checkAddressBackstop(origin) {
  for (let i = 0; i < ADDRESS_REQUEST_LIMIT; i++)
    assertWrongCredentials(
      await login(origin, {
        email: `spray-${i}@example.test`,
        password: WRONG_PASSWORD,
        index: i,
      }),
      `address spray attempt ${i + 1}`,
    );
  const overLimit = await login(origin, {
    email: "account-b@example.test",
    password: PASSWORD,
    index: ADDRESS_REQUEST_LIMIT,
  });
  assertRateLimited(
    overLimit,
    "41st sign-in from the same client address with spoofed headers",
  );
}

export async function runSignInLimitCheck() {
  const database = await prepareDisposableDatabase();
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "signin-limits-run-"));
  const mediaDirectory = path.join(tempRoot, "media");
  try {
    await mkdir(mediaDirectory, { recursive: true });
    if (database.mediaDirectory) {
      // PGlite mode seeds the server's cwd-local database directory.
      await mkdir(database.mediaDirectory, { recursive: true });
      await mkdir(path.join(database.pgliteCwd, "dist"), { recursive: true });
    }
    const cwd = database.pgliteCwd ?? tempRoot;

    let port = await freeLoopbackPort();
    let server = await startLocalServer({
      database,
      port,
      cwd,
      mediaDirectory: database.mediaDirectory ?? mediaDirectory,
    });
    try {
      await checkAccountIsolationAndEquivalence(server.origin);
    } finally {
      await server.stop();
    }

    port = await freeLoopbackPort();
    server = await startLocalServer({
      database,
      port,
      cwd,
      mediaDirectory: database.mediaDirectory ?? mediaDirectory,
    });
    try {
      await checkAddressBackstop(server.origin);
    } finally {
      await server.stop();
    }
    console.log(
      "Sign-in rate limits: all #136 criteria passed over local HTTP (40 + 41 real requests against loopback servers).",
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
    await database.cleanup();
  }
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  try {
    await runSignInLimitCheck();
  } catch (error) {
    console.error(`Sign-in rate-limit check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
