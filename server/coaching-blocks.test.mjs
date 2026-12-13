import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest } from "./security.mjs";
import {
  coachingCapacity,
  verifyCurrentPayment,
  validateCoachingConfig,
} from "./coaching.mjs";
import { CONSENT_VERSION, noticeFor, purchaseNotices } from "./consent.mjs";

const destination = "https://chat.whatsapp.com/" + "B".repeat(22); // Synthetic fixture.

test("coaching terms carry Josh's setup fee; earlier orders keep their wording", () => {
  assert.equal(CONSENT_VERSION, "2026-12-12");
  // Every statement now records the age confirmation (plan-builder answer 11).
  for (const kind of Object.keys(purchaseNotices))
    assert.match(
      purchaseNotices[kind],
      /18 or over, or aged 13–17 with a parent's or guardian's permission/,
    );
  // The 2026-12-10 coaching wording is kept for earlier orders, without the age line.
  assert.doesNotMatch(noticeFor("2026-12-10", "coaching"), /aged 13–17/);
  // Josh's 4 Dec wording, phrase by phrase.
  assert.match(
    purchaseNotices.coaching,
    /minus a £100 setup fee for building your personalised plan/,
  );
  assert.match(
    purchaseNotices.coaching,
    /setup fee is non-refundable however soon you cancel/,
  );
  assert.match(purchaseNotices.coaching, /£100 back on the 4-week block/);
  assert.match(purchaseNotices.coaching, /£400 back on the 12-week block/);
  assert.match(
    purchaseNotices.coaching,
    /After 14 days there are no refunds, but Josh will always work with you to fix any problems/,
  );
  assert.match(
    purchaseNotices.coaching,
    /Josh handles all refund requests himself/,
  );
  assert.match(purchaseNotices.coaching, /statutory rights are not affected/);
  // 0 pauses sales; missing or invalid settings fall back to Josh's 25.
  assert.equal(coachingCapacity({ coachingCapacity: 0 }), 0);
  assert.equal(coachingCapacity({}), 25);
  assert.equal(coachingCapacity({ coachingCapacity: Number.NaN }), 25);
  assert.match(
    noticeFor("2026-12-09", "coaching"),
    /coaching already provided/,
  );
  assert.equal(
    noticeFor("2026-12-10", "routine"),
    noticeFor("2026-12-09", "routine"),
  );
  assert.throws(
    () =>
      validateCoachingConfig({
        coachingFourWeekPriceId: "price_A",
        coachingTwelveWeekPriceId: "price_A",
      }),
    /distinct/,
  );
});

test("a four-week block grants 28 days of coaching from confirmation", async () => {
  const order = {
    id: "order-fixture",
    plan: "four-week",
    price_id: "price_Four",
    amount: 20000,
    currency: "gbp",
    session_id: "cs_four",
    customer_id: "cus_four",
    payment_intent: "pi_four",
  };
  const stripe = {
    checkout: {
      sessions: {
        retrieve: async () => ({
          status: "complete",
          payment_status: "paid",
          livemode: false,
          mode: "payment",
          client_reference_id: order.id,
          metadata: { coachingOrderId: order.id },
          customer: "cus_four",
          line_items: {
            has_more: false,
            data: [{ price: "price_Four", quantity: 1 }],
          },
          currency: "gbp",
          amount_total: 20000,
          payment_intent: "pi_four",
        }),
      },
    },
    paymentIntents: {
      retrieve: async () => ({
        id: "pi_four",
        status: "succeeded",
        livemode: false,
        currency: "gbp",
        amount_received: 20000,
        customer: "cus_four",
        latest_charge: {
          paid: true,
          refunded: false,
          disputed: false,
          amount_refunded: 0,
          payment_intent: "pi_four",
        },
      }),
    },
  };
  const config = { coachingFourWeekPriceId: "price_Four" };
  const day = 86400000;
  assert.equal(
    await verifyCurrentPayment(
      stripe,
      { ...order, confirmed_at: new Date(Date.now() - 27 * day) },
      config,
    ),
    "pi_four",
  );
  await assert.rejects(
    verifyCurrentPayment(
      stripe,
      { ...order, confirmed_at: new Date(Date.now() - 29 * day) },
      config,
    ),
    (error) => error.statusCode === 403,
  );
  // A 12-week Price cannot be used to claim a four-week order.
  await assert.rejects(
    verifyCurrentPayment(
      stripe,
      { ...order, price_id: "price_Other", confirmed_at: new Date() },
      config,
    ),
    (error) => error.statusCode === 403,
  );
});

test("coaching places are capped, renewals keep a place, and full coaching offers a waiting list", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-blocks-"));
  const db = await openTestDatabase();
  const stripe = new Stripe("sk_test_local_fixture");
  const prices = {
    price_Four: {
      id: "price_Four",
      active: true,
      livemode: false,
      currency: "gbp",
      unit_amount: 20000,
      type: "one_time",
    },
    price_Twelve: {
      id: "price_Twelve",
      active: true,
      livemode: false,
      currency: "gbp",
      unit_amount: 50000,
      type: "one_time",
    },
  };
  stripe.prices.retrieve = async (id) => structuredClone(prices[id]);
  let created = [];
  stripe.checkout.sessions.create = async (params) => {
    created.push(params);
    return {
      id: `cs_block_${created.length}`,
      status: "open",
      url: "https://checkout.stripe.com/c/pay/fixture",
    };
  };
  stripe.checkout.sessions.retrieve = async (id) => ({
    id,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  });
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
    coachingMonthlyPriceId: "price_Monthly",
    coachingFourWeekPriceId: "price_Four",
    coachingTwelveWeekPriceId: "price_Twelve",
    coachingWhatsappUrl: destination,
    coachingCapacity: 2,
  };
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
  let ip = 0;
  async function actor(role = "student", verified = true) {
    const id = randomUUID(),
      token = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,verified) VALUES($1,$2,'Fixture client','unused',$3,$4)",
      [id, `${id}@example.test`, role, verified],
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
          remoteAddress: `127.0.3.${++ip}`,
          headers: {
            origin: config.origin,
            cookie: `jathleteb=${token}`,
            "x-csrf-token": "fixture",
          },
        }),
    };
  }
  // A confirmed one-off block for a client, confirmed `daysAgo` days ago.
  const paidBlock = (user, daysAgo, plan = "four-week") =>
    db.query(
      `INSERT INTO coaching_orders(id,user_id,plan,price_id,amount,currency,status,confirmed_at,created_at)
      VALUES($1,$2,$3,$4,$5,'gbp','paid',now()-($6 || ' days')::interval,now()-($6 || ' days')::interval)`,
      [
        randomUUID(),
        user.id,
        plan,
        plan === "four-week" ? "price_Four" : "price_Twelve",
        plan === "four-week" ? 20000 : 50000,
        String(daysAgo),
      ],
    );
  const status = async (user) => (await user.call("/api/coaching")).json();
  const buy = (user, plan = "four-week") =>
    user.call("/api/coaching/checkout", "POST", { plan, consent: true });

  // New monthly subscriptions are no longer sold.
  const newcomer = await actor();
  assert.equal((await buy(newcomer, "monthly")).statusCode, 410);
  assert.equal((await status(newcomer)).monthlySales, false);
  // Four-week checkout uses the new terms and holds a place until its 32-minute session expires.
  const first = await buy(newcomer);
  assert.equal(first.statusCode, 200, first.body);
  const params = created.at(-1);
  assert.equal(params.mode, "payment");
  assert.equal(params.line_items[0].price, "price_Four");
  assert.equal(params.custom_text.submit.message, purchaseNotices.coaching);
  assert.ok(params.expires_at - Date.now() / 1000 >= 31 * 60);
  assert.ok(params.expires_at - Date.now() / 1000 <= 33 * 60);
  assert.equal(
    (
      await db.query(
        "SELECT plan,consent_version FROM coaching_orders WHERE user_id=$1",
        [newcomer.id],
      )
    ).rows[0].consent_version,
    "2026-12-12",
  );

  // Capacity 2: the newcomer's open checkout and one active client fill it.
  const active = await actor();
  await paidBlock(active, 22);
  const waiting = await actor();
  const refused = await buy(waiting, "twelve-week");
  assert.equal(refused.statusCode, 409);
  assert.match(refused.json().error ?? refused.body, /waiting list/);
  assert.equal((await status(waiting)).full, true);
  // A current client can still renew, and is offered renewal in the last week.
  const renewing = await status(active);
  assert.equal(renewing.full, false);
  assert.equal(renewing.renewal.plan, "four-week");
  assert.ok(new Date(renewing.renewal.endsAt) > new Date());
  assert.equal((await buy(active)).statusCode, 200);
  // Outside the last week there is no renewal prompt.
  const fresh = await actor();
  await paidBlock(fresh, 3, "twelve-week");
  assert.equal((await status(fresh)).renewal, null);
  await db.query("DELETE FROM coaching_orders WHERE user_id=$1", [fresh.id]);

  // The waiting list: join, appear for Josh, be marked contacted, leave.
  const unverified = await actor("student", false);
  assert.equal(
    (await unverified.call("/api/coaching/waitlist", "POST", {})).statusCode,
    403,
  );
  assert.equal(
    (await waiting.call("/api/coaching/waitlist", "POST", {})).statusCode,
    200,
  );
  assert.equal(
    (await waiting.call("/api/coaching/waitlist", "POST", {})).statusCode,
    200,
  );
  assert.equal((await status(waiting)).waitlisted, true);
  const coach = await actor("coach");
  assert.equal(
    (
      await waiting.call(
        `/api/admin/coaching/waitlist/${waiting.id}/contacted`,
        "POST",
        {},
      )
    ).statusCode,
    403,
  );
  const listed = (await coach.call("/api/admin")).json().waitlist;
  assert.deepEqual(
    listed.map((w) => [w.user_id, w.contacted_at]),
    [[waiting.id, null]],
  );
  assert.equal(
    (
      await coach.call(
        `/api/admin/coaching/waitlist/${waiting.id}/contacted`,
        "POST",
        {},
      )
    ).statusCode,
    200,
  );
  assert.ok((await coach.call("/api/admin")).json().waitlist[0].contacted_at);

  // An abandoned checkout releases its place after 40 minutes; an expired block frees one too.
  await db.query(
    "UPDATE coaching_orders SET created_at=now()-interval '41 minutes' WHERE status='pending'",
  );
  await db.query(
    "UPDATE coaching_orders SET confirmed_at=now()-interval '29 days' WHERE user_id=$1",
    [active.id],
  );
  assert.equal((await status(waiting)).full, false);
  assert.equal((await buy(waiting, "twelve-week")).statusCode, 200);
  assert.equal(
    (await waiting.call("/api/coaching/waitlist", "DELETE")).statusCode,
    200,
  );
  assert.equal((await status(waiting)).waitlisted, false);
  // Refunded or failed orders never hold a place.
  await db.query(
    "UPDATE coaching_orders SET status='refunded' WHERE user_id=$1",
    [waiting.id],
  );
  assert.equal((await status(newcomer)).full, false);
  // Capacity 0 pauses new clients, but a current client can still renew.
  config.coachingCapacity = 0;
  const current = await actor();
  await paidBlock(current, 25);
  const late = await actor();
  assert.equal((await buy(late)).statusCode, 409);
  assert.equal((await status(current)).full, false);
  assert.equal((await buy(current)).statusCode, 200);
  await db.query("DELETE FROM coaching_capacity");
  assert.equal((await buy(current, "twelve-week")).statusCode, 503);
});

test("Josh can tell a customer their plan or reply is running late", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-late-"));
  const db = await openTestDatabase();
  const config = {
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: false,
    mediaDirectory: directory,
  };
  const app = await buildApp({ db, config, sendNotice: async () => {} });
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
  const intakeId = (
    await customer.call("/api/training-intakes", "POST", {
      goal: "endurance",
      experience: "One year",
      days: 3,
      pullups: 12,
      dips: 20,
      pushups: 25,
      muscleups: 2,
      weighted: false,
      injury: false,
      needsDiscussion: false,
      age: "18+",
      aiConsent: false,
      offer: "coaching",
    })
  ).json().id;
  const intake = async () =>
    (await customer.call("/api/training-intakes"))
      .json()
      .intakes.find((i) => i.id === intakeId);
  assert.equal((await intake()).late_notice_at, null);
  assert.equal(
    (
      await customer.call(
        `/api/admin/training-intakes/${intakeId}/late`,
        "POST",
        {},
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await coach.call(
        `/api/admin/training-intakes/${intakeId}/late`,
        "POST",
        {},
      )
    ).statusCode,
    200,
  );
  assert.ok((await intake()).late_notice_at);
  assert.ok(
    (await coach.call("/api/admin/plan-reviews")).json().items[0]
      .late_notice_at,
  );
  // Once the plan is sent the notice disappears and cannot be re-sent.
  const draft = (
    await coach.call("/api/admin/plan-reviews", "POST", {
      intakeId,
      level: "intermediate",
    })
  ).json().id;
  await db.query("UPDATE plan_reviews SET sent_at=now() WHERE id=$1", [draft]);
  assert.equal((await intake()).late_notice_at, null);
  assert.equal(
    (
      await coach.call(
        `/api/admin/training-intakes/${intakeId}/late`,
        "POST",
        {},
      )
    ).statusCode,
    409,
  );

  const checkin = randomUUID();
  await db.query(
    "INSERT INTO checkins(id,user_id,week,message) VALUES($1,$2,'2026-12-07','Sessions completed\nAll three')",
    [checkin, customer.id],
  );
  const latest = async () =>
    (await customer.call("/api/dashboard")).json().checkins[0];
  assert.equal(
    (await coach.call(`/api/admin/checkins/${checkin}/late`, "POST", {}))
      .statusCode,
    200,
  );
  assert.ok((await latest()).late_notice_at);
  assert.equal(
    (
      await coach.call(`/api/admin/checkins/${checkin}`, "PUT", {
        feedback: "Great week.",
      })
    ).statusCode,
    200,
  );
  assert.equal((await latest()).late_notice_at, null);
  assert.equal(
    (await coach.call(`/api/admin/checkins/${checkin}/late`, "POST", {}))
      .statusCode,
    409,
  );
});
