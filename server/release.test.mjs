import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { passwordHash, token, digest } from "./security.mjs";

async function fixture(t, overrides = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-release-"));
  const db = await openTestDatabase(
    process.env.RELEASE_TEST_DATABASE_URL ?? "",
  );
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    mediaDirectory: directory,
    ...overrides.config,
  };
  const app = await buildApp({
    ...overrides,
    db,
    config,
    sendMail: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  async function client(role = "student") {
    const id = randomUUID(),
      value = token(),
      csrf = token();
    const email = `${id}@example.test`,
      password = "Original sample password!";
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Release fixture',$3,$4,true)",
      [id, email, await passwordHash(password), role],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
      [digest(value), id, csrf],
    );
    return {
      id,
      email,
      password,
      cookie: `jathleteb=${value}`,
      csrf,
      request(url, method = "GET", payload) {
        return app.inject({
          url,
          method,
          headers: {
            origin: config.origin,
            cookie: this.cookie,
            "x-csrf-token": csrf,
          },
          ...(payload === undefined ? {} : { payload }),
        });
      },
    };
  }
  return { app, db, config, client };
}

test("an old-password login paused across reset cannot issue a new session", async (t) => {
  const { app, db, config, client } = await fixture(t),
    user = await client();
  const reset = token();
  await db.query(
    "INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'reset',now()+interval '30 minutes')",
    [digest(reset), user.id],
  );
  const original = db.query;
  let resume, captured;
  const capturedLogin = new Promise((resolve) => {
    captured = resolve;
  });
  const gate = new Promise((resolve) => {
    resume = resolve;
  });
  db.query = async (sql, args) => {
    const result = await original(sql, args);
    if (sql === "SELECT * FROM users WHERE email=$1") {
      captured();
      await gate;
    }
    return result;
  };
  const login = app.inject({
    url: "/api/auth/login",
    method: "POST",
    headers: { origin: config.origin },
    payload: { email: user.email, password: user.password },
  });
  const running = Promise.resolve(login);
  await capturedLogin;
  try {
    const response = await app.inject({
      url: "/api/auth/reset",
      method: "POST",
      headers: { origin: config.origin },
      payload: { token: reset, password: "A new secure sample password!" },
    });
    assert.equal(response.statusCode, 200, response.body);
  } finally {
    resume();
  }
  const response = await running;
  assert.equal(response.statusCode, 401, response.body);
  assert.equal(
    (
      await original(
        "SELECT count(*)::int AS n FROM sessions WHERE user_id=$1",
        [user.id],
      )
    ).rows[0].n,
    0,
  );
  db.query = original;
  const fresh = await app.inject({
    url: "/api/auth/login",
    method: "POST",
    headers: { origin: config.origin },
    payload: { email: user.email, password: "A new secure sample password!" },
  });
  assert.equal(fresh.statusCode, 200, fresh.body);
  const replay = await app.inject({
    url: "/api/auth/reset",
    method: "POST",
    headers: { origin: config.origin },
    payload: { token: reset, password: "Another secure sample password!" },
  });
  assert.equal(replay.statusCode, 400);
});

test("sample-to-paid conversion revokes free access, preserves paid access and cannot resume a sample entitlement", async (t) => {
  const { seedCourses } = await import("./seed.mjs");
  const { db, client } = await fixture(t);
  await seedCourses(db);
  const student = await client(),
    paid = await client(),
    coach = await client("coach");
  assert.equal(
    (await student.request("/api/courses/beginner/enrol", "POST", {}))
      .statusCode,
    200,
  );
  await db.query(
    "INSERT INTO enrolments(user_id,course_id,source) VALUES($1,'beginner','stripe')",
    [paid.id],
  );
  const course = {
    title: "Beginner paid course",
    level: "beginner",
    description: "Full beginner programme description.",
    image: "/images/course-beginner-court-1280.webp",
    sample: false,
    coaching: false,
    published: true,
    price_id: "price_PaidBeginner",
  };
  const converted = await coach.request(
    "/api/admin/courses/beginner",
    "PUT",
    course,
  );
  assert.equal(converted.statusCode, 200, converted.body);
  assert.equal(
    (await student.request("/api/courses/beginner")).statusCode,
    403,
  );
  assert.equal((await paid.request("/api/courses/beginner")).statusCode, 200);
  assert.equal(
    (await student.request("/api/courses/beginner/enrol", "POST", {}))
      .statusCode,
    403,
  );
  assert.equal(
    (await student.request("/api/courses"))
      .json()
      .courses.find((c) => c.id === "beginner").enrolled,
    false,
  );
  assert.equal(
    (await student.request("/api/dashboard")).json().courses.length,
    0,
  );
  assert.equal(
    (
      await coach.request("/api/admin/enrolments", "PATCH", {
        userId: student.id,
        courseId: "beginner",
        active: true,
      })
    ).statusCode,
    404,
  );
  // Even a legacy active sample row cannot bypass the paid-course guard.
  await db.query("UPDATE enrolments SET active=true WHERE user_id=$1", [
    student.id,
  ]);
  assert.equal(
    (await student.request("/api/courses/beginner")).statusCode,
    403,
  );
  const media = randomUUID();
  await db.query(
    "INSERT INTO media(id,filename,original_name,mime,size) VALUES($1,$1,'guide.pdf','application/pdf',12)",
    [media],
  );
  await db.query(
    "UPDATE lessons SET resource_id=$1 WHERE course_id='beginner'",
    [media],
  );
  assert.equal((await student.request(`/api/media/${media}`)).statusCode, 403);
  assert.equal(
    (await student.request(`/api/media/${media}`, "HEAD")).statusCode,
    403,
  );
  // A refunded payment cannot become paid access again by joining a free version.
  await coach.request("/api/admin/courses/beginner", "PUT", {
    ...course,
    sample: true,
  });
  await db.query("UPDATE enrolments SET active=false WHERE user_id=$1", [
    paid.id,
  ]);
  await paid.request("/api/courses/beginner/enrol", "POST", {});
  assert.equal(
    (
      await db.query("SELECT source FROM enrolments WHERE user_id=$1", [
        paid.id,
      ])
    ).rows[0].source,
    "sample",
  );
  await coach.request("/api/admin/courses/beginner", "PUT", course);
  assert.equal((await paid.request("/api/courses/beginner")).statusCode, 403);
});

test("coach resumption cannot restore a refunded or disputed course purchase", async (t) => {
  const { default: Stripe } = await import("stripe");
  const stripe = new Stripe("sk_test_local_fixture");
  const { app, db, config, client } = await fixture(t, {
    stripe,
    config: { stripeWebhookSecret: "whsec_release_fixture" },
  });
  const { seedCourses } = await import("./seed.mjs");
  await seedCourses(db);
  await db.query(
    "UPDATE courses SET sample=false,price_id='price_fixture' WHERE id='beginner'",
  );
  const coach = await client("coach");
  for (const status of ["refunded", "disputed"]) {
    const student = await client();
    const order = randomUUID(),
      session = `cs_${order}`,
      intent = `pi_${order}`;
    await db.query(
      "INSERT INTO orders(id,user_id,course_id,session_id,payment_intent,status,amount,currency) VALUES($1,$2,'beginner',$3,$4,'paid',2500,'gbp')",
      [order, student.id, session, intent],
    );
    await db.query(
      "INSERT INTO enrolments(user_id,course_id,source,session_id) VALUES($1,'beginner','stripe',$2)",
      [student.id, session],
    );
    const setActive = (active) =>
      coach.request("/api/admin/enrolments", "PATCH", {
        userId: student.id,
        courseId: "beginner",
        active,
      });
    assert.equal((await setActive(false)).statusCode, 200);
    assert.equal(
      (await student.request("/api/courses/beginner")).statusCode,
      403,
    );
    assert.equal(
      (await setActive(true)).statusCode,
      200,
      "A suspended paid purchase can still resume",
    );
    assert.equal(
      (await student.request("/api/courses/beginner")).statusCode,
      200,
    );
    const payload = JSON.stringify({
      livemode: false,
      id: `evt_${status}_${order}`,
      type:
        status === "refunded" ? "charge.refunded" : "charge.dispute.created",
      data: {
        object: {
          refunded: status === "refunded",
          amount_refunded: status === "refunded" ? 2500 : 0,
          payment_intent: intent,
        },
      },
    });
    const webhook = await app.inject({
      url: "/api/stripe/webhook",
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": stripe.webhooks.generateTestHeaderString({
          payload,
          secret: config.stripeWebhookSecret,
        }),
      },
      payload,
    });
    assert.equal(webhook.statusCode, 200, webhook.body);
    assert.equal(
      (await db.query("SELECT status FROM orders WHERE id=$1", [order])).rows[0]
        .status,
      status,
      "The signed event has already committed the payment reversal",
    );
    assert.equal(
      (await student.request("/api/courses/beginner")).statusCode,
      403,
    );
    const resumed = await setActive(true);
    assert.equal(
      resumed.statusCode,
      409,
      `${status} purchases must not be resumed: ${resumed.body}`,
    );
    assert.equal(
      (await student.request("/api/courses/beginner")).statusCode,
      403,
    );
    assert.equal(
      (await student.request("/api/dashboard")).json().courses.length,
      0,
    );
    // Temporarily making the course free must not turn a reversed Stripe row
    // into an entitlement that survives the next sample-to-paid conversion.
    await db.query("UPDATE courses SET sample=true WHERE id='beginner'");
    assert.equal((await setActive(true)).statusCode, 409);
    await db.query("UPDATE courses SET sample=false WHERE id='beginner'");
    const replacement = randomUUID();
    await db.query(
      "INSERT INTO orders(id,user_id,course_id,session_id,status) VALUES($1,$2,'beginner',$3,'paid')",
      [replacement, student.id, `cs_${replacement}`],
    );
    assert.equal(
      (await setActive(true)).statusCode,
      409,
      "A different purchase does not make this reversed enrolment resumable",
    );
    // Once a new paid purchase owns the enrolment, normal suspension/resume
    // remains available without changing the old reversal evidence.
    await db.query("UPDATE enrolments SET session_id=$2 WHERE user_id=$1", [
      student.id,
      `cs_${replacement}`,
    ]);
    assert.equal((await setActive(true)).statusCode, 200);
    assert.equal(
      (await student.request("/api/courses/beginner")).statusCode,
      200,
    );
    assert.equal(
      (await db.query("SELECT status FROM orders WHERE id=$1", [order])).rows[0]
        .status,
      status,
    );
  }
});

test("feedback for an account deleted while the coach is editing is not reported as saved", async (t) => {
  const { db, client } = await fixture(t);
  const student = await client(),
    coach = await client("coach"),
    id = randomUUID();
  await db.query(
    "INSERT INTO checkins(id,user_id,week,message) VALUES($1,$2,'2026-11-09','A training update for the coach.')",
    [id, student.id],
  );
  const saved = await coach.request(`/api/admin/checkins/${id}`, "PUT", {
    feedback: "Keep going with your current training plan.",
  });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.equal(
    (await db.query("SELECT feedback FROM checkins WHERE id=$1", [id])).rows[0]
      .feedback,
    "Keep going with your current training plan.",
  );
  const removed = await student.request("/api/account", "DELETE", {
    password: student.password,
    confirmation: "DELETE",
  });
  assert.equal(removed.statusCode, 200, removed.body);
  const stale = await coach.request(`/api/admin/checkins/${id}`, "PUT", {
    feedback: "This reply was still being edited when the account was deleted.",
  });
  assert.equal(stale.statusCode, 404, stale.body);
  assert.match(stale.json().error, /check-in.*(available|found)/i);
});
