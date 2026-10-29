import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { openDatabase } from "./db.mjs";
import { buildApp } from "./app.mjs";
import { seedCourses } from "./seed.mjs";
import { passwordHash } from "./security.mjs";

test("startup rejects missing production services and live keys in local preview", () => {
  const production = spawnSync(process.execPath, ["server/index.mjs"], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      APP_ORIGIN: "http://127.0.0.1:5173",
    },
    encoding: "utf8",
  });
  assert.notEqual(production.status, 0);
  assert.match(production.stderr, /Production requires HTTPS/);
  const live = spawnSync(process.execPath, ["server/index.mjs"], {
    env: {
      PATH: process.env.PATH,
      STRIPE_SECRET_KEY: "rk_live_local_fixture",
      ALLOW_LIVE_PAYMENTS: "1",
    },
    encoding: "utf8",
  });
  assert.notEqual(live.status, 0);
  assert.match(live.stderr, /Live payments are disabled/);
});

test("API limits stay active without rate-limiting public page assets", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-limits-"));
  const db = await openDatabase({ directory: "memory://" });
  const app = await buildApp({
    db,
    config: {
      origin: "http://127.0.0.1:5173",
      production: false,
      devMail: true,
      mediaDirectory: directory,
    },
  });
  app.get("/public-fixture", async () => ({ ok: true }));
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  for (let i = 0; i < 185; i++)
    assert.equal((await app.inject("/public-fixture")).statusCode, 200);
  let limited = false;
  for (let i = 0; i < 185; i++)
    if ((await app.inject("/api/health")).statusCode === 429) limited = true;
  assert.equal(limited, true);
});

test("accounts, access, coaching, private media and payment fulfilment", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-test-"));
  const db = await openDatabase({ directory: "memory://" });
  await seedCourses(db);
  const outbox = [];
  let checkoutCount = 0;
  const stripe = new Stripe("sk_test_local_fixture");
  stripe.checkout.sessions.create = async () => ({
    id: `cs_fixture_${++checkoutCount}`,
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  stripe.checkout.sessions.retrieve = async (id) => ({
    id,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
  };
  const app = await buildApp({
    db,
    config,
    stripe,
    sendMail: async (email, purpose, url) =>
      outbox.push({ email, purpose, url }),
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const client = () => ({
    cookie: "",
    csrf: "",
    async request(url, method = "GET", body, extra = {}) {
      const response = await app.inject({
        url,
        method,
        headers: {
          origin: config.origin,
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...(this.csrf ? { "x-csrf-token": this.csrf } : {}),
          ...extra,
        },
        ...(body === undefined ? {} : { payload: body }),
      });
      if (response.cookies[0])
        this.cookie = `${response.cookies[0].name}=${response.cookies[0].value}`;
      const data = response.headers["content-type"]?.includes(
        "application/json",
      )
        ? response.json()
        : null;
      if (data?.csrf) this.csrf = data.csrf;
      return { status: response.statusCode, data, response };
    },
  });
  const alice = client(),
    bob = client(),
    coach = client(),
    anon = client();
  await t.test(
    "sign-up never accepts an elevated role; authenticated cookies are HttpOnly",
    async () => {
      const r = await alice.request("/api/auth/register", "POST", {
        email: "alice@example.test",
        name: "Alice",
        password: "A long sample password!",
        role: "coach",
      });
      assert.equal(r.status, 200);
      assert.equal(r.data.user.role, "student");
      assert.match(r.response.headers["set-cookie"], /HttpOnly/);
      assert.match(r.response.headers["set-cookie"], /SameSite=Lax/);
      assert.equal(
        (
          await bob.request("/api/auth/register", "POST", {
            email: "bob@example.test",
            name: "Bob",
            password: "Another sample password!",
          })
        ).status,
        200,
      );
      assert.equal((await alice.request("/api/admin")).status, 403);
      assert.equal((await anon.request("/api/admin")).status, 401);
    },
  );
  await t.test(
    "course and progress access are enforced by the server",
    async () => {
      assert.equal((await alice.request("/api/courses/beginner")).status, 403);
      assert.equal(
        (await alice.request("/api/courses/beginner/enrol", "POST", {})).status,
        200,
      );
      assert.equal(
        (await alice.request("/api/courses/beginner")).data.lessons.length,
        4,
      );
      assert.equal(
        (
          await bob.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await alice.request("/api/lessons/beginner-1/progress", "PUT", {
            completed: true,
          })
        ).status,
        200,
      );
      assert.equal(
        (await alice.request("/api/dashboard")).data.courses[0].completed,
        1,
      );
    },
  );
  await t.test(
    "CSRF, origin and forged identities fail; user records stay isolated",
    async () => {
      const workout = {
        title: "Strength session",
        day: "2026-10-29",
        notes: "Sample",
        exercises: [{ name: "Push-up", sets: 3, reps: 8 }],
        user_id: "forged",
      };
      assert.equal(
        (
          await alice.request("/api/workouts", "POST", workout, {
            "x-csrf-token": "invalid",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await alice.request("/api/workouts", "POST", workout, {
            origin: "https://attacker.invalid",
          })
        ).status,
        403,
      );
      const r = await alice.request("/api/workouts", "POST", workout);
      assert.equal(r.status, 200);
      assert.equal(
        (await bob.request("/api/dashboard")).data.workouts.length,
        0,
      );
      await bob.request(`/api/workouts/${r.data.id}`, "DELETE");
      assert.equal(
        (await alice.request("/api/dashboard")).data.workouts.length,
        1,
      );
      assert.equal(
        (
          await alice.request("/api/skills", "POST", {
            name: "Pull-ups",
            value: -1,
            unit: "reps",
            day: "2026-10-29",
          })
        ).status,
        400,
      );
    },
  );
  await t.test(
    "coach feedback is visible only in the owning student dashboard",
    async () => {
      await db.query(
        "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,$3,$4,'coach',true)",
        [
          randomUUID(),
          "coach@example.test",
          "Josh",
          await passwordHash("Coach fixture password!"),
        ],
      );
      assert.equal(
        (
          await coach.request("/api/auth/login", "POST", {
            email: "coach@example.test",
            password: "Coach fixture password!",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await bob.request("/api/checkins", "POST", {
            week: "2026-10-26",
            message: "Training went really well.",
          })
        ).status,
        403,
      );
      await alice.request("/api/checkins", "POST", {
        week: "2026-10-26",
        message: "Training went really well.",
      });
      const c = (await coach.request("/api/admin")).data.checkins[0];
      assert.equal(c.name, "Alice");
      assert.equal(
        (
          await bob.request(`/api/admin/checkins/${c.id}`, "PUT", {
            feedback: "Forged feedback",
          })
        ).status,
        403,
      );
      await coach.request(`/api/admin/checkins/${c.id}`, "PUT", {
        feedback: "Keep recording your sessions.",
      });
      assert.equal(
        (await alice.request("/api/dashboard")).data.checkins[0].feedback,
        "Keep recording your sessions.",
      );
      assert.equal(
        (await bob.request("/api/dashboard")).data.checkins.length,
        0,
      );
    },
  );
  let mediaId;
  await t.test(
    "media uploads reject scripts and students; protected PDF requires enrolment",
    async () => {
      async function upload(who, mime, content) {
        const boundary = "jathletebfixture";
        return who.request(
          "/api/admin/media",
          "POST",
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.pdf"\r\nContent-Type: ${mime}\r\n\r\n${content}\r\n--${boundary}--\r\n`,
          ),
          { "content-type": `multipart/form-data; boundary=${boundary}` },
        );
      }
      assert.equal(
        (await upload(alice, "application/pdf", "%PDF-1.4 sample")).status,
        403,
      );
      assert.equal(
        (await upload(coach, "application/pdf", "<script>alert(1)</script>"))
          .status,
        400,
      );
      const r = await upload(
        coach,
        "application/pdf",
        "%PDF-1.4\nSample preview\n%%EOF",
      );
      assert.equal(r.status, 201);
      mediaId = r.data.id;
      await db.query(
        "UPDATE lessons SET resource_id=$1 WHERE id='beginner-1'",
        [mediaId],
      );
      assert.equal((await anon.request(`/api/media/${mediaId}`)).status, 401);
      assert.equal((await bob.request(`/api/media/${mediaId}`)).status, 403);
      const file = await alice.request(`/api/media/${mediaId}`);
      assert.equal(file.status, 200);
      assert.equal(file.response.headers["cache-control"], "private, no-store");
      const range = await alice.request(
        `/api/media/${mediaId}`,
        "GET",
        undefined,
        { range: "bytes=0-4" },
      );
      assert.equal(range.status, 206);
      assert.equal(range.response.body, "%PDF-");
    },
  );
  await t.test(
    "email verification and reset tokens are single-use; reset revokes existing sessions",
    async () => {
      const verify = outbox.find(
        (m) => m.email === "alice@example.test" && m.purpose === "verify",
      );
      const value = new URL(verify.url).searchParams.get("token");
      assert.equal(
        (await alice.request("/api/auth/verify", "POST", { token: value }))
          .status,
        200,
      );
      assert.equal(
        (await alice.request("/api/auth/verify", "POST", { token: value }))
          .status,
        400,
      );
      assert.equal(
        (await alice.request("/api/session")).data.user.verified,
        true,
      );
    },
  );
  let courseId, orderId;
  const webhook = async (event) => {
    const payload = JSON.stringify(event);
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: config.stripeWebhookSecret,
    });
    return anon.request("/api/stripe/webhook", "POST", payload, {
      "content-type": "application/json",
      "stripe-signature": signature,
    });
  };
  await t.test(
    "only signed paid webhook grants access; repeats are idempotent; refunds revoke it",
    async () => {
      const c = await coach.request("/api/admin/courses", "POST", {
        title: "Private paid fixture",
        level: "beginner",
        description: "Only a test programme for verification.",
        image: "/images/athlete.webp",
        sample: false,
        coaching: false,
        published: true,
        price_id: "price_fixture",
      });
      assert.equal(c.status, 200);
      courseId = c.data.id;
      assert.equal(
        (await alice.request(`/api/courses/${courseId}/enrol`, "POST", {}))
          .status,
        403,
      );
      assert.equal(
        (await alice.request("/api/checkout", "POST", { courseId })).status,
        200,
      );
      orderId = (await alice.request("/api/dashboard")).data.orders[0].id;
      assert.equal(
        (await alice.request("/api/checkout", "POST", { courseId })).status,
        200,
      );
      assert.equal(
        checkoutCount,
        1,
        "Repeated checkout resumes the existing session.",
      );
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      assert.equal(
        (
          await anon.request("/api/stripe/webhook", "POST", {
            type: "checkout.session.completed",
          })
        ).status,
        400,
      );
      const object = {
        id: "cs_fixture_1",
        metadata: { orderId },
        payment_status: "unpaid",
        amount_total: 2500,
        currency: "gbp",
        payment_intent: "pi_fixture",
      };
      assert.equal(
        (
          await webhook({
            id: "evt_unpaid",
            type: "checkout.session.completed",
            data: { object },
          })
        ).status,
        200,
      );
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      object.payment_status = "paid";
      const event = {
        id: "evt_paid",
        type: "checkout.session.async_payment_succeeded",
        data: { object },
      };
      assert.equal((await webhook(event)).status, 200);
      assert.equal((await webhook(event)).status, 200);
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        200,
      );
      assert.equal((await bob.request(`/api/courses/${courseId}`)).status, 403);
      assert.equal(
        (
          await webhook({
            id: "evt_refund",
            type: "charge.refunded",
            data: { object: { refunded: true, payment_intent: "pi_fixture" } },
          })
        ).status,
        200,
      );
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      await webhook({ ...event, id: "evt_late_paid" });
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
    },
  );
  await t.test(
    "out-of-order refunds prevent a later paid event from opening access",
    async () => {
      const checkout = await alice.request("/api/checkout", "POST", {
        courseId,
      });
      assert.equal(checkout.status, 200);
      const order = (
        await db.query("SELECT * FROM orders WHERE status='pending'")
      ).rows[0];
      await webhook({
        id: "evt_early_refund",
        type: "charge.refunded",
        data: { object: { refunded: true, payment_intent: "pi_early_refund" } },
      });
      const paid = await webhook({
        id: "evt_paid_after_refund",
        type: "checkout.session.completed",
        data: {
          object: {
            id: order.session_id,
            metadata: { orderId: order.id },
            payment_status: "paid",
            amount_total: 2500,
            currency: "gbp",
            payment_intent: "pi_early_refund",
          },
        },
      });
      assert.equal(paid.status, 200);
      assert.equal(
        (await alice.request(`/api/courses/${courseId}`)).status,
        403,
      );
      assert.equal(
        (await db.query("SELECT status FROM orders WHERE id=$1", [order.id]))
          .rows[0].status,
        "refunded",
      );
    },
  );
  await t.test(
    "provider errors never expose raw payment-provider details",
    async () => {
      const original = stripe.checkout.sessions.create;
      stripe.checkout.sessions.create = async () => {
        const error = new Error("sensitive-provider-detail");
        error.type = "StripeAuthenticationError";
        error.statusCode = 401;
        throw error;
      };
      try {
        const response = await alice.request("/api/checkout", "POST", {
          courseId,
        });
        assert.equal(response.status, 503);
        assert.ok(
          !JSON.stringify(response.data).includes("sensitive-provider-detail"),
        );
      } finally {
        stripe.checkout.sessions.create = original;
      }
    },
  );
  await t.test(
    "password reset revokes all sessions and cannot be replayed",
    async () => {
      await anon.request("/api/auth/forgot", "POST", {
        email: "alice@example.test",
      });
      const reset = outbox.find(
        (m) => m.email === "alice@example.test" && m.purpose === "reset",
      );
      const value = new URL(reset.url).searchParams.get("token");
      assert.equal(
        (
          await anon.request("/api/auth/reset", "POST", {
            token: value,
            password: "New sample password!",
          })
        ).status,
        200,
      );
      assert.equal((await alice.request("/api/dashboard")).status, 401);
      assert.equal(
        (
          await anon.request("/api/auth/reset", "POST", {
            token: value,
            password: "New sample password!",
          })
        ).status,
        400,
      );
    },
  );
});
