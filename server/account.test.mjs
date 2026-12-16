import { test } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { openDatabase } from "./db.mjs";
import { openTestDatabase } from "./test-support/database.mjs";
import {
  makeUser,
  makeOrder,
  makeCoachingOrder,
  makeEnrolment,
  makeLessonProgress,
  seedBuilders,
} from "./test-support/builders.mjs";
import { seedCourses } from "./seed.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const password = "A private deletion password!";
seedBuilders(134);
async function fixture(
  t,
  {
    connected = true,
    sendMail = async () => {},
    devMail = true,
    production = false,
    writeError,
  } = {},
) {
  const db = await openTestDatabase();
  await seedCourses(db);
  const config = {
    origin: "http://127.0.0.1:5173",
    production,
    devMail,
    mediaDirectory: "/tmp/jathleteb-unused-media",
    stripeWebhookSecret: "whsec_account_fixture",
  };
  const calls = [],
    sessions = new Map(),
    subscriptions = new Map();
  let down = false,
    ip = 0;
  const stripe = new Stripe("sk_test_account_fixture");
  const available = () => {
    if (down)
      throw Object.assign(new Error("private provider outage"), {
        type: "StripeConnectionError",
      });
  };
  stripe.checkout.sessions.retrieve = async (id) => {
    available();
    return { ...sessions.get(id) };
  };
  stripe.checkout.sessions.expire = async (id) => {
    available();
    calls.push(["expire", id]);
    const session = { ...sessions.get(id), status: "expired" };
    sessions.set(id, session);
    return session;
  };
  stripe.subscriptions.retrieve = async (id) => {
    available();
    return { ...subscriptions.get(id) };
  };
  stripe.subscriptions.cancel = async (id, params) => {
    available();
    calls.push(["cancel", id, params]);
    const subscription = { ...subscriptions.get(id), status: "canceled" };
    subscriptions.set(id, subscription);
    return subscription;
  };
  const app = await buildApp({
    db,
    config,
    ...(connected ? { stripe } : {}),
    sendMail,
    writeError,
  });
  t.after(async () => {
    await app.close();
    await db.close();
  });
  const client = () => ({
    cookie: "",
    csrf: "",
    id: "",
    async request(url, method = "GET", payload, headers = {}) {
      const response = await app.inject({
        url,
        method,
        remoteAddress: `127.0.1.${(++ip % 250) + 1}`,
        headers: {
          origin: config.origin,
          cookie: this.cookie,
          "x-csrf-token": this.csrf,
          ...headers,
        },
        ...(payload === undefined ? {} : { payload }),
      });
      const data = response.json();
      if (response.cookies[0])
        this.cookie = `${response.cookies[0].name}=${response.cookies[0].value}`;
      if (data.csrf) this.csrf = data.csrf;
      if (data.user) this.id = data.user.id;
      return { status: response.statusCode, data, response };
    },
  });
  const register = async (email) => {
    const user = client();
    const result = await user.request("/api/auth/register", "POST", {
      email,
      name: "Deletion fixture",
      password,
    });
    assert.equal(result.status, 200);
    return user;
  };
  return {
    db,
    app,
    config,
    stripe,
    calls,
    sessions,
    subscriptions,
    client,
    register,
    offline: (value) => {
      down = value;
    },
  };
}
const body = { password, confirmation: "DELETE" };

test("registration keeps an unverified account signed in during a mail outage and verification can be retried", async (t) => {
  let mailDown = true;
  const delivered = [];
  const f = await fixture(t, {
    devMail: false,
    sendMail: async (...mail) => {
      if (mailDown) throw new Error("private mail-provider details");
      delivered.push(mail);
    },
  });
  const user = f.client();
  const result = await user.request("/api/auth/register", "POST", {
    email: "verification-outage@example.test",
    name: "New customer",
    password,
  });
  assert.equal(result.status, 200);
  assert.equal(
    result.data.message,
    "Account created, but we could not send your verification email. Open Account to resend it.",
  );
  assert.equal(result.data.verificationEmail, "failed");
  assert.ok(user.cookie);
  assert.ok(user.csrf);
  assert.equal(result.data.user.verified, false);
  assert.equal(result.data.devLink, undefined);
  assert.doesNotMatch(JSON.stringify(result.data), /private mail-provider/);
  assert.equal((await user.request("/api/session")).data.user.id, user.id);
  const purchase = await user.request("/api/checkout", "POST", {
    courseId: "beginner",
    consent: true,
  });
  assert.equal(purchase.status, 403);
  assert.match(purchase.data.error, /Verify your email/);
  assert.equal(delivered.length, 0);

  mailDown = false;
  const resent = await user.request("/api/auth/resend", "POST", {});
  assert.equal(resent.status, 200);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0][0], "verification-outage@example.test");
  assert.equal(delivered[0][1], "verify");
  const token = new URL(delivered[0][2]).searchParams.get("token");
  assert.equal(
    (await user.request("/api/auth/verify", "POST", { token })).status,
    200,
  );
  assert.equal((await user.request("/api/session")).data.user.verified, true);

  const normal = await f.client().request("/api/auth/register", "POST", {
    email: "verification-normal@example.test",
    name: "Another customer",
    password,
  });
  assert.equal(normal.status, 200);
  assert.equal(normal.data.message, "Check your email to verify your account.");
  assert.equal(normal.data.verificationEmail, "sent");
  assert.equal(normal.data.user.verified, false);
  assert.equal(delivered.length, 2);
});

test("verify and reset links with a short or missing token show a friendly message", async (t) => {
  const f = await fixture(t);
  const anon = f.client();
  const invalid = "This link is invalid or has expired. Request a new one.";
  for (const value of ["bogus", undefined]) {
    for (const url of ["/api/auth/verify", "/api/auth/reset"]) {
      const result = await anon.request(url, "POST", {
        ...(value === undefined ? {} : { token: value }),
        ...(url.endsWith("/reset")
          ? { password: "A valid new password!" }
          : {}),
      });
      assert.equal(result.status, 400, `${url} with ${String(value)}`);
      assert.equal(result.data.error, invalid);
      assert.doesNotMatch(result.data.error, /token:|Too small/);
    }
  }
  await f.register("link-message@example.test");
  const forgot = await anon.request("/api/auth/forgot", "POST", {
    email: "link-message@example.test",
  });
  const token = new URL(forgot.data.devLink).searchParams.get("token");
  const weak = await anon.request("/api/auth/reset", "POST", {
    token,
    password: "short",
  });
  assert.equal(weak.status, 400);
  assert.equal(
    weak.data.error,
    "Password must be between 12 and 128 characters.",
  );
  assert.doesNotMatch(weak.data.error, /password:|Too small/);
});

test("registration still fails when the verification token cannot be stored", async (t) => {
  const f = await fixture(t);
  const query = f.db.query;
  f.db.query = (sql, args) => {
    if (sql.startsWith("INSERT INTO account_tokens"))
      throw new Error("private database failure");
    return query(sql, args);
  };
  const result = await f.client().request("/api/auth/register", "POST", {
    email: "token-storage-error@example.test",
    name: "Token storage fixture",
    password,
  });
  assert.equal(result.status, 500);
  assert.equal(result.response.cookies.length, 0);
  assert.doesNotMatch(JSON.stringify(result.data), /private database/);
});

test("profile saves cannot report success if the account was deleted after authentication", async (t) => {
  const f = await fixture(t),
    user = await f.register("profile-deleted@example.test");
  const saved = await user.request("/api/profile", "PATCH", { name: "Saved" });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.user.name, "Saved");
  const query = f.db.query;
  let deleted = false;
  f.db.query = async (sql, args) => {
    if (sql.startsWith("UPDATE users SET name=") && !deleted) {
      deleted = true;
      await query("DELETE FROM users WHERE id=$1", [user.id]);
    }
    return query(sql, args);
  };
  const result = await user.request("/api/profile", "PATCH", {
    name: "Cannot save",
  });
  assert.equal(deleted, true);
  assert.equal(result.status, 401);
  assert.equal(result.data.user, undefined);
  assert.equal((await user.request("/api/session")).data.user, null);
});

test("password attempts are limited per account even when requests use different IPs", async (t) => {
  const f = await fixture(t),
    user = await f.register("limited@example.test");
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await user.request("/api/account", "DELETE", {
          ...body,
          password: "incorrect",
        })
      ).status,
      401,
    );
  assert.equal(
    (
      await user.request("/api/account", "DELETE", {
        ...body,
        password: "incorrect",
      })
    ).status,
    429,
  );
  assert.equal((await user.request("/api/session")).data.user.id, user.id);
});

test("confirmed invalid checkout parameters do not trap the account or reuse a rejected attempt", async (t) => {
  const f = await fixture(t),
    user = await f.register("rejected@example.test");
  await f.db.query("UPDATE users SET verified=true WHERE id=$1", [user.id]);
  await f.db.query(
    "UPDATE courses SET sample=false,price_id='price_invalid' WHERE id='beginner'",
  );
  const keys = [];
  f.stripe.checkout.sessions.create = async (params, options) => {
    keys.push(options.idempotencyKey);
    if (params.line_items[0].price === "price_invalid")
      throw Object.assign(new Error("private invalid price"), {
        type: "StripeInvalidRequestError",
        statusCode: 400,
        requestId: "req_rejected",
        param: "line_items[0][price]",
        code: "resource_missing",
      });
    const session = {
      id: "cs_recovered",
      status: "open",
      url: "https://checkout.stripe.com/c/pay/recovered",
    };
    f.sessions.set(session.id, session);
    return session;
  };
  assert.equal(
    (
      await user.request("/api/checkout", "POST", {
        courseId: "beginner",
        consent: true,
      })
    ).status,
    503,
  );
  const failed = (await f.db.query("SELECT status,checkout_params FROM orders"))
    .rows[0];
  assert.equal(failed.status, "failed");
  assert.equal(failed.checkout_params, null);
  await f.db.query(
    "UPDATE courses SET price_id='price_valid' WHERE id='beginner'",
  );
  assert.equal(
    (
      await user.request("/api/checkout", "POST", {
        courseId: "beginner",
        consent: true,
      })
    ).status,
    200,
  );
  assert.notEqual(keys[0], keys[1]);
  assert.equal(
    (await user.request("/api/account", "DELETE", body)).status,
    200,
  );
});

test("an uncertain provider response remains recoverable and cannot escape deletion cleanup", async (t) => {
  for (const kind of ["course", "coaching"])
    await t.test(kind, async (t) => {
      const f = await fixture(t),
        user = await f.register(`${kind}-unknown@example.test`);
      await f.db.query("UPDATE users SET verified=true WHERE id=$1", [user.id]);
      await f.db.query(
        "UPDATE courses SET sample=false,price_id='price_course' WHERE id='beginner'",
      );
      f.config.coachingMonthlyPriceId = "price_monthly";
      f.config.coachingMonthlySales = true;
      f.config.coachingWhatsappUrl = "https://wa.me/447700900123";
      f.stripe.prices.retrieve = async () => ({
        id: "price_monthly",
        active: true,
        livemode: false,
        currency: "gbp",
        unit_amount: 20000,
        type: "recurring",
        recurring: { interval: "month", interval_count: 1 },
      });
      let first = true;
      const attempts = [];
      f.stripe.checkout.sessions.create = async (params, options) => {
        attempts.push({ params, key: options.idempotencyKey });
        const id = `cs_${options.idempotencyKey}`;
        if (!f.sessions.has(id))
          f.sessions.set(id, {
            id,
            status: "open",
            url: "https://checkout.stripe.com/c/pay/uncertain",
          });
        if (first) {
          first = false;
          throw Object.assign(
            new Error("provider created a session but response was lost"),
            { type: "StripeConnectionError" },
          );
        }
        return { ...f.sessions.get(id) };
      };
      const endpoint =
        kind === "course" ? "/api/checkout" : "/api/coaching/checkout";
      const payload =
        kind === "course"
          ? { courseId: "beginner", consent: true }
          : { plan: "monthly", consent: true };
      assert.equal((await user.request(endpoint, "POST", payload)).status, 503);
      const table = kind === "course" ? "orders" : "coaching_orders";
      const pending = (
        await f.db.query(`SELECT * FROM ${table} WHERE user_id=$1`, [user.id])
      ).rows[0];
      assert.equal(pending.session_id, null);
      assert.ok(pending.checkout_params);
      assert.equal(
        (await user.request("/api/account", "DELETE", body)).status,
        200,
      );
      assert.equal(f.sessions.size, 1);
      assert.equal([...f.sessions.values()][0].status, "expired");
      assert.equal(attempts.length, 2);
      assert.deepEqual(attempts[0], attempts[1]);
      const retained = (
        await f.db.query(
          `SELECT user_id,checkout_params FROM ${table} WHERE id=$1`,
          [pending.id],
        )
      ).rows[0];
      assert.equal(retained.user_id, null);
      assert.equal(retained.checkout_params, null);
    });
});

test("uncertain checkouts beyond the safe idempotency window require reconciliation without new provider calls", async (t) => {
  const f = await fixture(t),
    user = await f.register("old-attempt@example.test");
  await makeOrder(f.db, {
    id: "old-attempt",
    user_id: user.id,
    course_id: "beginner",
    status: "pending",
    checkout_params: { mode: "payment" },
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
  });
  assert.equal(
    (await user.request("/api/account", "DELETE", body)).status,
    409,
  );
  assert.equal((await user.request("/api/session")).data.user.id, user.id);
  assert.deepEqual(f.calls, []);
});

test("existing purchase records survive the deletion migration and repeat startup", async () => {
  const directory = await mkdtemp(
    path.join(tmpdir(), "jathleteb-deletion-migration-"),
  );
  let db;
  try {
    db = await openDatabase({ directory });
    await seedCourses(db);
    await makeUser(db, {
      id: "legacy",
      email: "legacy@example.test",
      name: "Legacy",
      password_hash: "unused",
    });
    await makeOrder(db, {
      id: "legacy-order",
      user_id: "legacy",
      course_id: "beginner",
      status: "paid",
    });
    await makeCoachingOrder(db, {
      id: "legacy-coaching",
      user_id: "legacy",
      plan: "monthly",
      price_id: "price_legacy",
      amount: 20000,
      currency: "gbp",
      status: "paid",
    });
    // Reproduce the pre-feature non-null/restrict foreign keys before upgrading.
    for (const table of ["orders", "coaching_orders"]) {
      await db.query(
        `ALTER TABLE ${table} DROP CONSTRAINT ${table}_user_id_fkey`,
      );
      await db.query(`ALTER TABLE ${table} ALTER COLUMN user_id SET NOT NULL`);
      await db.query(
        `ALTER TABLE ${table} ADD CONSTRAINT ${table}_user_id_fkey FOREIGN KEY(user_id) REFERENCES users(id)`,
      );
    }
    await db.query(
      "DELETE FROM schema_migrations WHERE version='0005-account-deletion'",
    );
    await db.close();
    db = null;
    db = await openDatabase({ directory });
    await db.query("DELETE FROM users WHERE id='legacy'");
    for (const table of ["orders", "coaching_orders"])
      assert.equal(
        (await db.query(`SELECT user_id FROM ${table}`)).rows[0].user_id,
        null,
      );
    await db.close();
    db = null;
    db = await openDatabase({ directory });
    assert.equal(
      (await db.query("SELECT count(*)::int AS n FROM orders")).rows[0].n,
      1,
    );
  } finally {
    if (db) await db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("checkout creation and deletion serialize so no live checkout escapes cleanup", async (t) => {
  const f = await fixture(t),
    user = await f.register("racing@example.test");
  await f.db.query("UPDATE users SET verified=true WHERE id=$1", [user.id]);
  await f.db.query(
    "UPDATE courses SET sample=false,price_id='price_race' WHERE id='beginner'",
  );
  let entered,
    release,
    creates = 0;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  f.stripe.checkout.sessions.create = async () => {
    creates++;
    entered();
    await gate;
    const session = {
      id: "cs_racing",
      url: "https://checkout.stripe.com/c/pay/racing",
      status: "open",
    };
    f.sessions.set(session.id, session);
    return session;
  };
  const checkout = user.request("/api/checkout", "POST", {
    consent: true,
    courseId: "beginner",
  });
  await started;
  const deletion = user.request("/api/account", "DELETE", body);
  release();
  const [payment, deleted] = await Promise.all([checkout, deletion]);
  assert.equal(payment.status, 200);
  assert.equal(deleted.status, 200);
  assert.equal(f.sessions.get("cs_racing").status, "expired");
  assert.equal(
    (
      await user.request("/api/checkout", "POST", {
        courseId: "beginner",
        consent: true,
      })
    ).status,
    401,
  );
  assert.equal(creates, 1);
});

test("account deletion requires its owner, current password, exact confirmation, CSRF and origin", async (t) => {
  const f = await fixture(t),
    user = await f.register("owner@example.test");
  assert.equal(
    (await f.client().request("/api/account", "DELETE", body)).status,
    401,
  );
  assert.equal(
    (
      await user.request("/api/account", "DELETE", {
        ...body,
        password: "wrong",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await user.request("/api/account", "DELETE", {
        ...body,
        confirmation: "delete",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await user.request("/api/account", "DELETE", {
        ...body,
        userId: "other-user",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await user.request("/api/account", "DELETE", body, {
        "x-csrf-token": "forged",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await user.request("/api/account", "DELETE", body, {
        origin: "https://untrusted.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (await f.db.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
    1,
  );
  assert.deepEqual(f.calls, []);
});

test("deletion erases personal records, revokes every session and detaches payment evidence without affecting others", async (t) => {
  const f = await fixture(t),
    user = await f.register("erase@example.test"),
    other = await f.register("other@example.test"),
    second = f.client();
  await second.request("/api/auth/login", "POST", {
    email: "erase@example.test",
    password,
  });
  const oldCookie = second.cookie;
  for (const id of [user.id, other.id]) {
    await makeEnrolment(f.db, {
      user_id: id,
      course_id: "beginner",
      source: "sample",
    });
    await makeLessonProgress(f.db, { user_id: id, lesson_id: "beginner-1" });
  }
  await f.db.query(
    "INSERT INTO workouts(id,user_id,title,day,exercises,notes) VALUES('own-workout',$1,'Private','2026-11-02','[]','Private notes')",
    [user.id],
  );
  await f.db.query(
    "INSERT INTO skills(id,user_id,name,value,unit,day) VALUES('own-skill',$1,'Private',1,'reps','2026-11-02')",
    [user.id],
  );
  await f.db.query(
    "INSERT INTO checkins(id,user_id,week,message,feedback) VALUES('own-checkin',$1,'2026-11-02','Private update','Private feedback')",
    [user.id],
  );
  await f.db.query(
    "INSERT INTO coach_audit(user_id,action,route) VALUES($1,'PATCH','/api/admin/courses')",
    [user.id],
  );
  await f.db.query(
    "INSERT INTO media(id,filename,original_name,mime,size) VALUES('shared-video','shared.webm','Shared lesson','video/webm',1)",
  );
  await f.db.query(
    "INSERT INTO video_playback(user_id,session_hash,media_id,token_hash,expires_at) VALUES($1,$2,'shared-video','old-playback',now()+interval '90 seconds')",
    [user.id, digest(second.cookie.split("=")[1])],
  );
  await makeOrder(f.db, {
    id: "retained-order",
    user_id: user.id,
    course_id: "beginner",
    session_id: "cs_paid",
    status: "paid",
    amount: 25000,
    currency: "gbp",
  });
  await makeCoachingOrder(f.db, {
    id: "retained-coaching",
    user_id: user.id,
    plan: "monthly",
    price_id: "price_monthly",
    amount: 20000,
    currency: "gbp",
    status: "paid",
    subscription_id: "sub_active",
    customer_id: "cus_private",
  });
  for (const table of ["orders", "coaching_orders"])
    await f.db.query(
      `UPDATE ${table} SET confirmation_claim='pending-send',confirmation_payload=$2 WHERE user_id=$1`,
      [
        user.id,
        { email: "private@example.test", text: "private confirmation" },
      ],
    );
  f.subscriptions.set("sub_active", { status: "active" });
  const result = await user.request("/api/account", "DELETE", body);
  assert.equal(result.status, 200);
  assert.match(result.response.headers["set-cookie"], /Max-Age=0/);
  for (const table of [
    "users",
    "sessions",
    "account_tokens",
    "enrolments",
    "lesson_progress",
    "workouts",
    "skills",
    "checkins",
    "coach_audit",
    "video_playback",
  ]) {
    const column = table === "users" ? "id" : "user_id";
    assert.equal(
      (
        await f.db.query(
          `SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`,
          [user.id],
        )
      ).rows[0].n,
      0,
      table,
    );
  }
  const order = (
    await f.db.query("SELECT * FROM orders WHERE id='retained-order'")
  ).rows[0];
  assert.equal(order.user_id, null);
  assert.equal(order.confirmation_payload, null);
  assert.equal(order.confirmation_claim, null);
  assert.equal(Number(order.amount), 25000);
  const coaching = (
    await f.db.query(
      "SELECT * FROM coaching_orders WHERE id='retained-coaching'",
    )
  ).rows[0];
  assert.equal(coaching.user_id, null);
  assert.equal(coaching.customer_id, null);
  assert.equal(coaching.confirmation_payload, null);
  assert.equal(coaching.confirmation_claim, null);
  assert.deepEqual(f.calls, [
    ["cancel", "sub_active", { invoice_now: false, prorate: false }],
  ]);
  second.cookie = oldCookie;
  assert.equal((await second.request("/api/session")).data.user, null);
  for (const endpoint of [
    "/api/dashboard",
    "/api/courses/beginner",
    "/api/media/shared-video",
  ])
    assert.equal((await second.request(endpoint)).status, 401);
  assert.equal(
    (
      await second.request("/api/auth/login", "POST", {
        email: "erase@example.test",
        password,
      })
    ).status,
    401,
  );
  assert.equal(
    (await other.request("/api/courses/beginner")).data.lessons[0].completed,
    true,
  );
  assert.equal(
    (await f.db.query("SELECT count(*)::int AS n FROM media")).rows[0].n,
    1,
  );
  const replacement = await f.register("erase@example.test");
  assert.notEqual(replacement.id, user.id);
  assert.equal(
    (await replacement.request("/api/dashboard")).data.courses.length,
    0,
  );
});

test("pending checkouts expire and newly completed monthly checkout subscriptions are cancelled before erasure", async (t) => {
  const f = await fixture(t),
    user = await f.register("pending@example.test");
  await makeOrder(f.db, {
    id: "pending-course",
    user_id: user.id,
    course_id: "beginner",
    session_id: "cs_open",
    status: "pending",
  });
  await makeCoachingOrder(f.db, {
    id: "pending-monthly",
    user_id: user.id,
    plan: "monthly",
    price_id: "price_monthly",
    amount: 20000,
    currency: "gbp",
    status: "pending",
    session_id: "cs_completed",
  });
  f.sessions.set("cs_open", { status: "open" });
  f.sessions.set("cs_completed", {
    status: "complete",
    subscription: "sub_new",
  });
  f.subscriptions.set("sub_new", { status: "active" });
  assert.equal(
    (await user.request("/api/account", "DELETE", body)).status,
    200,
  );
  assert.deepEqual(f.calls, [
    ["expire", "cs_open"],
    ["cancel", "sub_new", { invoice_now: false, prorate: false }],
  ]);
  // Webhooks can arrive after deletion. Retain transaction evidence without
  // recreating an enrolment, customer link or account for a reused email.
  for (const [id, metadata, extra] of [
    [
      "cs_open",
      { orderId: "pending-course" },
      {
        mode: "payment",
        client_reference_id: "pending-course",
        amount_total: 25000,
      },
    ],
    [
      "cs_completed",
      { coachingOrderId: "pending-monthly" },
      {
        mode: "subscription",
        amount_total: 20000,
        subscription: "sub_new",
        client_reference_id: "pending-monthly",
        customer: "cus_late",
      },
    ],
  ]) {
    const payload = JSON.stringify({
      id: `evt_late_${id}`,
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id,
          metadata,
          payment_status: "paid",
          payment_intent: `pi_${id}`,
          currency: "gbp",
          livemode: false,
          ...extra,
        },
      },
    });
    const signature = f.stripe.webhooks.generateTestHeaderString({
      payload,
      secret: f.config.stripeWebhookSecret,
    });
    const response = await f.app.inject({
      method: "POST",
      url: "/api/stripe/webhook",
      payload,
      headers: {
        "content-type": "application/json",
        "stripe-signature": signature,
      },
    });
    assert.equal(response.statusCode, 200, response.body);
  }
  assert.equal(
    (await f.db.query("SELECT count(*)::int AS n FROM enrolments")).rows[0].n,
    0,
  );
  const retained = (
    await f.db.query(
      "SELECT user_id,customer_id FROM coaching_orders WHERE id='pending-monthly'",
    )
  ).rows[0];
  assert.equal(retained.user_id, null);
  assert.equal(retained.customer_id, null);
});

test("provider failure leaves the account intact and deletion can safely be retried", async (t) => {
  const f = await fixture(t),
    user = await f.register("outage@example.test");
  await makeCoachingOrder(f.db, {
    id: "retry-coaching",
    user_id: user.id,
    plan: "monthly",
    price_id: "price_monthly",
    amount: 20000,
    currency: "gbp",
    status: "paid",
    subscription_id: "sub_retry",
  });
  f.subscriptions.set("sub_retry", { status: "active" });
  f.offline(true);
  const result = await user.request("/api/account", "DELETE", body);
  assert.equal(result.status, 503);
  assert.ok(!JSON.stringify(result.data).includes("private provider outage"));
  assert.equal((await user.request("/api/session")).data.user.id, user.id);
  f.offline(false);
  f.subscriptions.set("sub_retry", { status: "canceled" });
  assert.equal(
    (await user.request("/api/account", "DELETE", body)).status,
    200,
  );
  assert.deepEqual(f.calls, []);
});

test("unconfigured payment cleanup and unfinished checkout creation cannot report successful deletion", async (t) => {
  const f = await fixture(t, { connected: false }),
    user = await f.register("no-provider@example.test");
  await makeOrder(f.db, {
    id: "unconfigured",
    user_id: user.id,
    course_id: "beginner",
    session_id: "cs_missing",
    status: "pending",
  });
  assert.equal(
    (await user.request("/api/account", "DELETE", body)).status,
    503,
  );
  await f.db.query("UPDATE orders SET session_id=NULL WHERE id='unconfigured'");
  assert.equal(
    (await user.request("/api/account", "DELETE", body)).status,
    409,
  );
  assert.equal((await user.request("/api/session")).data.user.id, user.id);
});

test("production session cookies are securely expired on sign-out, reset and account deletion", async (t) => {
  const messages = [];
  const f = await fixture(t, {
    production: true,
    devMail: false,
    sendMail: async (...args) => messages.push(args),
  });
  const email = "production-cookie@example.test";
  const user = await f.register(email);
  const cleared = ({ status, response }) => {
    assert.equal(status, 200);
    const cookie = response.headers["set-cookie"];
    assert.match(cookie, /^__Host-jathleteb=;/);
    for (const attr of [
      "Max-Age=0",
      "Path=/",
      "Secure",
      "HttpOnly",
      "SameSite=Lax",
    ])
      assert.ok(cookie.includes(attr), attr);
    assert.doesNotMatch(cookie, /Domain=/i);
  };
  cleared(await user.request("/api/auth/logout", "POST", {}));
  await user.request("/api/auth/forgot", "POST", { email });
  const token = new URL(messages.at(-1)[2]).searchParams.get("token");
  cleared(await user.request("/api/auth/reset", "POST", { token, password }));
  await user.request("/api/auth/login", "POST", { email, password });
  cleared(await user.request("/api/account", "DELETE", body));
});

test("password reset mail failures keep the generic response and log no address or token", async (t) => {
  const logs = [];
  const f = await fixture(t, {
    production: true,
    devMail: false,
    writeError: (line) => logs.push(line),
    sendMail: async (email, purpose, url) => {
      if (purpose === "reset") throw Error(email + url);
    },
  });
  await f.register("known@example.test");
  const forgot = (email) =>
    f.client().request("/api/auth/forgot", "POST", { email });
  const known = await forgot("known@example.test"),
    unknown = await forgot("unknown@example.test");
  assert.equal(known.status, 200);
  assert.deepEqual(known.data, unknown.data);
  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0]).event, "password-reset-delivery-failed");
  assert.doesNotMatch(logs[0], /example.test|token=/);
});
