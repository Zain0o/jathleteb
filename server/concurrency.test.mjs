import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { openDatabase } from "./db.mjs";
import { buildApp } from "./app.mjs";
import { seedCourses } from "./seed.mjs";
import { digest } from "./security.mjs";

// Explicit disposable local service only. Never load application env files.
const url = process.env.TEST_POSTGRES_URL;
if (
  !url ||
  !["127.0.0.1", "localhost", "postgres"].includes(new URL(url).hostname)
)
  throw new Error(
    "TEST_POSTGRES_URL must name the disposable local PostgreSQL service.",
  );

test("PostgreSQL concurrency preserves capacity and recovery-token lock ordering", async (t) => {
  const schema = `concurrency_${randomUUID().replaceAll("-", "")}`;
  const db = await openDatabase({ url, schema });
  const observer = new pg.Client({ connectionString: url });
  await observer.connect();
  await observer.query(`SET search_path=${schema}`);
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-concurrency-"),
  );
  let release;
  let notifyEntered;
  const providerGate = new Promise((r) => {
    release = r;
  });
  const providerEntered = new Promise((r) => {
    notifyEntered = r;
  });
  let calls = 0;
  const stripe = {
    checkout: {
      sessions: {
        retrieve: async () => {
          calls++;
          notifyEntered();
          await providerGate;
          return {
            status: "open",
            url: "https://checkout.stripe.com/local-fixture",
          };
        },
      },
    },
  };
  const app = await buildApp({
    db,
    stripe,
    config: {
      origin: "http://127.0.0.1:5173",
      devMail: true,
      stripeWebhookSecret: "whsec_local_fixture",
      mediaDirectory: directory,
    },
    sendMail: async () => {},
  });
  t.after(async () => {
    release();
    await app.close();
    await db.close();
    await observer.query(`DROP SCHEMA ${schema} CASCADE`);
    await observer.end();
    await rm(directory, { recursive: true, force: true });
  });
  await seedCourses(db);
  const registration = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    headers: { origin: "http://127.0.0.1:5173" },
    payload: {
      name: "Concurrency QA",
      email: "concurrency@example.invalid",
      password: "Private concurrency fixture password!",
    },
  });
  assert.equal(registration.statusCode, 200);
  const { user, csrf } = registration.json();
  const headers = {
    origin: "http://127.0.0.1:5173",
    "x-csrf-token": csrf,
    cookie: registration.cookies.map((c) => `${c.name}=${c.value}`).join("; "),
  };
  await db.query("UPDATE users SET verified=true WHERE id=$1", [user.id]);
  await db.query(
    "UPDATE courses SET sample=false,price_id='price_fixture' WHERE id='beginner'",
  );
  await db.query(
    "INSERT INTO orders(id,user_id,course_id,status,session_id) VALUES('pending',$1,'beginner','pending','cs_fixture')",
    [user.id],
  );
  await t.test(
    "one account cannot fill the connection pool with billing waiters",
    async () => {
      const checkout = () =>
        app.inject({
          method: "POST",
          url: "/api/checkout",
          headers,
          payload: { courseId: "beginner", consent: true },
        });
      const first = checkout();
      await providerEntered;
      const burst = Array.from({ length: 9 }, checkout);
      try {
        const rejected = await Promise.race([
          Promise.all(burst),
          new Promise((_, reject) => {
            const timer = setTimeout(
              () =>
                reject(new Error("Billing requests queued behind provider")),
              3000,
            );
            timer.unref();
          }),
        ]);
        for (const response of rejected) {
          assert.equal(response.statusCode, 503);
          assert.equal(response.headers["retry-after"], "2");
          assert.match(response.json().error, /busy/);
          assert.doesNotMatch(
            response.body,
            /users|postgres|55P03|lock timeout/,
          );
        }
        assert.equal(calls, 1);
        assert.equal(
          (await db.query("SELECT 1 AS available")).rows[0].available,
          1,
        );
      } finally {
        release();
        await Promise.allSettled([first, ...burst]);
      }
      assert.equal((await first).statusCode, 200);
      assert.equal((await checkout()).statusCode, 200);
      assert.equal(
        (await db.query("SELECT count(*)::int AS n FROM orders")).rows[0].n,
        1,
      );
    },
  );
  await t.test(
    "verification waits on the account before consuming its token",
    async () => {
      const value = "verification_fixture_" + "a".repeat(32);
      await db.query("UPDATE users SET verified=false WHERE id=$1", [user.id]);
      await db.query(
        "INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'verify',now()+interval '30 minutes')",
        [digest(value), user.id],
      );
      await observer.query("BEGIN");
      await observer.query("SET LOCAL lock_timeout='500ms'");
      await observer.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
        user.id,
      ]);
      const verification = app.inject({
        method: "POST",
        url: "/api/auth/verify",
        headers: { origin: "http://127.0.0.1:5173" },
        payload: { token: value },
      });
      try {
        const deadline = Date.now() + 1500;
        let waiting = false;
        while (Date.now() < deadline) {
          await observer.query("SELECT pg_stat_clear_snapshot()");
          const state = await observer.query(
            "SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM users%' ",
          );
          if (state.rows.length) {
            waiting = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 10));
        }
        assert.equal(
          waiting,
          true,
          "verification should lock the user before its token",
        );
        await observer.query("DELETE FROM account_tokens WHERE user_id=$1", [
          user.id,
        ]);
        await observer.query("COMMIT");
        assert.equal((await verification).statusCode, 400);
        assert.equal(
          (await db.query("SELECT verified FROM users WHERE id=$1", [user.id]))
            .rows[0].verified,
          false,
        );
      } finally {
        await observer.query("ROLLBACK");
        await verification;
      }
    },
  );
  await t.test(
    "a coach cannot resume course access during or after a refund transaction",
    async () => {
      const coachId = randomUUID();
      const coachToken = "coach_concurrency_fixture";
      await db.query(
        "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,'coach@example.invalid','Coach','fixture','coach',true)",
        [coachId],
      );
      await db.query(
        "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'coach-csrf',now()+interval '1 hour')",
        [digest(coachToken), coachId],
      );
      await db.query("UPDATE orders SET status='paid' WHERE id='pending'");
      await db.query(
        "INSERT INTO enrolments(user_id,course_id,source,session_id) VALUES($1,'beginner','stripe','cs_fixture')",
        [user.id],
      );
      const resume = () =>
        app.inject({
          url: "/api/admin/enrolments",
          method: "PATCH",
          headers: {
            origin: "http://127.0.0.1:5173",
            cookie: `jathleteb=${coachToken}`,
            "x-csrf-token": "coach-csrf",
          },
          payload: { userId: user.id, courseId: "beginner", active: true },
        });
      await observer.query("BEGIN");
      try {
        await observer.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
          user.id,
        ]);
        await observer.query(
          "UPDATE orders SET status='refunded' WHERE id='pending'",
        );
        await observer.query(
          "UPDATE enrolments SET active=false WHERE user_id=$1",
          [user.id],
        );
        const concurrent = await resume();
        assert.equal(concurrent.statusCode, 503, concurrent.body);
        assert.equal(concurrent.headers["retry-after"], "2");
        await observer.query("COMMIT");
      } finally {
        await observer.query("ROLLBACK");
      }
      const after = await resume();
      assert.equal(after.statusCode, 409, after.body);
      assert.equal(
        (
          await db.query("SELECT active FROM enrolments WHERE user_id=$1", [
            user.id,
          ])
        ).rows[0].active,
        false,
      );
    },
  );
  await t.test(
    "network connections have bounded SQL and lock waits",
    async () => {
      assert.equal(
        (await db.query("SHOW lock_timeout")).rows[0].lock_timeout,
        "2s",
      );
      assert.equal(
        (await db.query("SHOW statement_timeout")).rows[0].statement_timeout,
        "15s",
      );
    },
  );
});
