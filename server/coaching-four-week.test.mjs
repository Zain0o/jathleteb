import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { openTestDatabase } from "./test-support/database.mjs";
import { buildApp } from "./app.mjs";
import { digest, token } from "./security.mjs";
import {
  sellableCoachingPlans,
  validateCoachingConfig,
  verifyCurrentPayment,
} from "./coaching.mjs";
import { noticeFor } from "./consent.mjs";

const copy = (value) => (value === undefined ? value : structuredClone(value));
const base = {
  coachingTwelveWeekPriceId: "price_CoachingBlock",
  coachingMonthlyPriceId: "price_CoachingMonthly",
};

test("4-week coaching replaces new monthly sales only once its Price is configured", () => {
  assert.deepEqual(sellableCoachingPlans(base), ["monthly", "twelve-week"]);
  assert.deepEqual(
    sellableCoachingPlans({ ...base, coachingFourWeekPriceId: "price_Four" }),
    ["four-week", "twelve-week"],
  );
  validateCoachingConfig({ ...base, coachingFourWeekPriceId: "price_Four" });
  for (const coachingFourWeekPriceId of [
    "price_CoachingBlock",
    "price_CoachingMonthly",
  ])
    assert.throws(
      () => validateCoachingConfig({ ...base, coachingFourWeekPriceId }),
      /distinct Stripe Prices/,
    );
  assert.throws(
    () => validateCoachingConfig({ ...base, coachingFourWeekPriceId: "four" }),
    /Invalid server-side coaching Price/,
  );
});

test("Josh's coaching refund terms: £100 setup fee within 14 days; earlier orders keep their wording", () => {
  const terms = noticeFor("2026-12-10", "coaching");
  assert.match(terms, /within 14 days of purchase/);
  assert.match(terms, /minus a £100 setup fee/);
  assert.match(terms, /non-refundable however soon you cancel/);
  assert.match(terms, /£400 back on 12-week coaching \(£500\)/);
  assert.match(terms, /£100 back on 4-week coaching \(£200\)/);
  assert.match(terms, /After 14 days there are no refunds/);
  assert.match(terms, /statutory rights are not affected/);
  assert.match(
    noticeFor("2026-11-12", "coaching"),
    /coaching already provided/,
  );
  assert.match(
    noticeFor("2026-12-09", "coaching"),
    /coaching already provided/,
  );
});

test("4-week checkout is a one-off £200 payment that grants 28 days", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "jathleteb-4wk-"));
  const db = await openTestDatabase();
  const stripe = new Stripe("sk_test_local_fixture");
  const config = {
    ...base,
    origin: "http://127.0.0.1:5173",
    production: false,
    devMail: true,
    mediaDirectory: directory,
    stripeWebhookSecret: "whsec_local_fixture",
    coachingFourWeekPriceId: "price_CoachingFour",
    // Synthetic fixture; never a real invitation.
    coachingWhatsappUrl: "https://chat.whatsapp.com/" + "B".repeat(22),
  };
  const prices = {
    price_CoachingFour: {
      id: "price_CoachingFour",
      active: true,
      livemode: false,
      currency: "gbp",
      unit_amount: 20000,
      type: "one_time",
    },
  };
  const created = [];
  stripe.prices.retrieve = async (id) => copy(prices[id]);
  stripe.checkout.sessions.create = async (params) => {
    created.push(params);
    return {
      id: "cs_four_" + created.length,
      url: "https://checkout.stripe.com/c/pay/fixture",
      status: "open",
    };
  };
  const app = await buildApp({
    db,
    config,
    stripe,
    sendMail: async () => {},
    sendNotice: async () => {},
  });
  t.after(async () => {
    await app.close();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const user = { id: randomUUID(), email: randomUUID() + "@example.test" };
  await db.query(
    "INSERT INTO users(id,email,name,password_hash,verified) VALUES($1,$2,'QA client','fixture-not-a-password',true)",
    [user.id, user.email],
  );
  const value = token(),
    csrf = token();
  await db.query(
    "INSERT INTO sessions(token_hash,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
    [digest(value), user.id, csrf],
  );
  const call = (url, method = "POST", payload = {}) =>
    app.inject({
      url,
      method,
      headers: {
        origin: config.origin,
        cookie: "jathleteb=" + value,
        "x-csrf-token": csrf,
      },
      ...(method === "GET" ? {} : { payload }),
    });

  const state = (await call("/api/coaching", "GET")).json();
  assert.equal(state.checkout, "test");
  assert.deepEqual(state.plans, ["four-week", "twelve-week"]);

  // No new monthly subscriptions once 4-week coaching is on sale.
  const monthly = await call("/api/coaching/checkout", "POST", {
    plan: "monthly",
    consent: true,
  });
  assert.equal(monthly.statusCode, 409);
  assert.match(monthly.json().error, /replaced by 4-week coaching/);
  assert.equal(created.length, 0);

  const response = await call("/api/coaching/checkout", "POST", {
    plan: "four-week",
    consent: true,
  });
  assert.equal(response.statusCode, 200, response.body);
  const [params] = created;
  assert.equal(params.mode, "payment");
  assert.deepEqual(params.line_items, [
    { price: "price_CoachingFour", quantity: 1 },
  ]);
  assert.match(params.custom_text.submit.message, /£100 setup fee/);
  const order = (
    await db.query("SELECT * FROM coaching_orders WHERE user_id=$1", [user.id])
  ).rows[0];
  assert.equal(order.plan, "four-week");
  assert.equal(order.amount, 20000);
  assert.equal(order.consent_version, "2026-12-10");

  // Server-side verification grants 28 days from confirmation, then denies.
  const paid = {
    ...order,
    session_id: "cs_paid",
    payment_intent: "pi_paid",
    customer_id: "cus_paid",
  };
  const provider = {
    checkout: {
      sessions: {
        retrieve: async () => ({
          status: "complete",
          payment_status: "paid",
          livemode: false,
          mode: "payment",
          client_reference_id: paid.id,
          metadata: { coachingOrderId: paid.id },
          customer: "cus_paid",
          payment_intent: "pi_paid",
          currency: "gbp",
          amount_total: 20000,
          line_items: {
            has_more: false,
            data: [{ price: { id: "price_CoachingFour" }, quantity: 1 }],
          },
        }),
      },
    },
    paymentIntents: {
      retrieve: async () => ({
        id: "pi_paid",
        status: "succeeded",
        livemode: false,
        currency: "gbp",
        amount_received: 20000,
        customer: "cus_paid",
        latest_charge: {
          paid: true,
          refunded: false,
          disputed: false,
          amount_refunded: 0,
          payment_intent: "pi_paid",
        },
      }),
    },
  };
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
  assert.equal(
    await verifyCurrentPayment(
      provider,
      { ...paid, confirmed_at: daysAgo(27) },
      config,
    ),
    "pi_paid",
  );
  await assert.rejects(
    verifyCurrentPayment(
      provider,
      { ...paid, confirmed_at: daysAgo(29) },
      config,
    ),
    /requires a confirmed, active online coaching payment/,
  );
});
