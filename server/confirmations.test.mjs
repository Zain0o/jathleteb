import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { openTestDatabase } from "./test-support/database.mjs";
import {
  sendPurchaseConfirmations,
  confirmationWorker,
} from "./confirmations.mjs";
import { buildApp } from "./app.mjs";
import { noticeFor } from "./consent.mjs";

const config = { origin: "https://fixture.example.test", production: false };
const ignore = () => {};
async function fixture(t) {
  const db = await openTestDatabase();
  t.after(() => db.close());
  await db.query(
    "INSERT INTO users(id,email,name,password_hash) VALUES('buyer','buyer@example.test','Buyer','fixture')",
  );
  await db.query(
    "INSERT INTO courses(id,title,level,description,image) VALUES('course','Original title','beginner','Fixture','fixture.jpg')",
  );
  await db.query(`INSERT INTO orders(id,user_id,course_id,status,amount,currency,consent_at,consent_version)
    VALUES('purchase','buyer','course','paid',2500,'gbp',now(),'2026-11-12')`);
  return db;
}

test("overlapping workers claim once; an uncertain send retries an identical payload and key after the lease", async (t) => {
  const db = await fixture(t);
  const calls = [],
    errors = [];
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  let entered;
  const sending = new Promise((resolve) => {
    entered = resolve;
  });
  const first = sendPurchaseConfirmations(
    db,
    config,
    async (...args) => {
      calls.push(args);
      entered();
      await blocked;
      throw new Error("Uncertain delivery after provider accepted request");
    },
    (...args) => errors.push(args),
  );
  await sending;
  await sendPurchaseConfirmations(
    db,
    config,
    async (...args) => calls.push(args),
    ignore,
  );
  assert.equal(
    calls.length,
    1,
    "A simultaneous worker cannot send the same order",
  );
  assert.equal(
    (await db.query("SELECT confirmation_sent_at FROM orders")).rows[0]
      .confirmation_sent_at,
    null,
  );
  release();
  await first;
  assert.equal(errors.length, 1);
  await sendPurchaseConfirmations(
    db,
    config,
    async (...args) => calls.push(args),
    ignore,
  );
  assert.equal(calls.length, 1, "Backoff prevents an immediate retry storm");
  await db.query("UPDATE courses SET title='Changed title'");
  await db.query("UPDATE users SET email='changed@example.test'");
  await db.query(
    "UPDATE orders SET confirmation_retry_at=now()-interval '1 second'",
  );
  await sendPurchaseConfirmations(
    db,
    config,
    async (...args) => calls.push(args),
    ignore,
  );
  assert.deepEqual(
    calls[1],
    calls[0],
    "Retries reuse the persisted payload and provider idempotency key",
  );
  assert.match(calls[1][2], /Original title/);
  assert.equal(calls[1][3], "purchase-course-purchase");
  const saved = (
    await db.query(
      "SELECT confirmation_sent_at,confirmation_payload FROM orders",
    )
  ).rows[0];
  assert.ok(saved.confirmation_sent_at);
  assert.equal(
    saved.confirmation_payload,
    null,
    "Remove the temporary copy of buyer details after sending",
  );
  await sendPurchaseConfirmations(
    db,
    config,
    async (...args) => calls.push(args),
    ignore,
  );
  assert.equal(calls.length, 2);
});

test("a restarted worker recovers abandoned claims without another webhook and skips reversed and legacy orders", async (t) => {
  const db = await fixture(t);
  await db.query(
    "UPDATE orders SET confirmation_claim='crashed-process',confirmation_retry_at=now()-interval '6 minutes'",
  );
  await db.query(`INSERT INTO orders(id,user_id,course_id,status,amount,currency,consent_at,consent_version)
    VALUES('reversed','buyer','course','refunded',2500,'gbp',now(),'2026-11-12'),
    ('legacy','buyer','course','paid',2500,'gbp',NULL,NULL),
    ('unpaid','buyer','course','pending',2500,'gbp',now(),'2026-11-12')`);
  const calls = [];
  const worker = confirmationWorker(
    db,
    config,
    async (...args) => calls.push(args),
    ignore,
  );
  worker.start();
  await worker.run();
  await worker.stop();
  assert.equal(calls.length, 1);
  assert.match(calls[0][2], /Order reference: purchase/);
  await worker.run();
  assert.equal(calls.length, 1, "Shutdown prevents any new work");
});

test("timer retries mail without a payment event, and unknown consent versions are never substituted", async (t) => {
  const db = await fixture(t);
  t.mock.timers.enable({ apis: ["setInterval"] });
  let down = true,
    sent = 0;
  const worker = confirmationWorker(
    db,
    config,
    async () => {
      if (down) throw new Error("outage");
      sent++;
    },
    ignore,
  );
  t.after(() => worker.stop());
  worker.start();
  await worker.run();
  assert.equal(sent, 0);
  down = false;
  await db.query(
    "UPDATE orders SET confirmation_retry_at=now()-interval '1 second'",
  );
  t.mock.timers.tick(60_000);
  await worker.run();
  assert.equal(sent, 1);
  assert.throws(
    () => noticeFor("unknown-version", "course"),
    /Unknown purchase consent/,
  );
});

test("provider receives idempotency header; error logs omit private messages, URLs and request data including busy failures", async (t) => {
  const db = await fixture(t);
  const logs = [],
    mail = [];
  const mediaDirectory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-confirmation-"),
  );
  t.after(() => rm(mediaDirectory, { recursive: true, force: true }));
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    mail.push(options);
    return new Response('{"id":"fixture"}', { status: 200 });
  });
  const app = await buildApp({
    db,
    config: {
      ...config,
      mediaDirectory,
      logErrors: true,
      mailKey: "fixture-key",
      mailFrom: "sender@example.test",
    },
    writeError: (line) => logs.push(JSON.parse(line)),
  });
  t.after(() => app.close());
  for (const code of ["55P03", "57014", "ECONNRESET"])
    app.get(`/api/failure-${code}/:private`, async () => {
      throw Object.assign(new Error("password=secret and buyer@example.test"), {
        code,
      });
    });
  for (const code of ["55P03", "57014", "ECONNRESET"]) {
    const response = await app.inject({
      url: `/api/failure-${code}/sensitive-value?token=private`,
      headers: { cookie: "session=private" },
    });
    assert.equal(response.statusCode, code === "ECONNRESET" ? 500 : 503);
  }
  assert.equal(logs.length, 3);
  assert.ok(
    !/secret|sensitive-value|token|buyer@|session/.test(JSON.stringify(logs)),
  );
  assert.equal(logs[0].route, "/api/failure-55P03/:private");
  await app.purchaseConfirmations.run();
  assert.equal(mail.length, 1);
  assert.equal(mail[0].headers["Idempotency-Key"], "purchase-course-purchase");
  assert.equal(JSON.parse(mail[0].body).to[0], "buyer@example.test");
  t.mock.method(db, "query", async () => {
    throw Object.assign(new Error("private connection string"), {
      code: "ECONNREFUSED",
    });
  });
  assert.equal((await app.inject({ url: "/api/health" })).statusCode, 500);
  assert.equal(logs.at(-1).route, "/api/health");
  assert.equal(logs.at(-1).code, "ECONNREFUSED");
});
