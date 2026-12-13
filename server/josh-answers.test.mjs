import { test } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import {
  intakeSchema,
  coachingRules,
  goalGuidance,
  progressionRule,
} from "./training-policy.mjs";
import { turnaround } from "./plan-reviews.mjs";
import { migrateOrderPaidAt } from "./migrations/0020-order-paid-at.mjs";

const base = {
  experience: "Two years of bar training",
  days: 3,
  pullups: 12,
  dips: 20,
  pushups: 30,
  muscleups: 1,
  weighted: false,
  injury: false,
  needsDiscussion: false,
  aiConsent: false,
  offer: "coaching",
  goal: "strength",
};

test("customers are 13 or over, and under-18s need a parent's or guardian's agreement", () => {
  assert.equal(intakeSchema.safeParse({ ...base }).success, false);
  const young = intakeSchema.safeParse({ ...base, age: "under-13" });
  assert.equal(young.success, false);
  assert.match(JSON.stringify(young.error.issues), /aged 13 and over/);
  assert.equal(
    intakeSchema.safeParse({ ...base, age: "13-17" }).success,
    false,
  );
  assert.equal(
    intakeSchema.safeParse({ ...base, age: "13-17", guardianConsent: false })
      .success,
    false,
  );
  const teen = intakeSchema.parse({
    ...base,
    age: "13-17",
    guardianConsent: true,
  });
  assert.equal(teen.guardianConsent, true);
  const adult = intakeSchema.parse({
    ...base,
    age: "18+",
    guardianConsent: true,
  });
  assert.equal(adult.guardianConsent, undefined);
});

test("paid personalised plans are due within 48 hours, then show a late message, never a past time", () => {
  const created = Date.parse("2026-12-12T10:00:00Z");
  const hour = 3600 * 1000;
  const row = {
    answers: { offer: "customised" },
    created_at: new Date(created).toISOString(),
    paid_at: new Date(created - hour).toISOString(),
    latest_request: true,
    late_notice_at: null,
  };
  assert.deepEqual(turnaround(row, false, created + hour), {
    expected_by: new Date(created + 48 * hour).toISOString(),
    late: false,
  });
  assert.deepEqual(turnaround(row, false, created + 49 * hour), {
    expected_by: new Date(created + 96 * hour).toISOString(),
    late: true,
  });
  // Once the late window has passed too, no time is promised.
  assert.deepEqual(turnaround(row, false, created + 200 * hour), {
    late: true,
  });
  // Paying after the questionnaire starts the clock at payment.
  const paidLater = {
    ...row,
    paid_at: new Date(created + 10 * hour).toISOString(),
  };
  assert.equal(
    turnaround(paidLater, false, created + 11 * hour).expected_by,
    new Date(created + 58 * hour).toISOString(),
  );
  const notice = created + 10 * hour;
  assert.deepEqual(
    turnaround(
      { ...row, late_notice_at: new Date(notice).toISOString() },
      false,
      created + 11 * hour,
    ),
    { expected_by: new Date(notice + 48 * hour).toISOString(), late: true },
  );
  // No payment, a replaced request, a delivered plan or a fixed product: no promise.
  assert.deepEqual(
    turnaround({ ...row, paid_at: null }, false, created + 49 * hour),
    {},
  );
  assert.deepEqual(
    turnaround({ ...row, latest_request: false }, false, created + 49 * hour),
    {},
  );
  assert.deepEqual(turnaround(row, true, created + 49 * hour), {});
  assert.deepEqual(
    turnaround({ ...row, answers: { offer: "programme" } }, false, created),
    {},
  );
});

test("the SQLite paid_at migration preserves legacy rows and runs twice safely", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE orders(status TEXT, created_at TEXT);
    INSERT INTO orders VALUES('paid','2026-12-01T10:00:00Z')`);
  await migrateOrderPaidAt(db);
  await migrateOrderPaidAt(db);
  const row = db.prepare("SELECT * FROM orders").get();
  assert.equal(row.paid_at, null);
  assert.equal(row.created_at, "2026-12-01T10:00:00Z");
});

test("both £50 plan views count 48 hours from the later of payment and intake", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { randomUUID } = await import("node:crypto");
  const { openTestDatabase } = await import("./test-support/database.mjs");
  const { buildApp } = await import("./app.mjs");
  const { digest } = await import("./security.mjs");
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "jathleteb-turnaround-"),
  );
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
  };
  const stripe = new Stripe("sk_test_local_fixture");
  const app = await buildApp({
    db,
    config,
    stripe,
    sendNotice: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const make = async (role) => {
    const id = randomUUID(),
      token = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture','unused',$3,true)",
      [id, `${id}@example.test`, role],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,'fixture',now()+interval '1 day')",
      [digest(token), id],
    );
    return {
      id,
      call: (url, method = "GET", payload) =>
        app.inject({
          url,
          method,
          payload,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  };
  const customer = await make("student"),
    coach = await make("coach");
  const intake = { ...base, offer: "customised", age: "18+" };
  const first = (
    await customer.call("/api/training-intakes", "POST", intake)
  ).json().id;
  const mine = async (id) =>
    (await customer.call("/api/training-intakes"))
      .json()
      .intakes.find((i) => i.id === id);
  const checkBoth = async (id, expected, late) => {
    const review = (await coach.call("/api/admin/plan-reviews"))
      .json()
      .items.find((i) => i.intake_id === id);
    for (const row of [await mine(id), review]) {
      assert.equal(row.late, late);
      assert.equal(row.expected_by, expected);
    }
  };
  await checkBoth(first, undefined, undefined);

  const hour = 3600 * 1000;
  const now = Math.floor(Date.now() / 1000) * 1000;
  const at = (hours) => new Date(now + hours * hour).toISOString();
  const orderId = randomUUID();
  await db.query("UPDATE training_intakes SET created_at=$1 WHERE id=$2", [
    at(-60),
    first,
  ]);
  await db.query(
    "INSERT INTO orders(id,user_id,course_id,status,session_id,created_at) VALUES($1,$2,'customised-plan','pending','cs_turnaround',$3)",
    [orderId, customer.id, at(-72)],
  );
  const webhook = async (type, hours, payment_status) => {
    const payload = JSON.stringify({
      id: randomUUID(),
      type,
      livemode: false,
      created: (now + hours * hour) / 1000,
      data: {
        object: {
          id: "cs_turnaround",
          metadata: { orderId },
          client_reference_id: orderId,
          mode: "payment",
          livemode: false,
          payment_status,
          payment_intent: "pi_turnaround",
          amount_total: 5000,
          currency: "gbp",
        },
      },
    });
    const response = await app.inject({
      url: "/api/stripe/webhook",
      method: "POST",
      payload,
      headers: {
        "content-type": "application/json",
        "stripe-signature": stripe.webhooks.generateTestHeaderString({
          payload,
          secret: config.stripeWebhookSecret,
        }),
      },
    });
    assert.equal(response.statusCode, 200, response.body);
  };
  await webhook("checkout.session.completed", -59, "unpaid");
  await checkBoth(first, undefined, undefined);
  // Delayed delivery and a second success event must not move the payment time.
  await webhook("checkout.session.async_payment_succeeded", -3, "paid");
  await webhook("checkout.session.async_payment_succeeded", -1, "paid");
  // Reapplying the migration must preserve the original payment time.
  await migrateOrderPaidAt(db);
  await checkBoth(first, at(45), false);

  // A newer personalised request replaces the older one's promise.
  const second = (
    await customer.call("/api/training-intakes", "POST", intake)
  ).json().id;
  await checkBoth(first, undefined, undefined);
  const submitted = Date.parse((await mine(second)).created_at);
  await checkBoth(second, new Date(submitted + 48 * hour).toISOString(), false);

  // Legacy paid rows retain their creation-time fallback and late window.
  await db.query("UPDATE orders SET paid_at=NULL, created_at=$1 WHERE id=$2", [
    at(-51),
    orderId,
  ]);
  await db.query("UPDATE training_intakes SET created_at=$1 WHERE id=$2", [
    at(-54),
    second,
  ]);
  await checkBoth(second, at(45), true);
});

test("drafting rules carry Josh's goal guidance and his moving-up rule", () => {
  assert.match(coachingRules, /slightly comfortable/);
  assert.match(progressionRule, /top of the range in a session/);
  assert.match(coachingRules, /30 pull-up max does sets of 20–25/);
  assert.match(coachingRules, /drop sets and pyramid sets/);
  assert.match(
    goalGuidance.strength,
    /high pulls, pseudo push-ups and elevated pike push-ups/,
  );
  // Not answered yet: the draft asks Josh rather than inventing it.
  assert.equal(goalGuidance["build-muscle"], null);
  assert.match(coachingRules, /build muscle \/ look", ask Josh/);
});
